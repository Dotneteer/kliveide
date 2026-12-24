// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-tape.c,
// with its constants from sp48.c, commit f0f84414ca (ZX Spectrum 48K plan, N2, T1). The C core's
// upload API (a flat data buffer the host fills block by block, with its capacity checks and
// diagnostics) is not ported: the readers hand the device their blocks as objects
// (Media/TapeFile.cs), and a block of pulses keeps its list instead of 8-byte entries. The tacts are
// 64-bit (N5). Not ported: the RZX's block of the fast-load trap and the Interface 1's paged ROM,
// which come with those devices.

using Klive.Emulation.Media;

namespace Klive.Emulation.Spectrum;

public abstract partial class ZxSpectrumCore
{
    private const int TapeSaveMaxBlocks = 64;
    private const int TapeSaveDataCapacity = 0x100000;
    private const int TapeHeaderPilotCount = 8063;
    private const int TapeDataPilotCount = 3223;
    private const int TapeMinSavePilotPulseCount = 3000;
    private const int TapeSavePulseTolerance = 24;
    /*
     * A SAVE has ended once the MIC bit stays still this many frames. The ROM's SA-CONTROL waits 50
     * frames (50 HALTs) between the header and the data, so the limit is in frames: the C core's
     * 3,500,000 T-states passed that wait on the 128K (50 x 70,908) and at 2x or faster, and the
     * data started a new SAVE without its header (ZX Spectrum 128K plan, T2).
     */
    private const int TapeTooLongSavePauseFrames = 75;
    private const int TapePilotPulseLength = 2168;
    private const int TapeSync1PulseLength = 667;
    private const int TapeSync2PulseLength = 735;
    private const int TapeBit0PulseLength = 855;
    private const int TapeBit1PulseLength = 1710;
    private const int TapeTermSyncPulseLength = 947;

    /* The 48K ROM's tape routines, which every Sinclair machine has in its 48 BASIC */
    private protected const ushort TapeLoadBytesRoutine = 0x056c;
    private protected const ushort TapeLoadBytesInvalidHeaderRoutine = 0x05b6;
    private protected const ushort TapeLoadBytesResumeRoutine = 0x05e2;
    private protected const ushort TapeSaveBytesRoutine = 0x04c2;

    /*
     * Where the running ROM has them. A machine whose ROM moved them (the TS2068's) sets these and
     * calls UpdateRunningTapeMode itself; UpdateTapeMode's quick check keeps the constants.
     */
    private protected ushort _tapeLoadRoutine = TapeLoadBytesRoutine;
    private protected ushort _tapeInvalidHeaderRoutine = TapeLoadBytesInvalidHeaderRoutine;
    private protected ushort _tapeResumeRoutine = TapeLoadBytesResumeRoutine;
    private protected ushort _tapeSaveRoutine = TapeSaveBytesRoutine;

    private protected const uint DiagnosticTapeSaveDataOverflow = 0x40;
    private protected const uint DiagnosticTapeSaveBlockOverflow = 0x80;
    private protected const uint DiagnosticTapeSaveMalformedPulse = 0x100;

    private protected const byte TapePhaseNone = 0;
    private protected const byte TapePhasePilot = 1;
    private protected const byte TapePhaseSync = 2;
    private protected const byte TapePhaseData = 3;
    private protected const byte TapePhaseTermSync = 4;
    private protected const byte TapePhasePause = 5;
    private protected const byte TapePhaseCompleted = 6;
    private protected const byte TapePhasePulses = 7;

    private protected const byte TapeSavePhaseNone = 0;
    private protected const byte TapeSavePhasePilot = 1;
    private protected const byte TapeSavePhaseSync1 = 2;
    private protected const byte TapeSavePhaseSync2 = 3;
    private protected const byte TapeSavePhaseData = 4;
    private protected const byte TapeSavePhaseError = 5;

    private protected const byte TapeMicPulseNone = 0;
    private protected const byte TapeMicPulseTooShort = 1;
    private protected const byte TapeMicPulseTooLong = 2;
    private protected const byte TapeMicPulsePilot = 3;
    private protected const byte TapeMicPulseSync1 = 4;
    private protected const byte TapeMicPulseSync2 = 5;
    private protected const byte TapeMicPulseBit0 = 6;
    private protected const byte TapeMicPulseBit1 = 7;
    private protected const byte TapeMicPulseTermSync = 8;

