// Ported from the current Klive IDE's src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, N1-N6): the gate array's timing, the CPU hooks, the ports,
// the lifecycle and the frame. Not ported: the DivMMC, RZX, the tact rebase (48K plan, N5), and the
// history, profile, condition and debug-loop parts; the code keeps a comment where they hook in.
// The floppy controller is Upd765.cs, and the AY the shared core's (ZxSpectrumCore.Psg.cs).
//
// One addition: the clock multiplier. The C core has the variable, which nothing sets, so the
// current Klive IDE runs this machine at 1x only; here it works as the 128K's.

using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.ZxSpectrumP3;

/// <summary>The Amstrad ZX Spectrum +2A and +3, and the +2E and +3E, which are the same hardware with other ROMs.</summary>
public sealed partial class ZxSpectrumP3Machine : ZxSpectrumCore, IMachine, IDiskDrives
{
    private const int BaseClockFrequencyP3 = 3546900;

    /*
     * spp3eUlaConfig: 311 lines of 228 T. The gate array reads $4000's bitmap at 14,367 (the ZXE
     * wiki's +2A/+3 Floating Bus Test table, from real machines), 5 T after the tables' fetch. The
     * contention the shared builder writes from these values is replaced by BuildGateArrayContention.
     */
    private static readonly ScreenConfig _configP3 =
        new(8, 7, 48, 48, 8, 192, 24, 24, 128, 40, 12, 2, 1, [0, 7, 6, 5, 4, 3, 2, 1], 5);

    /*
     * Where on a display line the gate array's first 7 is, in T-states after the line's first cell
     * (frame tact 14,364 on the top line). The published sources disagree (14,367 and 14,363), and
     * no real-machine result decides it; the C core's table always had it here.
     */
    private const int ContentionPeakOffset = 0;

    private readonly Z80Cpu<ZxSpectrumP3Bus> _cpu;

