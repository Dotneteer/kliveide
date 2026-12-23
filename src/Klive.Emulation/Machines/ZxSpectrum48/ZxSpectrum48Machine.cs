// Ported from the current Klive IDE's src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c, commit
// f0f84414ca (ZX Spectrum 48K plan, N2, N7): the 48K's CPU hooks, lifecycle and frame. The Timex build
// (SP48_SCLD) is in Machines/Timex. Not ported: the DivMMC, the Interface 1, RZX, the tact rebase (N5), and the
// history, profile, condition and debug-loop parts; the code keeps a comment where they hook in.

using Klive.Emulation.Spectrum;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.ZxSpectrum48;

/// <summary>The ZX Spectrum 48K's models.</summary>
public enum ZxSpectrum48Model
{
    /// <summary>The 48K, PAL: 69,888 tacts a frame at 3.5 MHz.</summary>
    Pal48,

    /// <summary>The 48K, NTSC: 59,136 tacts a frame at 3.5275 MHz.</summary>
    Ntsc48,

    /// <summary>The 16K, PAL: no RAM above $8000, which reads $FF.</summary>
    Pal16,
}

/// <summary>The ZX Spectrum 48K, and its 16K and NTSC models.</summary>
public sealed partial class ZxSpectrum48Machine : ZxSpectrumCore, IMachine
{
    private const int MemorySize = 0x10000;

    private readonly Z80Cpu<ZxSpectrum48Bus> _cpu;
    private int _romUploadCount;
    private uint _romChecksum;

    /// <summary>Creates the machine with the Sinclair 48K ROM, powered on.</summary>
    public ZxSpectrum48Machine(ZxSpectrum48Model model = ZxSpectrum48Model.Pal48)
        : this(LoadRom(), model)
    {
    }

    /// <summary>Creates the machine with another 16K ROM, powered on.</summary>
    public ZxSpectrum48Machine(ReadOnlySpan<byte> rom, ZxSpectrum48Model model = ZxSpectrum48Model.Pal48)
    {
        _cpu = new Z80Cpu<ZxSpectrum48Bus>(new ZxSpectrum48Bus(this));
        UploadRom(rom);
        HardReset(model);
    }

    /// <summary>Puts a ROM image at $0000, up to 16K of it.</summary>
    public void UploadRom(ReadOnlySpan<byte> rom)
    {
        for (var offset = 0; offset < rom.Length; offset++)
        {
            UploadRomByte(offset, rom[offset]);
        }
    }

    /// <inheritdoc/>
    public override Z80Core Cpu => _cpu;

    /// <summary>The model the last hard reset set.</summary>
    public ZxSpectrum48Model Model { get; private set; }

    private protected override int FrameLength => _tactsInCurrentFrame;

    internal static byte[] LoadRom()
    {
        using var stream = typeof(ZxSpectrum48Machine).Assembly.GetManifestResourceStream("Klive.Emulation.Roms.sp48.rom")
            ?? throw new InvalidOperationException("The ZX Spectrum 48K ROM is not embedded.");
        var rom = new byte[stream.Length];
        stream.ReadExactly(rom);
        return rom;
    }

    // ------------------------------------------------------------------------------------------
    // The CPU's hooks (ZxSpectrum48Bus calls them)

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

