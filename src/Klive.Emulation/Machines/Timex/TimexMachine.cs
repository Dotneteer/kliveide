// Ported from the current Klive IDE's src/emu/machines/timex/wasm/timex/timex.c and the SP48_SCLD build
// of src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c, commit 9189b86a72 (ZX Spectrum clones plan, N3, N5):
// the three models' CPU hooks, lifecycle and frame. The AY is the shared core's (ZxSpectrumCore.Psg.cs).
// Not ported, as on the 48K: RZX, the tact rebase, and the history, profile, condition and debug-loop parts.

using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.Timex;

/// <summary>The models of the Timex machine.</summary>
public enum TimexModel
{
    /// <summary>The Timex Computer 2048: the 48K with the SCLD and a Kempston joystick port.</summary>
    Tc2048,

    /// <summary>The Timex Computer 2068: the TC2048's frame, with an AY, two joysticks and a cartridge port.</summary>
    Tc2068,

    /// <summary>The Timex Sinclair 2068, the TC2068 of the USA: 58,688 tacts a frame, 60 frames a second.</summary>
    Ts2068,
}

/// <summary>
/// The Timex machines: a ZX Spectrum 48K with Timex's SCLD in place of the ULA. Klive does not ship
/// their ROMs; without one they boot the 48K's.
/// </summary>
public sealed partial class TimexMachine : ZxSpectrumCore, IMachine, ICartridgePort
{
    /* The SCLD's 14.112 MHz / 4 */
    private const int TimexClockFrequency = 3528000;

    /*
     * timexTs2068Config: 262 lines of 224 T (TS2068 Technical Manual 2.1.8.3). Where they fall around the
     * paper is not documented: the 48K's NTSC borders, less two lines of the top one that is not shown.
     */
    private static readonly ScreenConfig _configTs2068 =
        new(8, 13, 25, 24, 0, 192, 24, 24, 128, 40, 8, 2, 1, [6, 5, 4, 3, 2, 1, 0, 0], 0);

    private readonly Z80Cpu<TimexBus> _cpu;

    /*
     * The 2068s' hardware: the chunk map, the AY with the joysticks, and the full decoding of port $FE;
     * the TC2048 has the Kempston port instead (sp48TimexChunked, HasAy, FullDecode and Kempston)
     */
    private bool _is2068;

    /// <summary>Creates a machine with the Sinclair 48K ROM, powered on.</summary>
    public TimexMachine(TimexModel model = TimexModel.Tc2048)
        : this(ZxSpectrum48Machine.LoadRom(), model)
    {
    }

    /// <summary>Creates a machine with another ROM (<see cref="UploadRom"/>), powered on.</summary>
    public TimexMachine(ReadOnlySpan<byte> rom, TimexModel model = TimexModel.Tc2048)
        : base(PixelScale)
    {
        _cpu = new Z80Cpu<TimexBus>(new TimexBus(this));
        UploadRom(rom);
        HardReset(model);
    }

    /// <summary>The model the last hard reset set.</summary>
    public TimexModel Model { get; private set; }

    /// <summary>The picture has two pixels for each of the Spectrum's, so a pixel is half as wide as it is high.</summary>
    public double PixelAspectRatio => 1.0 / PixelScale;

    /// <summary>The 2068s have the DOCK; the TC2048 has none.</summary>
    public bool HasCartridgePort => _is2068;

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
    // The 2068s' AY joins the beeper in every sample (the SP48_AUDIO_* defines of sp48.c's SP48_SCLD)

    private protected override void BeforeAudioSample(double sampleEndTact)
    {
        if (_is2068)
        {
            PsgPrepareAudioSample(sampleEndTact);
        }
    }

    /* The AY's levels stay 0 on the TC2048: it never runs there */
    private protected override double AudioExtraLevel() => PsgAudioLevel();

    private protected override double AyChannelAudioLevel(int channel) => PsgChannelAudioLevel(channel);

    private protected override double HeardAudioExtraLevel() => PsgHeardAudioLevel();

    /// <summary>The 2068s' AY register selected, 0-31; from 16 on the AY ignores its data port.</summary>
    public int AyRegisterIndex => PsgRegisterIndex;

    /// <summary>An AY register's value as written, 0-15; 0 on the TC2048, which has no AY.</summary>
    public byte GetAyRegisterValue(int index) => PsgGetRegisterValue(index);

    /// <summary>A channel's (0-2: A, B, C) tone period.</summary>
    public int GetAyTonePeriod(int channel) => PsgTonePeriod(channel);

    /// <summary>A channel's (0-2: A, B, C) fixed volume, 0-15.</summary>
    public int GetAyVolume(int channel) => PsgVolume(channel);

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
        ResetPsg();
        RenderUlaDisplay();
    }

    /// <summary>
    /// Power-on as <paramref name="model"/>: the timing, the clock, the RAM and the machine's state. The
    /// cartridge stays in its port, and its RAM is as its file has it.
    /// </summary>
    public void HardReset(TimexModel model)
    {
        Model = model;
        _is2068 = model != TimexModel.Tc2048;
        _ulaPortMask = _is2068 ? 0xff : 0x01;
        _ulaPort = _is2068 ? 0xfe : 0x00;
        _hiresBright = model == TimexModel.Ts2068 ? 0 : 0x40;
        _baseClockFrequency = TimexClockFrequency;
        InitializeTimingTables(model == TimexModel.Ts2068 ? _configTs2068 : PalConfig);
        ClearRam();
        LoadDock();
        Reset();
    }

    /// <summary>Power-on as the current <see cref="Model"/>.</summary>
    public void HardReset() => HardReset(Model);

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

    /*
     * The tape's traps, where the ROM has its routines (_tapeLoadRoutine), and only while that ROM is at
     * $0000: HOME, or the EXROM (timexTapeTrapActive). A tape that runs is watched whatever is there.
     */
    private void UpdateTimexTapeMode(ushort pc)
    {
        if (_tapeMode != TapeModePassive || ((pc == _tapeLoadRoutine || pc == _tapeSaveRoutine) && _chunkSources[0] == _tapeRoutinesSource))
        {
            UpdateRunningTapeMode(pc);
        }
    }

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
        UpdateTimexTapeMode(_cpu.PC);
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
        UpdateTimexTapeMode(_cpu.PC);
        _frameCompleted = _tacts >= _nextFrameStartTact + _tactsInCurrentFrame;
        CompleteMachineFrame();
    }

    // ------------------------------------------------------------------------------------------
    // Counters, for the tests

    internal int AyCurrentOutput => PsgCurrentOutput;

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
