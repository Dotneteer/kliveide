// Ported from the current Klive IDE's src/emu/machines/zx8081/wasm/zx8081/zx8081-tape.c, commit
// 9189b86a72 (ZX80 and ZX81 plan, T1-T3): a .O or .P file played as pulses into port $FE's bit 7 in real
// time, the ROM's automatic motor control, the fast-load traps, and SAVE. The pulse train is CLK's
// Storage/Tape/Formats/ZX80O81P.cpp (MIT; Copyright (c) 2015 Thomas Harte; the full notice is in
// Zx8081Machine.cs): a second of silence, then each byte from bit 7 on, every bit a 1300 us gap and 4
// waves for a 0 or 9 for a 1, each wave 150 us high and 150 us low; silence after the last byte.
//
// Fast load gives the same bytes to the ROM's LOAD routine where it calls IN-BYTE. The ZX81 ROM's:
// - $0347 NEXT-PROG waits for the tape's signal to time out: simulated as the timeout (A = 0 and on at
//   $0360, CP D), which goes on to the name;
// - $0366 IN-NAME reads a byte of the name into C, resuming at $0369;
// - $037C IN-PROG reads a byte of the program into C, resuming at $037F (LD (HL),C).
// The ZX80 ROM's: at $0220 the byte goes to (HL), and execution resumes at $0248. When the bytes run out
// the traps stop, and the ROM sees a silent tape.

using System.Runtime.CompilerServices;
using Klive.Emulation.Media;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.Zx8081;

public sealed partial class Zx8081Machine
{
    private const int TapeLeaderTacts = 3250000; // 1 s
    private const int TapeGapTacts = 4225; // 1300 us
    private const int TapeHalfWaveTacts = 488; // 150 us (487.5 T)

    private const int SaveNameCapacity = 0x100;
    private const int SaveDataCapacity = 0x10000;

    private IReadOnlyList<TapeDataBlock> _tapeBlocks = [];
    private byte[] _tapeData = [];
    private bool _tapeEar;
    private bool _tapeMotor;
    private bool _tapeFastLoad = true;

    /* The pulse synthesizer: the next byte to play, its bit from 7 on (0-7), the gap (0) or a wave, and the wave's half */
    private int _tapePulsePos;
    private byte _tapeByte;
    private int _tapeBit;
    private int _tapeWave;
    private bool _tapeLowHalf;
    private bool _tapeStarted;
    private int _tapeRemaining;

    /* The fast-load stream */
    private int _tapeFastPos;
    private int _tapeTraps;

    /* Auto-RUN: the host arms it with a load; the machine tells when the ROM finished it */
    private bool _autoRunArmed;
    private bool _autoRunHit;

    /* The SAVE in progress */
    private readonly byte[] _saveName = new byte[SaveNameCapacity];
    private readonly byte[] _saveData = new byte[SaveDataCapacity];
    private int _saveNameLength;
    private int _saveDataLength;
    private SavePhase _savePhase;
    /* HL of the last byte recorded: an OUT-BYTE entered again at the same byte is not a new one */
    private int _saveLastHl;
    private IReadOnlyList<byte[]> _savedBlocks = [];
    private int _savedRevision;

    private enum SavePhase
    {
        None,
        Name,
        Program,
    }

    /// <summary>The tapes the machine's ROM reads: a ZX80 with the 8K ROM takes the ZX81's.</summary>
    public TapeSystem TapeSystem => _romIsZx81 ? TapeSystem.Zx81 : TapeSystem.Zx80;

    /// <summary>The program in the deck, one block of the bytes on its tape (<see cref="ZxProgramFile.ToTape"/>).</summary>
    public IReadOnlyList<TapeDataBlock> TapeBlocks => _tapeBlocks;

    /// <summary>0 while the program has bytes to read, else 1; 0 when there is no tape.</summary>
    public int TapeBlockIndex => _tapeBlocks.Count > 0 && TapeAtEnd ? _tapeBlocks.Count : 0;

    /// <summary>Whether the ROM read the program's last byte, or there is none.</summary>
    public bool TapeAtEnd =>
        _tapeFastPos >= _tapeData.Length || (_tapePulsePos >= _tapeData.Length && _tapeBit == 0 && _tapeWave == 0);

    /// <summary>Fast loading and saving: the ROM's routines get and give their bytes at once. It survives resets.</summary>
    public bool FastLoad
    {
        get => _tapeFastLoad;
        set => _tapeFastLoad = value;
    }

    /// <summary>The last SAVE: its name as the ROM sent it, then the program's bytes, those of a <c>.p</c> file.</summary>
    public IReadOnlyList<byte[]> TapeSavedBlocks => _savedBlocks;