    /* The tape in the deck and where it plays */
    private IReadOnlyList<TapeDataBlock> _tapeBlocks = [];
    private bool _tapeLoaded;
    private bool _tapeEof = true;
    private int _tapeCurrentBlockIndex;
    private byte _tapePlayPhase;
    private long _tapeStartTact;
    private long _tapePilotEndPos;
    private long _tapeSync1EndPos;
    private long _tapeSync2EndPos;
    private long _tapeBitStartPos;
    private long _tapeBitPulseLength;
    private int _tapeDataIndex;
    private byte _tapeBitMask = 0x80;
    private long _tapeTermEndPos;
    private long _tapePauseEndPos;
    private bool _tapeFastLoad = true;

    /*
     * The level every pulse after the pilot is XORed with: 1 when the pilot has an even number of
     * pulses. A tape is a train of edges: each pulse flips the level. The player sets absolute
     * levels instead (pilot pulse k high when k is even, then SYNC1 low, SYNC2 high, each bit low
     * then high), which is only right after an odd pilot, where the last pilot pulse is high. After
     * an even one the last pilot pulse is already low, SYNC1 makes no edge, and the ROM reports a
     * loading error. The ROM's own pilots (8063 and 3223 pulses) are odd.
     */
    private byte _tapePulsePolarity;

    /*
     * A block of explicit pulses (TZX 12h, 13h, 15h). Every pulse ends with an edge; the first keeps
     * the level before the block (high after a pause), as a standard block's pilot does, and a block
     * that follows one with no pause starts at the level its last edge left. So a TZX 12h pilot, 13h
     * syncs and 14h data line up with the data phase's levels exactly like a standard block.
     */
    private int _tapePulseEntry;
    private long _tapePulseLeft;
    private long _tapePulseEndPos;
    private byte _tapePulseLevel;

    /* SAVE: the MIC's pulses decoded into blocks */
    private byte _tapeSaveMicBit = 1;
    private byte _tapeSavePhase;
    private byte _tapeSavePreviousDataPulse;
    private byte _tapeSaveLastPulse;
    private int _tapeSaveBitOffset;
    private byte _tapeSaveDataByte;
    private long _tapeSaveLastMicBitTact;
    private int _tapeSavePilotPulseCount;
    private int _tapeSavedRevision;
    private int _tapeSavedBlockCount;
    private int _tapeSavedDataLength;
    private int _tapeSaveCurrentBlockOffset;
    private int _tapeSaveCurrentBlockLength;
    private readonly int[] _tapeSavedBlockOffsets = new int[TapeSaveMaxBlocks];
    private readonly int[] _tapeSavedBlockLengths = new int[TapeSaveMaxBlocks];
    private byte[]? _tapeSaveData;

    /* The counters */
    private int _tapeModeChangeCount;
    private long _tapeLastModeChangeTact;
    private ushort _tapeLastModeChangePc;
    private int _tapeLoadStartCount;
    private int _tapeSaveStartCount;

    /* The CPU's memory access with no timing, for the fast-load trap (sp48CpuReadMemory, sp48CpuWriteMemory) */
    private protected abstract byte TapeReadMemory(ushort address);

    private protected abstract void TapeWriteMemory(ushort address, byte value);

    /// <summary>
    /// Fast loading: the ROM's LD-BYTES is trapped, and a block's bytes go into memory at once.
    /// Off, the tape plays in real time. A setting of the machine: it survives resets.
    /// </summary>
    public bool FastLoad
    {
        get => _tapeFastLoad;
        set => _tapeFastLoad = value;
    }

    /// <inheritdoc/>
    public TapeSystem TapeSystem => TapeSystem.Spectrum;

    /// <summary>The blocks of the tape in the deck; empty when there is none.</summary>
    public IReadOnlyList<TapeDataBlock> TapeBlocks => _tapeBlocks;

    /// <summary>The block the tape plays or plays next; the block count at the end of the tape.</summary>
    public int TapeBlockIndex => _tapeEof ? _tapeBlocks.Count : _tapeCurrentBlockIndex;

    /// <summary>Whether the tape has played to its end, or there is none.</summary>
    public bool TapeAtEnd => _tapeEof;

    /// <summary>
    /// The blocks the last SAVE wrote. It changes each time a block is complete: see
    /// <see cref="TapeSavedRevision"/>.
    /// </summary>
    public IReadOnlyList<byte[]> TapeSavedBlocks
    {
        get
        {
            var blocks = new byte[_tapeSavedBlockCount][];
            for (var i = 0; i < blocks.Length; i++)
            {
                blocks[i] = _tapeSaveData.AsSpan(_tapeSavedBlockOffsets[i], _tapeSavedBlockLengths[i]).ToArray();
            }
            return blocks;
        }
    }

