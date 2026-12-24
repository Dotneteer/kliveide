// Ported from the current Klive IDE's src/emu/machines/zx8081/wasm/zx8081/zx8081.c, commit 9189b86a72
// (ZX80 and ZX81 plan, N1, N2): the machine's state, the clock, the frame loop, the models and the
// resets. The parts it includes are in the partial files beside this one, one for each C file. Not
// ported, as for the other machines: the history, profile, condition and debug-loop parts, and the
// bus events a fast frame records at its end.
//
// The ULA logic and its constants come from Clock Signal (CLK) by Thomas Harte,
// Machines/Sinclair/ZX8081/ZX8081.cpp; the video raster builder replaces CLK's Video.cpp and the tape
// pulse synthesizer ports Storage/Tape/Formats/ZX80O81P.cpp. CLK's licence, which the app ships as
// Licenses/clock-signal-license.txt:
//
//   Copyright (c) 2015 Thomas Harte
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
//   associated documentation files (the "Software"), to deal in the Software without restriction,
//   including without limitation the rights to use, copy, modify, merge, publish, distribute,
//   sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
//   furnished to do so, subject to the following conditions:
//
//   The above copyright notice and this permission notice shall be included in all copies or
//   substantial portions of the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
//   BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
//   NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
//   DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

using System.Runtime.CompilerServices;
using Klive.Emulation.Media;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.Zx8081;

/// <summary>
/// The Sinclair ZX80 and ZX81: one machine whose <see cref="Zx8081Model"/> picks the ULA, the ROM, the RAM and
/// the TV standard. The CPU draws the picture itself, so the TV's frames are not the machine's: a machine frame is
/// 1/50 or 1/60 second of the clock, and the picture is the last whole one the TV got.
/// </summary>
public sealed partial class Zx8081Machine : IMachine, ITapeDeck
{
    private const int ClockFrequency = 3250000;
    private const int TactsInFramePal = 65000;
    private const int TactsInFrameNtsc = 54167;
    private const int DefaultSampleRate = 44100;

    private readonly Z80Cpu<Zx8081Bus> _cpu;

    /* Frame accounting */
    private long _frames;
    private int _frameTacts;
    private int _tactsInFrame = TactsInFramePal;
    private int _tactsInCurrentFrame = TactsInFramePal;
    private int _clockMultiplier = 1;
    private int _targetClockMultiplier = 1;
    private bool _frameCompleted = true;
    private bool _captureBusEvents = true;

    /* The machine has no sound: its frames are silence, which keeps the host's audio at its pace */
    private short[] _silence = [];
    private int _audioSampleRate = DefaultSampleRate;
    private int _audioSampleCount;
    private long _audioSampleRemainder;

    /// <summary>Creates a machine with its model's ROM, powered on; the 16K ZX81 without a <paramref name="model"/>.</summary>
    public Zx8081Machine(Zx8081Model? model = null)
    {
        _cpu = new Z80Cpu<Zx8081Bus>(new Zx8081Bus(this));
        Model = model ?? Zx8081Model.Zx81();
        SetAudioSampleRate(DefaultSampleRate);
        HardReset(Model);
    }

    /// <summary>The model the last hard reset set.</summary>
    public Zx8081Model Model { get; private set; }

    /// <summary>The machine's Z80.</summary>
    public Z80Core Cpu => _cpu;

    /// <inheritdoc/>
    public int BaseClockFrequency => ClockFrequency;

    /// <inheritdoc/>
    public int TactsInFrame => _tactsInFrame;

    /// <inheritdoc/>
    public long Frames => _frames;

    /// <summary>The machine's tact counter, with the clock multiplier.</summary>
    public long Tacts => _cpu.Tacts;

    /// <summary>The clock multiplier the next frame starts with; at least 1.</summary>
    public int TargetClockMultiplier
    {
        get => _targetClockMultiplier;
        set => _targetClockMultiplier = Math.Max(1, value);
    }

    /// <summary>The clock multiplier of the current frame.</summary>
    public int ClockMultiplier => _clockMultiplier;

    /// <inheritdoc/>
    public ushort ProgramCounter => _cpu.PC;

    /// <summary>The last frame's sound: silence, as the machine has none.</summary>
    public ReadOnlySpan<short> AudioSamples => _silence.AsSpan(0, _audioSampleCount * 2);

    internal bool CaptureBusEvents => _captureBusEvents;