    /// <summary>Creates a +2A, or the machine of <paramref name="model"/>, with its ROMs, powered on.</summary>
    public ZxSpectrumP3Machine(ZxSpectrumP3Model? model = null)
        : this(CheckModel(model ?? new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 0)), roms: null)
    {
    }

    /// <summary>Creates the machine with other ROMs, 16K each, and no drives, powered on.</summary>
    public ZxSpectrumP3Machine(byte[] rom0, byte[] rom1, byte[] rom2, byte[] rom3)
        : this(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 0), [rom0, rom1, rom2, rom3])
    {
    }

    private ZxSpectrumP3Machine(ZxSpectrumP3Model model, byte[][]? roms)
    {
        _cpu = new Z80Cpu<ZxSpectrumP3Bus>(new ZxSpectrumP3Bus(this));
        _pixelBufferStartLines = 0;
        _portFeSensesEar = false;
        _ulaSnowEnabled = false;
        Model = model;
        _fdc = new Upd765(model.DriveCount);
        if (roms is null)
        {
            LoadRoms();
        }
        else
        {
            for (var rom = 0; rom < RomCount; rom++)
            {
                UploadRom(rom, roms[rom]);
            }
        }
        HardReset();
    }

    /// <summary>The model: its ROM set and its drives.</summary>
    public ZxSpectrumP3Model Model { get; private set; }

    /// <inheritdoc/>
    public override Z80Core Cpu => _cpu;

    private protected override int FrameLength => _tactsInCurrentFrame;

    private static ZxSpectrumP3Model CheckModel(ZxSpectrumP3Model model)
    {
        ArgumentNullException.ThrowIfNull(model);
        if (model.DriveCount is < 0 or > 2)
        {
            throw new ArgumentOutOfRangeException(nameof(model), model.DriveCount, "The machine has 0, 1 or 2 drives.");
        }
        return model;
    }

    private void LoadRoms()
    {
        for (var rom = 0; rom < RomCount; rom++)
        {
            var name = $"{Model.RomFileStem}-{rom}.rom";
            using var stream = typeof(ZxSpectrumP3Machine).Assembly.GetManifestResourceStream($"Klive.Emulation.Roms.{name}")
                ?? throw new InvalidOperationException($"The ZX Spectrum +2A/+3 ROM {name} is not embedded.");
            var image = new byte[SlotSize];
            stream.ReadExactly(image);
            UploadRom(rom, image);
        }
    }

    // ------------------------------------------------------------------------------------------
    // The CPU's hooks (ZxSpectrumP3Bus calls them)

    /* The machine counts the tacts alone during a cycle; the CPU's copy is set after it (spp3eTactPlusN) */
    internal void CpuTactPlusN(int value)
    {
        _tacts += value;
        SetNextAudioSample();
    }

    /* A read or a write: the gate array times them alike (spp3eDelayMemoryAccess) */
    internal void CpuDelayMemoryAccess(int address)
    {
        if (IsContendedAddress(address))
        {
            ApplyContentionDelay();
        }
        CpuTactPlusN(3);
    }

    internal bool CaptureBusEvents => _captureBusEvents;

    // ------------------------------------------------------------------------------------------
    // The ports beside $FE (spp3eReadPort, spp3eWritePort)

    // DivMMC: its ports come first here.
    private protected override byte ReadNonFePort(int address)
    {
        if ((address & 0xc002) == 0xc000)
        {
            return PsgDataRead();
        }
        if ((address & 0x00e0) == 0)
        {
            return 0xff;
        }
        switch (address & 0xf002)
        {
            case 0x2000:
                return _fdc.ReadMainStatusRegister();
            case 0x3000:
                return _fdc.ReadDataRegister();
        }
        return (address & 0x0003) == 0x0001 && _pagingEnabled ? ReadFloatingBusP3() : (byte)0xff;
    }

    // DivMMC: its ports come first here.
    private protected override void WriteNonFePort(int address, byte value)
    {
        switch (address & 0xc002)
        {
            case 0xc000:
                PsgAddressWrite(value & 0x0f);
                return;
            case 0x8000:
                PsgDataWrite(value);
                return;
            case 0x4000:
                WritePort7ffd(value);
                return;
        }
        switch (address & 0xf002)
        {
            case 0x1000:
                WritePort1ffd(value);
                return;
            case 0x3000:
                _fdc.WriteDataRegister(value);
                return;
        }
    }

    // ------------------------------------------------------------------------------------------
    // The disks (D3, D4: the C's upload functions are one InsertDisk)

    private Upd765 _fdc;

    /// <inheritdoc/>
    public int DriveCount => Model.DriveCount;

    /// <inheritdoc/>
    public void InsertDisk(int drive, DiskImage disk, bool writeProtected)
    {
        ArgumentNullException.ThrowIfNull(disk);
        CheckedDrive(drive).Insert(disk, writeProtected);
    }

    /// <inheritdoc/>
    public DiskSystem DiskSystem => DiskSystem.Plus3;

    /// <inheritdoc/>
    public void CheckDisk(DiskImage disk)
    {
        ArgumentNullException.ThrowIfNull(disk);
        DiskDrive.CheckRoom(disk);
    }

    /// <inheritdoc/>
    public DiskImage? GetDisk(int drive) => CheckedDrive(drive) is { HasDisk: true } holder ? holder.ToDiskImage() : null;

    /// <inheritdoc/>
    public void EjectDisk(int drive) => CheckedDrive(drive).Eject();

    /// <inheritdoc/>
    public bool HasDisk(int drive) => CheckedDrive(drive).HasDisk;

    /// <inheritdoc/>
    public bool IsDiskWriteProtected(int drive) => CheckedDrive(drive).WriteProtected;

    /// <inheritdoc/>
    public void SetDiskWriteProtected(int drive, bool value) => CheckedDrive(drive).WriteProtected = value;

    /// <inheritdoc/>
    public DiskChanges? TakeDiskChanges(int drive) => CheckedDrive(drive).TakeChanges();

    /* The controller, for the tests */
    internal Upd765 Fdc => _fdc;

    private DiskDrive CheckedDrive(int drive)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(drive);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(drive, Model.DriveCount);
        return _fdc.Drive(drive);
    }

    // ------------------------------------------------------------------------------------------
    // The AY's sample in the beeper's (the SP48_AUDIO_* defines before spp3e.c includes the beeper)

    private protected override void BeforeAudioSample(double sampleEndTact) => PsgPrepareAudioSample(sampleEndTact);

    private protected override double AudioExtraLevel() => PsgAudioLevel();

    private protected override double AyChannelAudioLevel(int channel) => PsgChannelAudioLevel(channel);

    private protected override double HeardAudioExtraLevel() => PsgHeardAudioLevel();

    // ------------------------------------------------------------------------------------------
    // The AY's state for the IDE (spp3eGetPsg*, spp3eSetPsgRegisterIndex, spp3e*PsgRegisterValue)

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
     * The gate array's floating bus (spp3eReadFloatingBus): while it fetches, its last read; else
     * the last byte through contended memory, with bit 0 set.
     */
    private byte ReadFloatingBusP3()
    {
        RenderUlaUntilCurrentTact();
        var currentTactIndex = (CurrentFrameTact() + _tactsInFrame - 3) % _tactsInFrame;
        return _rendering[currentTactIndex].Phase switch
        {
            RenderPhaseBorder or RenderPhaseNone or RenderPhaseDisplayB1 or RenderPhaseDisplayB2 =>
                (byte)(_lastContendedValue | 0x01),
            _ => _lastUlaReadValue,
        };
    }

    // ------------------------------------------------------------------------------------------
    // Lifecycle and execution

    private static int NormalizeClockMultiplier(int value) => value switch
    {
        1 or 2 or 4 or 6 or 8 or 10 or 12 or 16 or 20 or 24 or 32 or 40 or 48 or 56 or 64 => value,
        _ => 1,
    };

    /*
     * +3 BASIC enters ROM 3's SA-BYTES here, after the two instructions that push SA/LD-RET: it has
     * a return address of its own. The C core watches $04C2 only, where 48 BASIC enters, so it captures no
     * SAVE from +3 BASIC (plan, T2).
     */
    private const ushort SaveBytesFromPlus3Basic = 0x04c6;

    /*
     * SA/LD-RET, which makes the pulse that ends a block. +3 BASIC comes here through its ROM
     * switching, so that pulse is not 48 BASIC's 947 T but 1,500 T or more, by the contention: near
     * a 1 bit's 1,710. So the block ends when the ROM comes here with every byte sent, DE counted
     * past 0. A BREAK comes here too, with bytes left.
     */
    private const ushort SaveReturn = 0x053f;

    /* The fast-load trap and the SAVE's capture, while 48 BASIC is selected (spp3eUpdateTapeMode) */
    private void UpdateTapeModeP3(ushort pc)
    {
        if (_selectedRom == 3)
        {
            UpdateTapeMode(pc);
            if (pc == SaveBytesFromPlus3Basic && _tapeMode == TapeModePassive)
            {
                BeginTapeSave();
            }
            else if (pc == SaveReturn && _cpu.DE == 0xffff)
            {
                EndTapeSaveBlock();
            }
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
        _cpuFrameSliceInstructions = 0;
        _fdc.OnFrameCompleted(_clockMultiplier);
    }

    /*
     * The gate array's contention: per display line 1, 0, then 7, 6, 5, 4, 3, 2, 1, 0 sixteen times,
     * the last 0 130 T-states after the first 1 (WoS 128K reference, "+2A/+3"). It contends only MREQ
     * cycles, so the bus applies it to memory reads and writes alone.
     */
    private void BuildGateArrayContention()
    {
        Array.Clear(_contention, 0, _tactsInFrame);
        for (var line = 0; line < _configP3.DisplayLines; line++)
        {
            var peak = ((_firstDisplayLine + line) * _screenLineTime) + ContentionPeakOffset;
            for (var tact = peak - 2; tact <= peak + 127; tact++)
            {
                _contention[tact] = (byte)(7 - ((tact + 8 - peak) & 0x07));
            }
        }
    }

    /* The C core makes the tables at each reset; nothing changes them after the power-on */
    private void ApplyTiming()
    {
        _baseClockFrequency = BaseClockFrequencyP3;
        InitializeTimingTables(_configP3);
        BuildGateArrayContention();
        SetAudioSampleRate(_audioSampleRate);
    }

    /// <summary>
    /// The reset button: the CPU, the paging and the machine's state restart, and the tape and the
    /// disks are taken out (spp3eReset clears them); the memory stays.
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
        _borderFrameStartTact = 0;
        _lastRenderedFrameTact = 0;
        _totalContentionDelaySinceStart = 0;
        _contentionDelaySincePause = 0;
        _cpuInstructionsExecuted = 0;
        _cpuFrameSliceInstructions = 0;
        _diagnosticFlags = 0;
        _frameCompleted = false;
        _frameBegun = false;
        _interruptsRaised = 0;
        _interruptLineActive = false;
        ResetPortFe();
        // DivMMC: zxdcReset(0).
        ResetMemory();
        ResetPsg();
        ResetAudio();
        TapeClear();
        _fdc.Reset();
        ResetKeyboard();
        RenderUlaDisplay();
    }

    /// <summary>Power-on: the machine's state and an empty RAM.</summary>
    public void HardReset()
    {
        // RZX: spp3eRzxSetMode(RZX_MODE_OFF). DivMMC: zxdcReset(1).
        // The C core clears the RAM after the reset, so its picture shows the old RAM until a frame runs.
        ClearRam();
        Reset();
    }

    /// <summary>Power-on as another model: its ROMs and its drives (N6).</summary>
    public void HardReset(ZxSpectrumP3Model model)
    {
        CheckModel(model);
        Model = model;
        _fdc = new Upd765(model.DriveCount);
        LoadRoms();
        HardReset();
    }

    /// <summary>Draws the whole picture from the memory as it is now.</summary>
    public void RenderInstantScreen() => RenderUlaDisplay();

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
        // RZX: a playing recording runs spp3eExecutePlayInstruction instead.
        if (_frameCompleted)
        {
            BeginMachineFrame();
        }
        if (_captureBusEvents)
        {
            _cpu.ClearBusEvents();
        }
        UpdateTapeModeP3(_cpu.PC);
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
        UpdateTapeModeP3(_cpu.PC);
        _frameCompleted = _tacts >= _nextFrameStartTact + _tactsInCurrentFrame;
        // RZX: rzxRecAfterStep() records the step here.
        CompleteMachineFrame();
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

    internal long TotalContentionDelaySinceStart => _totalContentionDelaySinceStart;

    internal long ContentionDelaySincePause => _contentionDelaySincePause;

    internal long NextFrameStartTact => _nextFrameStartTact;

    internal long InterruptsRaised => _interruptsRaised;

    internal bool InterruptLineActive => _interruptLineActive;

    internal int RasterLines => _rasterLines;

    internal int ScreenLineTime => _screenLineTime;

    internal byte UlaFetchDelay => _ulaFetchDelay;
}
