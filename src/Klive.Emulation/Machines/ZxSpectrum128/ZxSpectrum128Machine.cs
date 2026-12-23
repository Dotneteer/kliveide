// Ported from the current Klive IDE's src/emu/machines/zxSpectrum128/wasm/sp128/sp128.c, commit
// f0f84414ca (ZX Spectrum 128K plan, N1, N5): the 128K's timing, CPU hooks, ports, lifecycle and
// frame; and, from 9189b86a72, the Pentagon's timing and its Beta 128 (ZX Spectrum clones plan, N1,
// D1, D2) and the Scorpion's timing and ports (N2). Not ported: the DivMMC, the Interface 1, RZX, the tact
// rebase (48K plan, N5), and the history, profile, condition and debug-loop parts; the code keeps a
// comment where they hook in. The AY is the shared core's
// (ZxSpectrumCore.Psg.cs); this file wires it to its ports and to the beeper's hooks.

using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.ZxSpectrum128;

/// <summary>The models of the ZX Spectrum 128K's machine: the same hardware with other timing.</summary>
public enum ZxSpectrum128Model
{
    /// <summary>The Sinclair 128K: 70,908 tacts a frame at 3.5469 MHz.</summary>
    Sinclair128,

    /// <summary>The Pentagon 128: 71,680 tacts a frame at 3.5 MHz, with no contention and no floating bus.</summary>
    Pentagon128,

    /// <summary>
    /// The Scorpion ZS-256: 69,888 tacts a frame at 3.5 MHz with no contention, 256K of RAM, and a second
    /// paging port, $1FFD.
    /// </summary>
    ScorpionZs256,
}

/// <summary>The Sinclair ZX Spectrum 128K, and its clones, the Pentagon 128 and the Scorpion ZS-256.</summary>
public sealed partial class ZxSpectrum128Machine : ZxSpectrumCore, IMachine, IDiskDrives
{
    private const int BaseClockFrequency128 = 3546900;
    private const int BaseClockFrequencyClones = 3500000;

    /*
     * The 128K's INT pulse: 35 T-states (the ZXE wiki's Timings table, "14364/35"). ZX Spectrum
     * Timing Tests 128K fails all its uncontended tests with the 48K's 32.
     */
    private const int InterruptTacts128 = 35;

    /* The Pentagon's, from the ZX Spectrum Next's VHDL (SP128_PENTAGON_INTERRUPT_TACTS) */
    private const int InterruptTactsPentagon = 36;

    /* The Scorpion's, the 48K's (SP128_SCORPION_INTERRUPT_TACTS) */
    private const int InterruptTactsScorpion = 32;

    /*
     * The Scorpion's paging ports (SP128_SCORPION_PORT_MASK): $7FFD answers with A0, A2, A5, A12 and A14
     * high and A1 and A15 low, and $1FFD the same with A14 low.
     */
    private const int ScorpionPortMask = 0xd027;
    private const int ScorpionPort7ffd = 0x5025;
    private const int ScorpionPort1ffd = 0x1025;

    /* 48 BASIC's tape routines, which the tape traps stand in for: SA-BYTES to the end of LD-BYTES */
    private const int TapeRoutinesStart = 0x04c2;
    private const int TapeRoutinesEnd = 0x0605;

    /*
     * How much later than its tables the Pentagon's raster is: its frame starts with the interrupt,
     * 17,982.5 T before the first fetch of line 80, which the tables put at 80 x 224 = 17,920 T
     * (SP128_PENTAGON_RASTER_SHIFT, where the C core derives it from the VHDL).
     */
    private const int PentagonRasterShift = 62;

    /* The 128K's level scale leaves room for the AY beside the beeper (SP128_AUDIO_SAMPLE_SCALE) */
    private const double AudioSampleScale128 = 24576.0;

    /* sp128UlaConfig: 311 lines of 228 T, the ULA's reads 2 T after the tables' fetches */
    private static readonly ScreenConfig _config128 =
        new(8, 7, 48, 48, 8, 192, 24, 24, 128, 40, 12, 2, 1, [4, 3, 2, 1, 0, 0, 6, 5], 2);

    /* sp128PentagonConfig: 320 lines of 224 T, no contention, the picture as large as the 128K's */
    private static readonly ScreenConfig _configPentagon =
        new(16, 16, 48, 48, 0, 192, 24, 24, 128, 32, 16, 2, 1, [0, 0, 0, 0, 0, 0, 0, 0], 0);