    /// <summary>Counts the SAVEs that ended since the machine was made.</summary>
    public int TapeSavedRevision => _savedRevision;

    /// <summary>Puts a program in the deck, at its start.</summary>
    public void InsertTape(IReadOnlyList<TapeDataBlock> blocks)
    {
        ArgumentNullException.ThrowIfNull(blocks);
        _tapeBlocks = blocks;
        _tapeData = blocks.Count > 0 ? blocks[0].Data : [];
        TapeResetPlayback();
    }

    /// <summary>Takes the program out.</summary>
    public void EjectTape() => InsertTape([]);

    /// <summary>Winds the tape back to the program's start.</summary>
    public void RewindTape() => TapeResetPlayback();

    /// <summary>
    /// Asks the machine to tell when the ROM has finished the next load (<see cref="TakeAutoRunHit"/>), so the
    /// host can type RUN. A program saved to run itself does not come back to the ROM, so it never tells.
    /// </summary>
    public void ArmAutoRun()
    {
        _autoRunArmed = true;
        _autoRunHit = false;
    }

    /// <summary>Whether the ROM finished the load <see cref="ArmAutoRun"/> waited for; true once.</summary>
    public bool TakeAutoRunHit()
    {
        var hit = _autoRunHit;
        _autoRunHit = false;
        return hit;
    }

    /// <summary>Whether the tape runs: the ROM's LOAD is at work, and there is a tape.</summary>
    public bool TapeMotor => _tapeMotor;

    // For the tests
    internal int TapeTraps => _tapeTraps;

    internal int TapePulsePosition => _tapePulsePos;

    internal int TapeFastPosition => _tapeFastPos;

    internal bool IsSaving => _savePhase != SavePhase.None;

    private void TapeResetPlayback()
    {
        _tapePulsePos = 0;
        _tapeBit = 0;
        _tapeWave = 0;
        _tapeLowHalf = false;
        _tapeStarted = false;
        _tapeRemaining = 0;
        _tapeEar = false;
        _tapeMotor = false;
        _tapeFastPos = 0;
    }