    /// <summary>Counts the blocks a SAVE completed since it started; 0 before the first.</summary>
    public int TapeSavedRevision => _tapeSavedRevision;

    /// <summary>Puts a tape in the deck, at its start (sp48TapeBeginUpload ... sp48TapeFinishUpload).</summary>
    public void InsertTape(IReadOnlyList<TapeDataBlock> blocks)
    {
        ArgumentNullException.ThrowIfNull(blocks);
        TapeClear();
        _tapeBlocks = blocks;
        _tapeLoaded = blocks.Count != 0;
        ResetTapePlayback();
    }

    /// <summary>Takes the tape out of the deck (sp48TapeClear).</summary>
    public void EjectTape() => TapeClear();

    /// <summary>Starts the tape again from its first block (sp48TapeRewind).</summary>
    public void RewindTape() => ResetTapePlayback();

    internal byte TapeMode => _tapeMode;

    internal byte TapePlayPhase => _tapePlayPhase;

    internal byte TapeSavePhase => _tapeSavePhase;

    internal int TapeLoadStartCount => _tapeLoadStartCount;

    internal int TapeSaveStartCount => _tapeSaveStartCount;

    internal int TapeModeChangeCount => _tapeModeChangeCount;

    internal long TapeLastModeChangeTact => _tapeLastModeChangeTact;

    internal ushort TapeLastModeChangePc => _tapeLastModeChangePc;

    internal byte TapeCurrentEarBit => _tapeEarBit;

    /* Sets the tape's mode from outside (sp48TapeSetMode) */
    internal void TapeSetMode(byte mode)
    {
        if (mode > TapeModeSave)
        {
            mode = TapeModePassive;
        }
        SetTapeModeInternal(mode);
        if (_tapeMode == TapeModeLoad && _tapePlayPhase == TapePhaseNone)
        {
            NextTapeBlock();
        }
    }

    private void TapeClearSavedBlocks()
    {
        _tapeSavedBlockCount = 0;
        _tapeSavedDataLength = 0;
        _tapeSaveCurrentBlockOffset = 0;
        _tapeSaveCurrentBlockLength = 0;
        Array.Clear(_tapeSavedBlockOffsets);
        Array.Clear(_tapeSavedBlockLengths);
    }

    private void ResetTapeSaveCapture()
    {
        _tapeSaveMicBit = 1;
        _tapeSavePhase = TapeSavePhaseNone;
        _tapeSavePreviousDataPulse = TapeMicPulseNone;
        _tapeSaveLastPulse = TapeMicPulseNone;
        _tapeSaveBitOffset = 0;
        _tapeSaveDataByte = 0;
        _tapeSaveLastMicBitTact = _tacts;
        _tapeSavePilotPulseCount = 0;
        _tapeSavedRevision = 0;
        TapeClearSavedBlocks();
    }

    private void BeginTapeSaveCapture()
    {
        ResetTapeSaveCapture();
        _tapeSaveLastMicBitTact = _tacts;
    }

    private protected void ResetTapePlayback()
    {
        _tapeCurrentBlockIndex = 0;
        _tapeEof = !_tapeLoaded || _tapeBlocks.Count == 0;
        _tapeMode = TapeModePassive;
        _tapePlayPhase = TapePhaseNone;
        _tapeStartTact = _tacts;
        _tapePilotEndPos = 0;
        _tapeSync1EndPos = 0;
        _tapeSync2EndPos = 0;
        _tapeBitStartPos = 0;
        _tapeBitPulseLength = 0;
        _tapeDataIndex = 0;
        _tapeBitMask = 0x80;
        _tapeTermEndPos = 0;
        _tapePauseEndPos = 0;
        _tapePulsePolarity = 0;
        _tapeEarBit = 1;
        _tapeSavePhase = TapeSavePhaseNone;
        _tapeSaveLastPulse = TapeMicPulseNone;
    }

    private protected void TapeClear()
    {
        _tapeBlocks = [];
        _tapeCurrentBlockIndex = 0;
        _tapeLoaded = false;
        _tapeEof = true;
        _tapeMode = TapeModePassive;
        _tapePlayPhase = TapePhaseNone;
        _tapeEarBit = 1;
        ResetTapeSaveCapture();
    }