    /// <inheritdoc/>
    public void SetAudioSampleRate(int rate)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(rate);
        _audioSampleRate = rate;
        _audioSampleRemainder = 0;
        _audioSampleCount = 0;
        // The longer frame's samples, and one more for the fraction carried over.
        _silence = new short[(int)(((long)rate * TactsInFramePal / ClockFrequency) + 2) * 2];
    }

    /*
     * Every CPU clock step: the tact counter, the frame accounting (a frame completes the moment its
     * last tact passes), the ULA's line timer and the tape.
     */
    [MethodImpl(MethodImplOptions.NoInlining)]
    internal void AdvanceTacts(int value)
    {
        _cpu.Tacts += value;
        _frameTacts += value;
        if (_frameTacts >= _tactsInCurrentFrame)
        {
            _frames++;
            _frameTacts -= _tactsInCurrentFrame;
            _frameCompleted = true;
        }
        var hcounter = _hcounter + value;
        if (hcounter < _nextUlaEvent)
        {
            _hcounter = hcounter;
        }
        else
        {
            UlaStep(value);
        }
        if (_tapeMotor)
        {
            TapeAdvance(value);
        }
    }

    // ------------------------------------------------------------------------------------------
    // The frame loop

    private void BeginFrame()
    {
        _clockMultiplier = _targetClockMultiplier;
        _tactsInCurrentFrame = _tactsInFrame * _clockMultiplier;
        _frameCompleted = false;
    }

    /*
     * One instruction: a new frame first if the last one completed; the tape's traps; the INT the ULA
     * raised at the end of the previous instruction and the latched NMI edge; the CPU cycles until the
     * instruction is complete; then whether this instruction's last tact was a refresh with A6 low (the
     * ULA's INT, see Refresh); the TV's horizontal flywheel and the tape motor.
     */
    internal void ExecuteInstruction()
    {
        if (_frameCompleted)
        {
            BeginFrame();
        }
        if (_captureBusEvents)
        {
            _cpu.ClearBusEvents();
        }
        if (TapeTryTrap() || TapeSaveTrap())
        {
            AfterInstruction();
            return;
        }
        _cpu.SigInt = _intPending;
        _intPending = false;
        _intCandidateValid = false;
        do
        {
            _cpu.SigNmi = _nmiLatched;
            _cpu.ExecuteCpuCycle();
            _cpu.SigInt = false;
        }
        while (_cpu.Prefix != Z80Prefix.None);
        _cpu.SigNmi = false;
        if (_intCandidateValid && _intCandidateEndTact == _cpu.Tacts)
        {
            _intPending = true;
        }
        AfterInstruction();
    }

    /// <summary>Runs the machine to the end of its frame, or on from where one stopped mid-way.</summary>
    public void ExecuteFrame()
    {
        _captureBusEvents = false;
        _cpu.ClearBusEvents();
        do
        {
            ExecuteInstruction();
        }
        while (!_frameCompleted);
        _captureBusEvents = true;
        // The frame's samples, with the fraction the frames before it left.
        var samples = ((long)_audioSampleRate * _tactsInFrame) + _audioSampleRemainder;
        _audioSampleCount = (int)(samples / ClockFrequency);
        _audioSampleRemainder = samples % ClockFrequency;
    }

    // ------------------------------------------------------------------------------------------
    // Lifecycle

    private void Configure(Zx8081Model model)
    {
        if (model.RamKb is not (1 or 16 or 64))
        {
            throw new ArgumentOutOfRangeException(nameof(model), model.RamKb, "The RAM is 1, 16 or 64 kilobytes.");
        }
        Model = model;
        _isZx81 = model.IsZx81;
        _romIsZx81 = model.HasZx81Rom;
        ConfigureMemory(model);
        _tactsInFrame = model.IsNtsc ? TactsInFrameNtsc : TactsInFramePal;
        VideoConfigure();
    }

    private void ResetMachine()
    {
        _frames = 0;
        _frameTacts = 0;
        _frameCompleted = true;
        _clockMultiplier = _targetClockMultiplier;
        _tactsInCurrentFrame = _tactsInFrame * _clockMultiplier;
        ResetKeyboard();
        UlaReset();
        VideoReset();
        TapeResetPlayback();
        TapeResetSave();
    }

    /// <summary>The IDE's soft reset, as the ZX80 and the ZX81 have no reset button: the memory stays.</summary>
    public void Reset()
    {
        _cpu.SoftReset();
        ResetMachine();
    }

    /// <summary>Power-on as <paramref name="model"/>: its ROM and hardware, every CPU register, and the RAM cleared.</summary>
    public void HardReset(Zx8081Model model)
    {
        ArgumentNullException.ThrowIfNull(model);
        Configure(model);
        LoadRom();
        Array.Clear(_ram);
        _cpu.Reset();
        ResetMachine();
    }

    /// <summary>Power-on as the current <see cref="Model"/>.</summary>
    public void HardReset() => HardReset(Model);
}