    /*
     * The next pulse: its level goes to EAR, its length is returned. A low gap comes before every bit, not
     * only every byte: the ROM ends a bit on a long enough low run. Then the bit's waves, high half first.
     */
    private int TapeNextPulse()
    {
        if (!_tapeStarted)
        {
            _tapeStarted = true;
            _tapeEar = false;
            return TapeLeaderTacts;
        }
        if (_tapeWave == 0)
        {
            if (_tapeBit == 0)
            {
                if (_tapePulsePos >= _tapeData.Length)
                {
                    // Past the last byte: silence.
                    _tapeEar = false;
                    return TapeLeaderTacts;
                }
                _tapeByte = _tapeData[_tapePulsePos++];
            }
            _tapeWave = 1;
            _tapeLowHalf = false;
            _tapeEar = false;
            return TapeGapTacts;
        }
        if (!_tapeLowHalf)
        {
            _tapeLowHalf = true;
            _tapeEar = true;
            return TapeHalfWaveTacts;
        }
        _tapeLowHalf = false;
        _tapeEar = false;
        var waves = (_tapeByte & (0x80 >> _tapeBit)) != 0 ? 9 : 4;
        if (++_tapeWave > waves)
        {
            _tapeBit = (_tapeBit + 1) & 7;
            _tapeWave = 0;
        }
        return TapeHalfWaveTacts;
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    private void TapeAdvance(int value)
    {
        _tapeRemaining -= value;
        while (_tapeRemaining <= 0)
        {
            _tapeRemaining += TapeNextPulse();
        }
    }

    /* The motor runs while the ROM's LOAD routine does */
    private void TapeAfterInstruction()
    {
        int pc = _cpu.PC;
        _tapeMotor = _tapeData.Length > 0
            && (_romIsZx81 ? pc is >= 0x0340 and < 0x03c3 : pc is >= 0x0206 and < 0x024d);
        if (!_tapeMotor)
        {
            _tapeEar = false;
        }
        if (_autoRunArmed && pc == (_romIsZx81 ? 0x06d1 : 0x0203))
        {
            _autoRunArmed = false;
            _autoRunHit = true;
        }
    }

    /* At an instruction boundary: runs a fast-load trap when the PC is at one; whether it did */
    private bool TapeTryTrap()
    {
        if (!_tapeFastLoad || _tapeFastPos >= _tapeData.Length)
        {
            return false;
        }
        switch (_cpu.PC)
        {
            case 0x0347 when _romIsZx81:
                _cpu.A = 0;
                _cpu.PC = 0x0360;
                break;
            case 0x0366 or 0x037c when _romIsZx81:
                _cpu.C = _tapeData[_tapeFastPos++];
                _cpu.PC += 3;
                break;
            case 0x0220 when !_romIsZx81:
                CpuWriteMemory(_cpu.HL, _tapeData[_tapeFastPos++]);
                _cpu.PC = 0x0248;
                break;
            default:
                return false;
        }
        EndTrap();
        return true;
    }

    /* A trap takes a NOP's time, so the frame keeps moving */
    private void EndTrap()
    {
        _tapeTraps++;
        AdvanceTacts(4);
    }

    // ------------------------------------------------------------------------------------------
    // SAVE: the ZX81 ROM's SAVE captured as a .p file
    //
    // The ZX81's tape signal is VSYNC, which the ROM toggles for the picture too, so this listens one level
    // up, at the byte each call of OUT-BYTE sends:
    // - $02F6 SAVE checks the name (report F if it is empty) and turns the picture off;
    // - $02FF is the lead-in of about 5 s, a delay loop counting DE down with a BREAK check;
    // - $030B OUT-NAME calls OUT-BYTE for every character of the name, the last with bit 7 set;
    // - $0313 LD HL,$4009, then $0316 OUT-PROG calls OUT-BYTE for every byte up to E_LINE - 1;
    // - $031E OUT-BYTE sends the byte at (HL).
    // The bytes of OUT-PROG are exactly a .p file. A SAVE stopped by BREAK never completes and is dropped.
    // With fast loading on, the lead-in is skipped and OUT-BYTE returns at once.

    private void SaveComplete()
    {
        _savedBlocks = [_saveName[.._saveNameLength], _saveData[.._saveDataLength]];
        _savedRevision++;
        _savePhase = SavePhase.None;
    }

    /* OUT-BYTE is about to send the byte at (HL): records it, and ends the SAVE at its last byte */
    private void SaveRecordByte()
    {
        int hl = _cpu.HL;
        if (hl == _saveLastHl)
        {
            return;
        }
        _saveLastHl = hl;
        var value = PeekMemory(hl);
        if (_savePhase == SavePhase.Name)
        {
            if (_saveNameLength < SaveNameCapacity)
            {
                _saveName[_saveNameLength++] = value;
            }
            return;
        }
        if (_saveDataLength < SaveDataCapacity)
        {
            _saveData[_saveDataLength++] = value;
        }
        var eLine = PeekMemory(0x4014) | (PeekMemory(0x4015) << 8);
        if (hl + 1 >= eLine)
        {
            SaveComplete();
        }
    }

    /*
     * At an instruction boundary in the ZX81 ROM's SAVE: follows the routine, records the bytes OUT-BYTE
     * sends, and with fast loading skips the lead-in and the pulses. Whether it ran the instruction in place
     * of the CPU.
     */
    private bool TapeSaveTrap()
    {
        int pc = _cpu.PC;
        if ((uint)(pc - 0x02f6) > 0x28 || !_romIsZx81)
        {
            return false;
        }
        switch (pc)
        {
            case 0x02f6:
                // A new file; one stopped by BREAK earlier is forgotten.
                _savePhase = SavePhase.Name;
                _saveNameLength = 0;
                _saveDataLength = 0;
                _saveLastHl = -1;
                return false;

            case 0x02ff:
                // The lead-in's delay loop, done at once: DE and B are as the loop leaves them.
                if (!_tapeFastLoad || _savePhase != SavePhase.Name)
                {
                    return false;
                }
                _cpu.DE = 0;
                _cpu.B = 0;
                _cpu.PC = 0x030b;
                break;

            case 0x0313:
                // The name is out: the program follows from $4009.
                if (_savePhase == SavePhase.Name)
                {
                    _savePhase = SavePhase.Program;
                    _saveLastHl = -1;
                }
                return false;

            case 0x031e:
                if (_savePhase == SavePhase.None)
                {
                    return false;
                }
                SaveRecordByte();
                if (!_tapeFastLoad)
                {
                    return false;
                }
                // OUT-BYTE returned: E shifted empty, Z set (its RET Z); the callers use neither.
                int sp = _cpu.SP;
                _cpu.PC = (ushort)(PeekMemory(sp) | (PeekMemory((sp + 1) & 0xffff) << 8));
                _cpu.SP = (ushort)(sp + 2);
                _cpu.E = 0;
                _cpu.F |= Z80Flags.Z;
                break;

            default:
                return false;
        }
        EndTrap();
        return true;
    }

    /* A reset forgets a SAVE in progress; one that ended stays for the host */
    private void TapeResetSave()
    {
        _savePhase = SavePhase.None;
        _saveNameLength = 0;
        _saveDataLength = 0;
    }
}