    internal static byte TapeClassifySavePulse(long length)
    {
        static bool Near(long length, int pulse) =>
            length >= pulse - TapeSavePulseTolerance && length <= pulse + TapeSavePulseTolerance;

        if (Near(length, TapeBit0PulseLength))
        {
            return TapeMicPulseBit0;
        }
        if (Near(length, TapeBit1PulseLength))
        {
            return TapeMicPulseBit1;
        }
        if (Near(length, TapePilotPulseLength))
        {
            return TapeMicPulsePilot;
        }
        if (Near(length, TapeSync1PulseLength))
        {
            return TapeMicPulseSync1;
        }
        if (Near(length, TapeSync2PulseLength))
        {
            return TapeMicPulseSync2;
        }
        if (Near(length, TapeTermSyncPulseLength))
        {
            return TapeMicPulseTermSync;
        }
        if (length < TapeSync1PulseLength - TapeSavePulseTolerance)
        {
            return TapeMicPulseTooShort;
        }
        if (length > TapePilotPulseLength + (2 * TapeSavePulseTolerance))
        {
            return TapeMicPulseTooLong;
        }
        return TapeMicPulseNone;
    }

    private void BeginTapeSaveDataBlock(byte firstPulse)
    {
        _tapeSavePreviousDataPulse = firstPulse;
        _tapeSaveBitOffset = 0;
        _tapeSaveDataByte = 0;
        _tapeSaveCurrentBlockOffset = _tapeSavedDataLength;
        _tapeSaveCurrentBlockLength = 0;
    }

    private void FinishTapeSaveDataBlock()
    {
        if (_tapeSavedBlockCount >= TapeSaveMaxBlocks)
        {
            _diagnosticFlags |= DiagnosticTapeSaveBlockOverflow;
            _tapeSavePhase = TapeSavePhaseError;
            return;
        }

        _tapeSavedBlockOffsets[_tapeSavedBlockCount] = _tapeSaveCurrentBlockOffset;
        _tapeSavedBlockLengths[_tapeSavedBlockCount] = _tapeSaveCurrentBlockLength;
        _tapeSavedBlockCount++;
        _tapeSavedRevision++;
    }

    private void AppendTapeSaveBit(byte pulse)
    {
        _tapeSaveBitOffset++;
        _tapeSaveDataByte = (byte)((_tapeSaveDataByte * 2) + (pulse == TapeMicPulseBit0 ? 0 : 1));

        if (_tapeSaveBitOffset != 8)
        {
            return;
        }

        if (_tapeSavedDataLength >= TapeSaveDataCapacity)
        {
            _diagnosticFlags |= DiagnosticTapeSaveDataOverflow;
            _tapeSavePhase = TapeSavePhaseError;
            return;
        }

        // The SAVE buffer is allocated with the first byte saved, not for every machine.
        _tapeSaveData ??= new byte[TapeSaveDataCapacity];
        _tapeSaveData[_tapeSavedDataLength++] = _tapeSaveDataByte;
        _tapeSaveCurrentBlockLength++;
        _tapeSaveDataByte = 0;
        _tapeSaveBitOffset = 0;
    }