    /* Snow: a refresh with I in $40-$7F disturbs the ULA's read */
    internal void CpuRefresh(ushort address)
    {
        // RZX: rzxCountFetch() counts the fetch here.
        if ((address & 0xc000) == 0x4000 && _ulaSnowEnabled)
        {
            UlaSnowRefresh((byte)address);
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

    /* The C core rebases its 32-bit counter here; a 64-bit counter needs none (N5) */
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
        if (_screenLineTime == 0)
        {
            InitializeTimingTables(PalConfig);
        }
        _cpu.Reset();
        ResetKeyboard();
        ResetPortFe();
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
        // DivMMC and Interface 1: zxdcReset(0) and zxIf1Reset() reset them here.
        RenderUlaDisplay();
    }

    /// <summary>Power-on as <paramref name="model"/>: the timing, the clock, the RAM and the machine's state.</summary>
    public void HardReset(ZxSpectrum48Model model)
    {
        Model = model;
        var is16k = model == ZxSpectrum48Model.Pal16;
        var isNtsc = model == ZxSpectrum48Model.Ntsc48;
        // History: sp48HistoryModel is set here; RZX: sp48RzxSetMode(RZX_MODE_OFF).
        _baseClockFrequency = isNtsc ? BaseClockFrequencyNtsc : BaseClockFrequencyPal;
        InitializeTimingTables(isNtsc ? NtscConfig : PalConfig);
        ClearRam(is16k);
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

    /// <summary>The snow effect; off leaves the refresh's contention, which is timing.</summary>
    public bool SnowEffect
    {
        get => _ulaSnowEnabled;
        set => _ulaSnowEnabled = value;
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
        // RZX: a playing recording runs sp48ExecutePlayInstruction instead.
        if (_frameCompleted)
        {
            BeginMachineFrame();
        }
        // Interface 1: a frozen CPU runs sp48If1RunFrozen instead.
        if (_captureBusEvents)
        {
            _cpu.ClearBusEvents();
        }
        UpdateTapeMode(_cpu.PC);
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
        UpdateTapeMode(_cpu.PC);
        _frameCompleted = _tacts >= _nextFrameStartTact + _tactsInCurrentFrame;
        // RZX: rzxRecAfterStep() records the step here.
        CompleteMachineFrame();
    }

    /* The contention of an address-bus access outside the CPU's cycles (sp48DelayAddressBusAccess) */
    internal void DelayAddressBusAccess(int address)
    {
        if (IsContendedMemory(address))
        {
            ApplyContentionDelay();
        }
    }

    /* An I/O cycle's timing outside the CPU's cycles (sp48DelayPortAccess) */
    internal void DelayPortAccess(int address)
    {
        var lowBit = (address & 0x0001) != 0;
        if (IsContendedIoAddress(address))
        {
            if (lowBit)
            {
                for (var i = 0; i < 4; i++)
                {
                    ApplyContentionDelay();
                    _tacts += 1;
                    SetNextAudioSample();
                }
            }
            else
            {
                ApplyContentionDelay();
                _tacts += 1;
                SetNextAudioSample();
                ApplyContentionDelay();
                _tacts += 3;
                SetNextAudioSample();
            }
        }
        else if (lowBit)
        {
            _tacts += 4;
            SetNextAudioSample();
        }
        else
        {
            _tacts += 1;
            SetNextAudioSample();
            ApplyContentionDelay();
            _tacts += 3;
            SetNextAudioSample();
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

    internal int AudioSampleCount => _audioSampleCount;

    internal int CurrentFrameTactValue => CurrentFrameTact();

    internal int TactsInCurrentFrame => _tactsInCurrentFrame;

    internal byte GetContentionValue(int tact) => _contention[tact % _tactsInFrame];

    internal void SetContentionValue(int tact, byte value) => _contention[tact % _tactsInFrame] = value;

    internal byte GetRenderingPhase(int tact) => _rendering[tact % _tactsInFrame].Phase;

    internal ushort GetRenderingPixelAddress(int tact) => _rendering[tact % _tactsInFrame].PixelAddress;

    internal ushort GetRenderingAttributeAddress(int tact) => _rendering[tact % _tactsInFrame].AttributeAddress;

    internal int GetRenderingPixelIndex(int tact) => _rendering[tact % _tactsInFrame].PixelIndex;

    internal void RenderToBeam() => RenderUlaUntilCurrentTact();

    internal long TotalContentionDelaySinceStart => _totalContentionDelaySinceStart;

    internal long ContentionDelaySincePause => _contentionDelaySincePause;

    internal long NextFrameStartTact => _nextFrameStartTact;

    internal bool FrameCompleted => _frameCompleted;

    internal long InterruptsRaised => _interruptsRaised;

    internal bool InterruptLineActive => _interruptLineActive;

    internal long CpuInstructionsExecuted => _cpuInstructionsExecuted;

    internal long CpuFrameSliceInstructions => _cpuFrameSliceInstructions;

    internal byte PortFeValue => _portFeValue;

    internal byte EarBit => _earBit;

    internal byte MicBit => _micBit;

    internal byte BeeperLevel => _beeperLevel;

    internal long EarBitChangedFrom0Tacts => _earBitChangedFrom0Tacts;

    internal long EarBitChangedFrom1Tacts => _earBitChangedFrom1Tacts;

    internal uint DiagnosticFlags => _diagnosticFlags;

    internal int RasterLines => _rasterLines;

    internal int ScreenLineTime => _screenLineTime;

    internal int FirstDisplayLine => _firstDisplayLine;

    internal int FirstVisibleLine => _firstVisibleLine;

    internal int FirstVisibleBorderTact => _firstVisibleBorderTact;

    internal byte UlaFetchDelay => _ulaFetchDelay;
}
