// Ported from the current Klive IDE's src/emu/machines/timex/wasm/timex/timex.c and the SP48_SCLD build
// of src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c, commit 9189b86a72 (ZX Spectrum clones plan, N3, N5):
// the TC2048's CPU hooks, lifecycle and frame. Not ported yet: the TC2068 and the TS2068. Not ported, as on
// the 48K: RZX, the tact rebase, and the history, profile, condition and debug-loop parts.

using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.Timex;

/// <summary>
/// The Timex Computer 2048: a ZX Spectrum 48K with Timex's SCLD in place of the ULA, and a Kempston
/// joystick port. Klive does not ship its ROM; without one it boots the 48K's.
/// </summary>
public sealed partial class TimexMachine : ZxSpectrumCore, IMachine
{
    /* The SCLD's 14.112 MHz / 4 */
    private const int TimexClockFrequency = 3528000;

    private readonly Z80Cpu<TimexBus> _cpu;

    /// <summary>Creates a TC2048 with the Sinclair 48K ROM, powered on.</summary>
    public TimexMachine()
        : this(ZxSpectrum48Machine.LoadRom())
    {
    }

    /// <summary>Creates a TC2048 with another 16K ROM, powered on.</summary>
    public TimexMachine(ReadOnlySpan<byte> rom)
        : base(PixelScale)
    {
        _cpu = new Z80Cpu<TimexBus>(new TimexBus(this));
        UploadRom(rom);
        HardReset();
    }

    /// <inheritdoc/>
    public override Z80Core Cpu => _cpu;

    private protected override int FrameLength => _tactsInCurrentFrame;

    // ------------------------------------------------------------------------------------------
    // The CPU's hooks (TimexBus calls them)

    /* The machine counts the tacts alone during a cycle; the CPU's copy is set after it */
    internal void CpuTactPlusN(int value)
    {
        _tacts += value;
        SetNextAudioSample();
    }

    internal void CpuApplyContention()
    {
        var delay = _contention[CurrentFrameTact()];
        _tacts += delay;
        _totalContentionDelaySinceStart += delay;
        _contentionDelaySincePause += delay;
        SetNextAudioSample();
    }

    internal void CpuDelayPortAccess(int address)
    {
        var lowBit = (address & 0x0001) != 0;
        if (IsContendedIoAddress(address))
        {
            if (lowBit)
            {
                CpuApplyContention();
                CpuTactPlusN(1);
                CpuApplyContention();
                CpuTactPlusN(1);
                CpuApplyContention();
                CpuTactPlusN(1);
                CpuApplyContention();
                CpuTactPlusN(1);
            }
            else
            {
                CpuApplyContention();
                CpuTactPlusN(1);
                CpuApplyContention();
                CpuTactPlusN(3);
            }
        }
        else if (lowBit)
        {
            CpuTactPlusN(4);
        }
        else
        {
            CpuTactPlusN(1);
            CpuApplyContention();
            CpuTactPlusN(3);
        }
    }

    internal void CpuDelayMemoryRead(int address)
    {
        if (IsContendedMemory(address))
        {
            CpuApplyContention();
        }
        CpuTactPlusN(3);
    }

    internal void CpuDelayAddressBusAccess(int address)
    {
        if (IsContendedMemory(address))
        {
            CpuApplyContention();
        }
    }

    internal bool CaptureBusEvents => _captureBusEvents;

    // ------------------------------------------------------------------------------------------
    // Lifecycle and execution

    private static int NormalizeClockMultiplier(int value) => value switch
    {
        1 or 2 or 4 or 6 or 8 or 10 or 12 or 16 or 20 or 24 or 32 or 40 or 48 or 56 or 64 => value,
        _ => 1,
    };

    private protected override void BeginMachineFrame()
    {
        _frameCompleted = false;
        _frameBegun = true;
        if (_clockMultiplier != _targetClockMultiplier)
        {
            _clockMultiplier = _targetClockMultiplier;
            _tactsInCurrentFrame = _tactsInFrame * _clockMultiplier;
        }
        BeginAudioFrame();
        BeginBorderFrame(_nextFrameStartTact);
        _cpuFrameSliceInstructions = 0;
    }

    private void CompleteMachineFrame()
    {
        if (!_frameCompleted)
        {
            return;
        }
        RenderUlaUntilCurrentTact();
        _nextFrameStartTact += _tactsInCurrentFrame;
        _frames++;
    }