    private protected void TapeProcessMicBit(byte micBit)
    {
        var nextMicBit = micBit != 0 ? (byte)1 : (byte)0;
        if (_tapeMode != TapeModeSave || _tapeSaveMicBit == nextMicBit)
        {
            return;
        }

        var length = _tacts - _tapeSaveLastMicBitTact;
        var pulse = TapeClassifySavePulse(length);
        _tapeSaveMicBit = nextMicBit;
        _tapeSaveLastMicBitTact = _tacts;
        _tapeSaveLastPulse = pulse;

        var diagnosticFlagsBefore = _diagnosticFlags;
        var nextPhase = TapeSavePhaseError;
        switch (_tapeSavePhase)
        {
            case TapeSavePhaseNone:
                if (pulse is TapeMicPulseTooShort or TapeMicPulseTooLong)
                {
                    nextPhase = TapeSavePhaseNone;
                }
                else if (pulse == TapeMicPulsePilot)
                {
                    _tapeSavePilotPulseCount = 1;
                    nextPhase = TapeSavePhasePilot;
                }
                break;

            case TapeSavePhasePilot:
                if (pulse == TapeMicPulsePilot)
                {
                    _tapeSavePilotPulseCount++;
                    nextPhase = TapeSavePhasePilot;
                }
                else if (pulse == TapeMicPulseSync1 && _tapeSavePilotPulseCount >= TapeMinSavePilotPulseCount)
                {
                    nextPhase = TapeSavePhaseSync1;
                }
                break;

            case TapeSavePhaseSync1:
                if (pulse == TapeMicPulseSync2)
                {
                    nextPhase = TapeSavePhaseSync2;
                }
                break;

            case TapeSavePhaseSync2:
                if (pulse is TapeMicPulseBit0 or TapeMicPulseBit1)
                {
                    BeginTapeSaveDataBlock(pulse);
                    nextPhase = TapeSavePhaseData;
                }
                break;

            case TapeSavePhaseData:
                if (pulse is TapeMicPulseBit0 or TapeMicPulseBit1)
                {
                    if (_tapeSavePreviousDataPulse == TapeMicPulseNone)
                    {
                        _tapeSavePreviousDataPulse = pulse;
                        nextPhase = TapeSavePhaseData;
                    }
                    else if (_tapeSavePreviousDataPulse == pulse)
                    {
                        _tapeSavePreviousDataPulse = TapeMicPulseNone;
                        AppendTapeSaveBit(pulse);
                        nextPhase = _tapeSavePhase == TapeSavePhaseError ? TapeSavePhaseError : TapeSavePhaseData;
                    }
                }
                else if (pulse == TapeMicPulseTermSync)
                {
                    FinishTapeSaveDataBlock();
                    nextPhase = _tapeSavePhase == TapeSavePhaseError ? TapeSavePhaseError : TapeSavePhaseNone;
                }
                break;
        }

        if (nextPhase == TapeSavePhaseError && diagnosticFlagsBefore == _diagnosticFlags)
        {
            _diagnosticFlags |= DiagnosticTapeSaveMalformedPulse;
        }
        _tapeSavePhase = nextPhase;
    }

    private static int TapeBlockPilotPulseCount(TapeDataBlock block)
    {
        if (block.PilotPulseCount != 0)
        {
            return block.PilotPulseCount;
        }
        if (TapeBlockLength(block) > 0 && TapeBlockFirstByte(block) < 0x80)
        {
            return TapeHeaderPilotCount;
        }
        return TapeDataPilotCount;
    }

    /*
     * A block's length as the C core saw it: its bytes, or for a block of pulses its 8-byte
     * entries. Only whether it is zero, or at least one entry, matters.
     */
    private static int TapeBlockLength(TapeDataBlock block) => block.Pulses is { } pulses ? pulses.Count * 8 : block.Data.Length;

    /* The first byte the C core held for a block: a pulse entry starts with its length's low byte */
    private static int TapeBlockFirstByte(TapeDataBlock block) => block.Pulses is { } pulses ? pulses[0].Length & 0xff : block.Data[0];

    private long TapeBlockPauseTacts(TapeDataBlock block) => TapePauseTacts(block.PauseAfter);

    /*
     * tapeBlockPauseTacts: the clock / 1000, times the pause in milliseconds. The machine's clock
     * variable has its own type in each C core: the 48K's is an integer, so the division truncates
     * (3,527 T a millisecond on the NTSC model, not 3,527.5).
     */
    private protected virtual long TapePauseTacts(int pauseAfter) => (long)(_baseClockFrequency / 1000) * pauseAfter;

    private bool CurrentTapeBlockAvailable() => _tapeLoaded && !_tapeEof && _tapeCurrentBlockIndex < _tapeBlocks.Count;

    private TapeDataBlock CurrentTapeBlock() => _tapeBlocks[_tapeCurrentBlockIndex];

    private void SetTapeModeInternal(byte mode)
    {
        if (mode > TapeModeSave)
        {
            mode = TapeModePassive;
        }

        if (_tapeMode == mode)
        {
            return;
        }

        _tapeMode = mode;
        _tapeModeChangeCount++;
        _tapeLastModeChangeTact = _tacts;
        _tapeLastModeChangePc = Cpu.PC;
    }