    /* sp128ScorpionConfig: the 48K's 312 lines of 224 T, no contention */
    private static readonly ScreenConfig _configScorpion =
        new(8, 8, 48, 48, 8, 192, 24, 24, 128, 40, 8, 2, 1, [0, 0, 0, 0, 0, 0, 0, 0], 0);

    private readonly Z80Cpu<ZxSpectrum128Bus> _cpu;
    private int _romUploadCount;
    private uint _romChecksum;

    /* What the timing decides beside the tables (sp128Contended, sp128HasFloatingBus) */
    private bool _contended = true;
    private bool _hasFloatingBus = true;

    /* The tape traps assume 48 BASIC's LD-BYTES; the host turns them off for a ROM without it */
    private bool _tapeTrapsEnabled = true;

    /* ... and the machine does so itself for a Scorpion ROM whose tape routines are not 48 BASIC's */
    private bool _romHasTapeRoutines = true;

    /// <summary>Creates the machine with the Sinclair 128K ROMs, which its clones boot too, powered on.</summary>
    public ZxSpectrum128Machine(ZxSpectrum128Model model = ZxSpectrum128Model.Sinclair128)
        : this(LoadRom("sp128-0.rom"), LoadRom("sp128-1.rom"), model)
    {
    }

    /// <summary>Creates the machine with other ROMs, 16K each, powered on.</summary>
    public ZxSpectrum128Machine(
        ReadOnlySpan<byte> rom0, ReadOnlySpan<byte> rom1, ZxSpectrum128Model model = ZxSpectrum128Model.Sinclair128)
    {
        _cpu = new Z80Cpu<ZxSpectrum128Bus>(new ZxSpectrum128Bus(this));
        _pixelBufferStartLines = 0;
        UploadRom(0, rom0);
        UploadRom(1, rom1);
        HardReset(model);
    }

    /// <summary>Puts a ROM image into ROM 0 (the 128K editor) or ROM 1 (48 BASIC), up to 16K of it.</summary>
    public void UploadRom(int rom, ReadOnlySpan<byte> image)
    {
        for (var offset = 0; offset < image.Length; offset++)
        {
            UploadRomByte(rom, offset, image[offset]);
        }
    }

    /// <inheritdoc/>
    public override Z80Core Cpu => _cpu;

    /// <summary>The model the last hard reset set.</summary>
    public ZxSpectrum128Model Model { get; private set; }

    private protected override int FrameLength => _tactsInCurrentFrame;

    private static byte[] LoadRom(string name)
    {
        using var stream = typeof(ZxSpectrum128Machine).Assembly.GetManifestResourceStream($"Klive.Emulation.Roms.{name}")
            ?? throw new InvalidOperationException($"The ZX Spectrum 128K ROM {name} is not embedded.");
        var rom = new byte[stream.Length];
        stream.ReadExactly(rom);
        return rom;
    }

    // ------------------------------------------------------------------------------------------
    // The CPU's hooks (ZxSpectrum128Bus calls them)

    /* The machine counts the tacts alone during a cycle; the CPU's copy is set after it (tactPlusN128) */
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

    /* A read or a write: the 128K times them alike (sp128DelayMemoryAccess) */
    internal void CpuDelayMemoryAccess(int address)
    {
        if (IsContendedAddress(address))
        {
            CpuApplyContention();
        }
        CpuTactPlusN(3);
    }

    internal void CpuDelayAddressBusAccess(int address)
    {
        if (IsContendedAddress(address))
        {
            CpuApplyContention();
        }
    }