    /// <summary>The reset button: the CPU and the machine's state restart; the memory stays.</summary>
    public void Reset()
    {
        _cpu.Reset();
        ResetKeyboard();
        ResetPortFe();
        ScldReset();
        _frames = 0;
        _tacts = 0;
        _clockMultiplier = 1;
        _tactsInCurrentFrame = _tactsInFrame;
        _diagnosticFlags = 0;
        _totalContentionDelaySinceStart = 0;
        _contentionDelaySincePause = 0;
        _cpuInstructionsExecuted = 0;
        _cpuFrameSliceInstructions = 0;
        _nextFrameStartTact = 0;
        _frameCompleted = false;
        _frameBegun = false;
        _interruptsRaised = 0;
        _interruptLineActive = false;
        ResetTapePlayback();
        ResetAudio();
        RenderUlaDisplay();
    }

    /// <summary>Power-on: the timing, the clock, the RAM and the machine's state.</summary>
    public void HardReset()
    {
        _baseClockFrequency = TimexClockFrequency;
        InitializeTimingTables(PalConfig);
        ClearRam();
        Reset();
    }

    /// <summary>Draws the whole picture from the memory as it is now.</summary>
    public void RenderInstantScreen() => RenderUlaDisplay();

    /// <summary>
    /// Late ("alternate") ULA timing: every timing one tact later against the interrupt. A setting
    /// of the machine, not of its state: it survives resets.
    /// </summary>
    public bool LateTiming
    {
        get => _ulaLateTiming;
        set
        {
            if (value == _ulaLateTiming)
            {
                return;
            }
            UlaSetLateTiming(value);
            if (_ulaTimingConfig != null)
            {
                InitializeTimingTables(_ulaTimingConfig);
            }
        }
    }

    /// <summary>The clock multiplier the next frame starts with: 1-64 in the current Klive IDE's steps, else 1.</summary>
    public int TargetClockMultiplier
    {
        get => _targetClockMultiplier;
        set => _targetClockMultiplier = NormalizeClockMultiplier(value);
    }

    /// <summary>The clock multiplier of the current frame.</summary>
    public int ClockMultiplier => _clockMultiplier;

    /// <inheritdoc/>
    public ushort ProgramCounter => _cpu.PC;

    internal override void ExecuteInstruction()
    {
        if (_frameCompleted)
        {
            BeginMachineFrame();
        }
        if (_captureBusEvents)
        {
            _cpu.ClearBusEvents();
        }
        UpdateTapeMode(_cpu.PC);
        /* Port $FF bit 6 inhibits the SCLD's frame interrupt */
        var intActive = (_portFf & 0x40) == 0 && ShouldRaiseInterrupt();
        if (intActive && !_interruptLineActive)
        {
            _interruptsRaised++;
        }
        _interruptLineActive = intActive;
        _cpu.SigInt = intActive;
        _cpu.ExecuteCpuCycle();
        _cpu.Tacts = _tacts;
        _cpuInstructionsExecuted++;
        _cpuFrameSliceInstructions++;
        UpdateTapeMode(_cpu.PC);
        _frameCompleted = _tacts >= _nextFrameStartTact + _tactsInCurrentFrame;
        CompleteMachineFrame();
    }

    // ------------------------------------------------------------------------------------------
    // Counters, for the tests

    internal void SetTacts(long value) => _tacts = value;

    internal int CurrentFrameTactValue => CurrentFrameTact();

    internal byte GetContentionValue(int tact) => _contention[tact % _tactsInFrame];

    internal byte GetRenderingPhase(int tact) => _rendering[tact % _tactsInFrame].Phase;

    internal ushort GetRenderingPixelAddress(int tact) => _rendering[tact % _tactsInFrame].PixelAddress;

    internal long TotalContentionDelaySinceStart => _totalContentionDelaySinceStart;

    internal long InterruptsRaised => _interruptsRaised;

    internal int AudioSampleCount => _audioSampleCount;

    internal int RasterLines => _rasterLines;

    internal int ScreenLineTime => _screenLineTime;

    /* The buffer's index of the paper's first pixel */
    internal int PaperStart => (_displayTopLine * CurrentScreenWidth()) + (_displayLeftPixel * PixelScale);
}