    private void NextTapeBlock()
    {
        if (!_tapeLoaded || _tapeCurrentBlockIndex >= _tapeBlocks.Count)
        {
            _tapeEof = true;
            _tapePlayPhase = TapePhaseCompleted;
            _tapeEarBit = 1;
            return;
        }

        var block = CurrentTapeBlock();
        _tapeStartTact = _tacts;
        _tapePlayPhase = TapePhasePilot;
        _tapeDataIndex = 0;
        _tapeBitMask = 0x80;
        _tapeBitStartPos = 0;
        _tapeBitPulseLength = 0;
        _tapeTermEndPos = 0;
        _tapePauseEndPos = 0;

        var pilotPulses = TapeBlockPilotPulseCount(block);
        _tapePilotEndPos = (long)block.PilotPulseLength * pilotPulses;
        _tapePulsePolarity = block.PilotPulseLength != 0 && (pilotPulses & 1) == 0 ? (byte)1 : (byte)0;
        _tapeSync1EndPos = _tapePilotEndPos + block.Sync1PulseLength;
        _tapeSync2EndPos = _tapeSync1EndPos + block.Sync2PulseLength;

        var length = TapeBlockLength(block);
        if (block.Pulses is { } pulses && length >= 8)
        {
            _tapePlayPhase = TapePhasePulses;
            _tapePulsePolarity = 0;
            _tapePulseEntry = 0;
            _tapePulseLeft = pulses[0].Count;
            _tapePulseEndPos = 0;
            _tapePulseLevel = _tapeEarBit != 0 ? (byte)1 : (byte)0;
        }
        else if (length == 0 || block.Pulses is not null)
        {
            _tapePlayPhase = TapePhasePause;
            _tapePauseEndPos = TapeBlockPauseTacts(block);
        }
        else if (block.PilotPulseLength == 0 && block.Sync1PulseLength == 0 && block.Sync2PulseLength == 0)
        {
            _tapePlayPhase = TapePhaseData;
            _tapeBitPulseLength = (block.Data[0] & _tapeBitMask) != 0 ? block.OneBitPulseLength : block.ZeroBitPulseLength;
        }
    }

    private void CompleteFastLoadBlock()
    {
        _tapeCurrentBlockIndex++;
        if (_tapeCurrentBlockIndex >= _tapeBlocks.Count)
        {
            _tapeEof = true;
            _tapePlayPhase = TapePhaseCompleted;
            SetTapeEarBit(1);
            return;
        }

        _tapePlayPhase = TapePhaseNone;
        _tapeDataIndex = 0;
        _tapeBitMask = 0x80;
        _tapeEarBit = 1;
    }

    /* The fast-load trap: LD-BYTES's work done at once, from the registers the ROM set up */
    private void FastLoadCurrentTapeBlock()
    {
        if (!CurrentTapeBlockAvailable())
        {
            return;
        }

        var cpu = Cpu;
        var block = CurrentTapeBlock();
        // A block of pulses holds no bytes for LD-BYTES: it fails like an empty block.
        var data = block.Pulses is not null ? [] : block.Data;
        var dataIndex = 0;

        cpu.AF = cpu.AFAlt;
        var isVerify = (cpu.AF & 0xff01) == 0xff00;

        if (dataIndex >= data.Length || data[dataIndex] != cpu.A)
        {
            cpu.A ^= cpu.L;
            cpu.F &= 0xbe;
            cpu.PC = _tapeInvalidHeaderRoutine;
            CompleteFastLoadBlock();
            return;
        }

        cpu.H = cpu.A;
        dataIndex++;

        while (cpu.DE > 0)
        {
            if (dataIndex >= data.Length)
            {
                cpu.F &= 0xfe;
                cpu.PC = _tapeResumeRoutine;
                CompleteFastLoadBlock();
                return;
            }

            cpu.L = data[dataIndex];
            if (isVerify && TapeReadMemory(cpu.IX) != cpu.L)
            {
                cpu.F &= 0xbe;
                cpu.PC = _tapeInvalidHeaderRoutine;
                return;
            }

            TapeWriteMemory(cpu.IX, cpu.L);

            cpu.H ^= cpu.L;
            dataIndex++;
            cpu.IX++;
            cpu.DE--;
        }

        if (dataIndex > data.Length - 1)
        {
            cpu.F &= 0xfe;
        }
        else if (data[dataIndex] != cpu.H)
        {
            cpu.F &= 0xfe;
        }
        else
        {
            cpu.F |= 0x01;
        }

        cpu.PC = _tapeResumeRoutine;
        CompleteFastLoadBlock();
    }

    /*
     * Before and after each CPU cycle: the ROM's LD-BYTES and SA-BYTES switch the tape's mode. The
     * machine passes its CPU's PC: a read through the abstract Cpu would cost a virtual call. The
     * usual case, no tape running and the PC on neither routine, is a check small enough to inline.
     */
    private protected void UpdateTapeMode(ushort pc)
    {
        if (_tapeMode != TapeModePassive || pc == TapeLoadBytesRoutine || pc == TapeSaveBytesRoutine)
        {
            UpdateRunningTapeMode(pc);
        }
    }