    /* A port is contended where its address would be (sp128DelayPortAccess) */
    internal void CpuDelayPortAccess(int address)
    {
        var lowBit = (address & 0x0001) != 0;
        if (IsContendedAddress(address))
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

    /* Snow: a refresh with I in contended memory, bank 5 at $4000 or an odd bank at $C000 */
    internal void CpuRefresh(ushort address)
    {
        // RZX: rzxCountFetch() counts the fetch here.
        if (((_snowSlots >> ((address >> 14) & 0x03)) & 0x01) != 0)
        {
            UlaSnowRefresh((byte)address);
        }
    }

    internal bool CaptureBusEvents => _captureBusEvents;

    // ------------------------------------------------------------------------------------------
    // The ports beside $FE (sp128ReadNonFePort, sp128WriteNonFePort)

    // DivMMC and Interface 1: their ports come first here.
    private protected override byte ReadNonFePort(int address)
    {
        if (_trdosPaged && Beta128.IsPort(address))
        {
            return Beta.ReadPort(address, _tacts, TactsPerMillisecond());
        }
        if ((address & 0xc002) == 0xc000)
        {
            return PsgDataRead();
        }
        if ((address & 0x00e0) == 0 || !_hasFloatingBus)
        {
            return 0xff;
        }
        return ReadFloatingBus128();
    }

    // DivMMC and Interface 1: their ports come first here.
    private protected override void WriteNonFePort(int address, byte value)
    {
        if (_trdosPaged && Beta128.IsPort(address))
        {
            Beta.WritePort(address, value, _tacts, TactsPerMillisecond());
            return;
        }
        if (Model == ZxSpectrum128Model.ScorpionZs256)
        {
            var decoded = address & ScorpionPortMask;
            if (decoded == ScorpionPort1ffd)
            {
                WritePort1ffd(value);
                return;
            }
            if ((address & 0xc002) == 0x4000 && decoded != ScorpionPort7ffd)
            {
                // The 128K's $7FFD answers here; the Scorpion's decodes more lines.
                return;
            }
        }
        if ((address & 0xc002) != 0x4000)
        {
            if ((address & 0xc002) == 0xc000)
            {
                PsgAddressWrite(value & 0x0f);
                return;
            }
            if ((address & 0xc002) == 0x8000)
            {
                PsgDataWrite(value);
            }
            return;
        }
        WritePort7ffd(value);
    }

    /* BETA128_TACTS_PER_MS: the disks turn in real time, whatever the multiplier */
    private double TactsPerMillisecond() => (double)_baseClockFrequency * _clockMultiplier / 1000;

    /*
     * sp128BaseClockFrequency is a double, so the tape's pause keeps the clock's fraction (3,546.9 T
     * a millisecond), and the product is truncated where tapeBlockPauseTacts returns it.
     */
    private protected override long TapePauseTacts(int pauseAfter) => (long)((double)_baseClockFrequency / 1000 * pauseAfter);

    // ------------------------------------------------------------------------------------------
    // The AY's sample in the beeper's (the SP48_AUDIO_* defines before sp128.c includes the beeper)

    private protected override void BeforeAudioSample(double sampleEndTact) => PsgPrepareAudioSample(sampleEndTact);

    private protected override double AudioExtraLevel() => PsgAudioLevel();

    private protected override double AyChannelAudioLevel(int channel) => PsgChannelAudioLevel(channel);

    private protected override double HeardAudioExtraLevel() => PsgHeardAudioLevel();

    // ------------------------------------------------------------------------------------------
    // The AY's state for the IDE (sp128GetPsg*, sp128SetPsgRegisterIndex, sp128*PsgRegisterValue)

    /// <summary>The AY register selected, 0-31; from 16 on the AY ignores its data port.</summary>
    public int AyRegisterIndex => PsgRegisterIndex;

    /// <summary>Selects an AY register as $FFFD does, without moving the AY's clock.</summary>
    public void SetAyRegisterIndex(int index) => PsgSetRegisterIndex(index);

    /// <summary>An AY register's value as written, 0-15.</summary>
    public byte GetAyRegisterValue(int index) => PsgGetRegisterValue(index);

    /// <summary>Writes the selected AY register as $BFFD does.</summary>
    public void WriteAyRegisterValue(byte value) => PsgDataWrite(value);

    /// <summary>Reads the selected AY register as $FFFD does, through its read mask.</summary>
    public byte ReadAyRegisterValue() => PsgDataRead();

    /// <summary>A channel's (0-2: A, B, C) tone period.</summary>
    public int GetAyTonePeriod(int channel) => PsgTonePeriod(channel);

    /// <summary>A channel's (0-2: A, B, C) fixed volume, 0-15.</summary>
    public int GetAyVolume(int channel) => PsgVolume(channel);

    /// <summary>The sum of the three channels' levels on MAME's 16-bit volume table, now.</summary>
    public int AyCurrentOutput => PsgCurrentOutput;

    /*
     * The 128K's floating bus (sp128ReadFloatingBus): the byte the ULA fetches 3 T-states before
     * the read, from the visible screen bank, with no snow address.
     */
    private byte ReadFloatingBus128()
    {
        var currentTactIndex = (CurrentFrameTact() + _tactsInFrame - 3) % _tactsInFrame;
        ref readonly var ulaTact = ref _rendering[currentTactIndex];
        switch (ulaTact.Phase)
        {
            case RenderPhaseBorderFetchPixel:
            case RenderPhaseDisplayB1FetchB2:
            case RenderPhaseDisplayB2FetchB1:
                return ReadScreenMemoryOffset(ulaTact.PixelAddress);
            case RenderPhaseBorderFetchAttr:
            case RenderPhaseDisplayB1FetchA2:
            case RenderPhaseDisplayB2FetchA1:
                return ReadScreenMemoryOffset(ulaTact.AttributeAddress);
            default:
                return 0xff;
        }
    }

    // ------------------------------------------------------------------------------------------
    // Lifecycle and execution

    private static int NormalizeClockMultiplier(int value) => value switch
    {
        1 or 2 or 4 or 6 or 8 or 10 or 12 or 16 or 20 or 24 or 32 or 40 or 48 or 56 or 64 => value,
        _ => 1,
    };

    /*
     * The fast-load trap, while 48 BASIC is paged in (sp128.c's updateTapeMode). TR-DOS lies over 48
     * BASIC, and its code at the traps' addresses is not the tape's, so nothing starts there; what runs
     * goes on. The C core does not check that. The Scorpion's RAM bank 0 and service ROM cover
     * 48 BASIC too, and are treated alike; the C core then stops watching what runs.
     */
    private void UpdateTapeMode128(ushort pc)
    {
        if (_selectedRom == 1 && _tapeTrapsEnabled && _romHasTapeRoutines && (!_romCovered || _tapeMode != TapeModePassive))
        {
            UpdateTapeMode(pc);
        }
    }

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

    /* The C core rebases its 32-bit counter here; a 64-bit counter needs none (48K plan, N5) */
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

    /*
     * The model's timing (sp128ApplyTiming). The tables are built for a
     * raster whose frame starts at its first line; the Pentagon's interrupt falls elsewhere, so its
     * tables move until frame tact 0 is the interrupt.
     */
    private void ApplyTiming()
    {
        var pentagon = Model == ZxSpectrum128Model.Pentagon128;
        var clone = Model != ZxSpectrum128Model.Sinclair128;
        _baseClockFrequency = clone ? BaseClockFrequencyClones : BaseClockFrequency128;
        _interruptTacts = pentagon ? InterruptTactsPentagon : clone ? InterruptTactsScorpion : InterruptTacts128;
        _contended = !clone;
        _hasFloatingBus = !pentagon;
        _audioSampleScale = AudioSampleScale128;
        InitializeTimingTables(pentagon ? _configPentagon : clone ? _configScorpion : _config128);
        if (pentagon)
        {
            UlaRotateTimingTables(PentagonRasterShift);
        }
        SetAudioSampleRate(_audioSampleRate);
    }

    /// <summary>
    /// The reset button: the CPU, the paging and the machine's state restart, and the tape is taken
    /// out (sp128Reset clears it); the memory stays.
    /// </summary>
    public void Reset()
    {
        if (_screenLineTime == 0)
        {
            ApplyTiming();
        }
        _cpu.Reset();
        _frames = 0;
        _tacts = 0;
        _clockMultiplier = 1;
        _targetClockMultiplier = 1;
        _tactsInCurrentFrame = _tactsInFrame;
        _nextFrameStartTact = 0;
        _frameCompleted = false;
        _frameBegun = false;
        _selectedRom = 0;
        _selectedBank = 0;
        _pagingEnabled = true;
        _port7ffd = 0;
        _port1ffd = 0;
        _useShadowScreen = false;
        ResetPortFe();
        _borderFrameStartTact = 0;
        _lastRenderedFrameTact = 0;
        _diagnosticFlags = 0;
        ResetPsg();
        TapeClear();
        _totalContentionDelaySinceStart = 0;
        _contentionDelaySincePause = 0;
        _cpuInstructionsExecuted = 0;
        _cpuFrameSliceInstructions = 0;
        _interruptsRaised = 0;
        _interruptLineActive = false;
        ResetKeyboard();
        _trdosPaged = false;
        Beta.Reset(_tacts, TactsPerMillisecond());
        // DivMMC and Interface 1: zxdcReset(0) and zxIf1Reset() reset them here.
        ResetAudio();
        RebuildMemorySlotMap();
        RenderUlaDisplay();
    }

    /// <summary>Power-on as <paramref name="model"/>: the timing, the clock, the RAM and the machine's state.</summary>
    public void HardReset(ZxSpectrum128Model model)
    {
        Model = model;
        // RZX: sp128RzxSetMode(RZX_MODE_OFF).
        ApplyTiming();
        SelectRoms();
        ClearRam();
        // DivMMC: zxdcReset(1).
        Reset();
    }

    /// <summary>Power-on as the current <see cref="Model"/>.</summary>
    public void HardReset() => HardReset(Model);

    /// <summary>Draws the whole picture from the memory as it is now.</summary>
    public void RenderInstantScreen() => RenderUlaDisplay();

    /// <summary>
    /// Late ("alternate") ULA timing: every timing one tact later against the interrupt. A setting
    /// of the machine, not of its state: it survives resets. The clones have no such variant, and
    /// ignore it.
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
            if (_screenLineTime != 0)
            {
                ApplyTiming();
            }
        }
    }

    /// <summary>
    /// The snow effect; off leaves the refresh's contention, which is timing. It needs contended
    /// memory, so the clones never show it.
    /// </summary>
    public bool SnowEffect
    {
        get => _ulaSnowEnabled;
        set
        {
            _ulaSnowEnabled = value;
            _snowSlots = value ? _contendedSlots : (byte)0;
        }
    }

    /// <summary>The tape traps: off for a ROM without 48 BASIC's LD-BYTES.</summary>
    public bool TapeTrapsEnabled
    {
        get => _tapeTrapsEnabled;
        set => _tapeTrapsEnabled = value;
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
        // RZX: a playing recording runs sp128ExecutePlayInstruction instead.
        if (_frameCompleted)
        {
            BeginMachineFrame();
        }
        // Interface 1: a frozen CPU runs sp128If1RunFrozen instead.
        if (_captureBusEvents)
        {
            _cpu.ClearBusEvents();
        }
        UpdateTapeMode128(_cpu.PC);
        var intActive = ShouldRaiseInterrupt();
        if (intActive && !_interruptLineActive)
        {
            _interruptsRaised++;
        }
        _interruptLineActive = intActive;
        _cpu.SigInt = intActive;
        // DivMMC: zxdcNmiBeforeCycle() and zxdcNmiAfterCycle() wrap the cycle.
        _cpu.ExecuteCpuCycle();
        _cpu.Tacts = _tacts;
        _cpuInstructionsExecuted++;
        _cpuFrameSliceInstructions++;
        UpdateTapeMode128(_cpu.PC);
        _frameCompleted = _tacts >= _nextFrameStartTact + _tactsInCurrentFrame;
        // RZX: rzxRecAfterStep() records the step here.
        CompleteMachineFrame();
    }

    /* The contention of an address-bus access outside the CPU's cycles (sp128DelayAddressBusAccess) */
    internal void DelayAddressBusAccess(int address)
    {
        if (IsContendedAddress(address))
        {
            ApplyContentionDelay();
        }
    }

    /* A new run restarts the "since pause" counter (the host's resetContentionDelaySincePause) */
    internal void ResetContentionDelaySincePause() => _contentionDelaySincePause = 0;

    internal void ResetContentionCounters()
    {
        _totalContentionDelaySinceStart = 0;
        _contentionDelaySincePause = 0;
    }

    internal void SetTacts(long value) => _tacts = value;

    // ------------------------------------------------------------------------------------------
    // Counters and diagnostics, for the tests and the IDE

    internal int RomUploadCount => _romUploadCount;

    internal uint RomChecksum => _romChecksum;

    internal int CurrentFrameTactValue => CurrentFrameTact();

    internal int InterruptTacts => _interruptTacts;

    internal byte GetContentionValue(int tact) => _contention[tact % _tactsInFrame];

    internal void SetContentionValue(int tact, byte value)
    {
        if (tact < _tactsInFrame)
        {
            _contention[tact] = value;
        }
    }

    internal byte GetRenderingPhase(int tact) => _rendering[tact % _tactsInFrame].Phase;

    internal ushort GetRenderingPixelAddress(int tact) => _rendering[tact % _tactsInFrame].PixelAddress;

    internal void RenderToBeam() => RenderUlaUntilCurrentTact();

    internal long TotalContentionDelaySinceStart => _totalContentionDelaySinceStart;

    internal long ContentionDelaySincePause => _contentionDelaySincePause;

    internal long NextFrameStartTact => _nextFrameStartTact;

    internal bool FrameCompleted => _frameCompleted;

    internal long InterruptsRaised => _interruptsRaised;

    internal bool InterruptLineActive => _interruptLineActive;

    internal int RasterLines => _rasterLines;

    internal int ScreenLineTime => _screenLineTime;

    internal int FirstDisplayLine => _firstDisplayLine;

    internal int FirstVisibleLine => _firstVisibleLine;

    internal byte UlaFetchDelay => _ulaFetchDelay;
}