    private protected void UpdateRunningTapeMode(ushort pc)
    {
        if (_tapeMode == TapeModePassive)
        {
            if (pc == _tapeLoadRoutine)
            {
                SetTapeModeInternal(TapeModeLoad);
                _tapeLoadStartCount++;
                NextTapeBlock();
                // RZX: SP48_TAPE_FAST_LOAD_BLOCKED() keeps the trap off while a recording runs.
                if (_tapeFastLoad)
                {
                    FastLoadCurrentTapeBlock();
                    SetTapeModeInternal(TapeModePassive);
                }
            }
            else if (pc == _tapeSaveRoutine)
            {
                BeginTapeSave();
            }
            return;
        }

        if (_tapeMode == TapeModeLoad)
        {
            TapeGetEarBit();
            if (_tapeEof || pc == 0x0008)
            {
                SetTapeModeInternal(TapeModePassive);
            }
            return;
        }

        if (_tapeMode == TapeModeSave && (pc == 0x0008 || _tacts - _tapeSaveLastMicBitTact > TapeTooLongSavePause()))
        {
            SetTapeModeInternal(TapeModePassive);
        }
    }

    /* The ROM starts to save a block */
    private protected void BeginTapeSave()
    {
        SetTapeModeInternal(TapeModeSave);
        _tapeSaveStartCount++;
        BeginTapeSaveCapture();
    }

    /*
     * The ROM sent a block's last bit: the block ends here, whatever the length of the pulse that
     * follows. The time starts again, so that pulse is too short to mean anything.
     */
    private protected void EndTapeSaveBlock()
    {
        if (_tapeMode == TapeModeSave && _tapeSavePhase == TapeSavePhaseData
            && _tapeSavePreviousDataPulse == TapeMicPulseNone && _tapeSaveBitOffset == 0)
        {
            FinishTapeSaveDataBlock();
            if (_tapeSavePhase != TapeSavePhaseError)
            {
                _tapeSavePhase = TapeSavePhaseNone;
            }
            _tapeSaveLastMicBitTact = _tacts;
        }
    }

    private long TapeTooLongSavePause() => (long)TapeTooLongSavePauseFrames * _tactsInFrame * _clockMultiplier;

    private void SetTapeEarBit(byte value)
    {
        value = value != 0 ? (byte)1 : (byte)0;
        if (_tapeEarBit == value)
        {
            return;
        }
        RecordAudioTransition(_tacts, value, _micBit);
        _tapeEarBit = value;
        _beeperLevel = (byte)((_micBit != 0 ? 1 : 0) | (_tapeEarBit != 0 ? 2 : 0));
    }

    /* The tape's EAR level now, with the playback moved on to this tact (sp48TapeGetEarBitInternal) */
    private protected byte TapeGetEarBit()
    {
        if (!CurrentTapeBlockAvailable())
        {
            SetTapeEarBit(1);
            return 1;
        }

        var block = CurrentTapeBlock();
        var pos = _tacts - _tapeStartTact;

        if (_tapePlayPhase == TapePhasePulses)
        {
            var pulses = block.Pulses!;
            var entries = pulses.Count;
            while (true)
            {
                // Skip the entries with no pulses; then the pulse ends at _tapePulseEndPos + its length.
                while (_tapePulseEntry < entries && _tapePulseLeft == 0)
                {
                    _tapePulseEntry++;
                    if (_tapePulseEntry < entries)
                    {
                        _tapePulseLeft = pulses[_tapePulseEntry].Count;
                    }
                }
                if (_tapePulseEntry >= entries)
                {
                    if (block.PauseAfter == 0 && _tapeCurrentBlockIndex + 1 < _tapeBlocks.Count)
                    {
                        // No pause: the next block starts exactly where the last pulse ended, with no
                        // level forced.
                        var endTact = _tapeStartTact + _tapePulseEndPos;
                        SetTapeEarBit(_tapePulseLevel);
                        _tapeCurrentBlockIndex++;
                        NextTapeBlock();
                        _tapeStartTact = endTact;
                        return TapeGetEarBit();
                    }
                    _tapePlayPhase = TapePhasePause;
                    _tapePauseEndPos = _tapePulseEndPos + TapeBlockPauseTacts(block);
                    break;
                }
                long length = pulses[_tapePulseEntry].Length;
                if (pos < _tapePulseEndPos + length)
                {
                    SetTapeEarBit(_tapePulseLevel);
                    return _tapePulseLevel;
                }
                // The pulse ends with an edge.
                _tapePulseEndPos += length;
                _tapePulseLeft--;
                _tapePulseLevel ^= 1;
            }
        }

        if (_tapePlayPhase is TapePhasePilot or TapePhaseSync)
        {
            if (pos <= _tapePilotEndPos)
            {
                // A pilot of zero-length pulses (syncs with no pilot) is high, the level before it:
                // the C core divides by zero here.
                var bit = block.PilotPulseLength == 0 || pos / block.PilotPulseLength % 2 == 0 ? (byte)1 : (byte)0;
                SetTapeEarBit(bit);
                return bit;
            }

            if (pos <= _tapeSync1EndPos)
            {
                _tapePlayPhase = TapePhaseSync;
                SetTapeEarBit(_tapePulsePolarity);
                return _tapePulsePolarity;
            }

            if (pos <= _tapeSync2EndPos)
            {
                _tapePlayPhase = TapePhaseSync;
                SetTapeEarBit((byte)(1 ^ _tapePulsePolarity));
                return (byte)(1 ^ _tapePulsePolarity);
            }

            _tapePlayPhase = TapePhaseData;
            _tapeBitStartPos = _tapeSync2EndPos;
            _tapeBitPulseLength = block.Data.Length > _tapeDataIndex && (block.Data[_tapeDataIndex] & _tapeBitMask) != 0
                ? block.OneBitPulseLength
                : block.ZeroBitPulseLength;
        }

        if (_tapePlayPhase == TapePhaseData)
        {
            var length = block.Data.Length;
            if (length > 0)
            {
                var bitPos = pos - _tapeBitStartPos;

                if (bitPos < _tapeBitPulseLength)
                {
                    SetTapeEarBit(_tapePulsePolarity);
                    return _tapePulsePolarity;
                }
                if (bitPos < _tapeBitPulseLength * 2)
                {
                    SetTapeEarBit((byte)(1 ^ _tapePulsePolarity));
                    return (byte)(1 ^ _tapePulsePolarity);
                }

                _tapeBitMask >>= 1;
                if (_tapeDataIndex == length - 1 && block.LastByteUsedBits is > 0 and < 8)
                {
                    _tapeBitMask &= (byte)(0xff << (8 - block.LastByteUsedBits));
                }
                if (_tapeBitMask == 0)
                {
                    _tapeBitMask = 0x80;
                    _tapeDataIndex++;
                }

                if (_tapeDataIndex < length)
                {
                    _tapeBitStartPos += 2 * _tapeBitPulseLength;
                    _tapeBitPulseLength = (block.Data[_tapeDataIndex] & _tapeBitMask) != 0
                        ? block.OneBitPulseLength
                        : block.ZeroBitPulseLength;
                    SetTapeEarBit(_tapePulsePolarity);
                    return _tapePulsePolarity;
                }

                _tapePlayPhase = TapePhaseTermSync;
                _tapeTermEndPos = _tapeBitStartPos + (2 * _tapeBitPulseLength) + block.EndSyncPulseLength;
                SetTapeEarBit(_tapePulsePolarity);
                return _tapePulsePolarity;
            }

            _tapePlayPhase = TapePhasePause;
            _tapePauseEndPos = TapeBlockPauseTacts(block);
            _tapeStartTact = _tacts;
            pos = 0;
        }

        if (_tapePlayPhase == TapePhaseTermSync)
        {
            if (pos < _tapeTermEndPos)
            {
                SetTapeEarBit(_tapePulsePolarity);
                return _tapePulsePolarity;
            }

            _tapePlayPhase = TapePhasePause;
            _tapePauseEndPos = _tapeTermEndPos + TapeBlockPauseTacts(block);
            SetTapeEarBit(1);
            return 1;
        }

        if (pos > _tapePauseEndPos)
        {
            _tapeCurrentBlockIndex++;
            if (_tapeCurrentBlockIndex >= _tapeBlocks.Count)
            {
                _tapeEof = true;
                _tapePlayPhase = TapePhaseCompleted;
                SetTapeEarBit(1);
                return 1;
            }
            NextTapeBlock();
        }

        SetTapeEarBit(1);
        return 1;
    }
}
