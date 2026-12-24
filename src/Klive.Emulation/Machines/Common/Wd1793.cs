// Ported from the current Klive IDE's src/emu/machines/common/wasm/wd1793.c, commit 9189b86a72 (ZX
// Spectrum clones plan, D1): the functions of the WD1793 variant, in their order. Not ported: the
// WD1770 and WD1772 variants, which the Enterprise and the SAM Coupé use.
//
// The differences:
// - With a drive selected that does not exist while a command runs, the C core uses a null pointer;
//   here the data reads as zeros, and is not written.
// - A running write that finds a protected or empty drive under it (selected, or protected, since it
//   started) writes nothing there; the C core writes.
// - A disk taken out or changed under a running write ends the command. The C core writes the rest on
//   the new disk.
// - A sector counts as changed from its first byte, not from its last, so one cut short by a Force
//   Interrupt or a reset is not lost to the disk's file.

namespace Klive.Emulation.Machines.Common;

/// <summary>The disks an interface built on the <see cref="Wd1793"/> takes, and their sectors.</summary>
/// <param name="DriveCount">The drives of the interface.</param>
/// <param name="MaxCylinders">The cylinders a drive's head reaches.</param>
/// <param name="Sectors">The sectors of a track, with IDs from 1.</param>
/// <param name="SectorSize">A sector's bytes.</param>
/// <param name="SizeCode">The size code in the sectors' ID fields: 1 for 256 bytes, 2 for 512.</param>
/// <param name="SlotPitch">The bytes a sector takes on the raw track, with its ID field and gaps.</param>
internal sealed record Wd1793Geometry(
    int DriveCount, int MaxCylinders, int Sectors, int SectorSize, byte SizeCode, int SlotPitch)
{
    /// <summary>The bytes a drive's disk holds at most.</summary>
    public int DriveCapacity => MaxCylinders * 2 * Sectors * SectorSize;
}

/// <summary>
/// The WD1793 floppy disk controller, from the FD179X data sheet, with its drives.
/// </summary>
/// <remarks>
/// <para>
/// It is lazy. Every port access first plays the events that fell due since the last one, in order
/// (<see cref="Advance"/>), so DRQ, Lost Data, the index pulse and INTRQ read as a running controller
/// would have left them. The owner sets the time (<see cref="SetTime"/>) before it uses the
/// controller, and the lines (<see cref="DriveIndex"/>, <see cref="Side"/>,
/// <see cref="ResetReleased"/>, <see cref="HeadLoadTiming"/>) as its interface drives them.
/// </para>
/// <para>
/// A disk is held by cylinder, with two sides, whatever it has: a sector's bytes start at
/// <c>((cylinder * 2 + side) * Sectors + sector - 1) * SectorSize</c>.
/// </para>
/// </remarks>
internal sealed class Wd1793(Wd1793Geometry geometry)
{
    /*
     * One revolution in byte times: MFM at 250 kbit/s and 300 rpm give 31,250 bytes a second, 6,250 a
     * revolution. An image holds no physical layout, so this one is Klive's choice, with the standard
     * MFM field sizes: a 100-byte gap after the index, then a slot for each sector in ID order. Within
     * a slot: 12 bytes of 00, A1 A1 A1 FE, C H R N, the CRC (the ID field, bytes 0-21), 22 bytes of 4E,
     * 12 of 00, A1 A1 A1 FB, the data and its CRC, then 4E to the next slot.
     */
    private const int TrackBytes = 6250;
    private const int FirstSlot = 100;
    private const int SlotIdC = 16;
    private const int SlotIdEnd = 22;
    private const int SlotData = 60;

    /* The index hole passes the sensor for 4 ms: 125 byte times (a drive convention) */
    private const int IndexBytes = 125;

    private const byte StatusBusy = 0x01;
    private const byte StatusIndexDrq = 0x02;
    private const byte StatusTrack0Lost = 0x04;
    private const byte StatusCrc = 0x08;
    private const byte StatusSeekRnf = 0x10;
    private const byte StatusHeadRecordType = 0x20;
    private const byte StatusProtected = 0x40;
    private const byte StatusNotReady = 0x80;

    private readonly Wd1793Geometry _geometry = geometry;
    private readonly Drive[] _drives = CreateDrives(geometry.DriveCount);

    /* The time of the access, and the tacts of a millisecond (WD1793_NOW, WD1793_TACTS_PER_MS) */
    private long _now;
    private double _tactsPerMs = 3500;

    /* The controller's registers and lines */
    private byte _command;
    private byte _dataRegister;
    private bool _busy;

    /* The status register shows the Type I bits, else those of Types II and III */
    private bool _typeOneStatus;
    private bool _seekError;
    private bool _crcError;
    private bool _recordNotFound;
    private bool _lostData;
    private bool _writeProtectFault;

    /* The head-load output (HLD) and the step direction, in towards higher cylinders */
    private bool _headLoad;
    private bool _stepIn;
    private bool _interruptOnIndex;

    /* The running command */
    private Phase _phase;
    private long _eventTact;
    private int _stepsLeft;
    private int _seekTarget;
    private int _byteIndex;
    private readonly byte[] _addressBytes = new byte[6];
    private byte _currentSector;

    /* Write Track: the address-mark parser */
    private TrackField _field;
    private int _fieldLength;
    private bool _markBefore;
    private readonly byte[] _writtenId = new byte[4];
    private bool _haveId;

    /* Time */
    private long _rotationOrigin;
    private long _idleSince;
    private long _indexMark;

    private enum Phase : byte
    {
        Idle,
        Step,
        Verify,
        Done,
        Search,
        ReadByte,
        SectorEnd,
        WriteId,
        WriteFirst,
        WriteByte,
        AddressByte,
        TrackByte,
        WriteTrackStart,
        WriteTrackByte,
    }

    /* Write Track's parser: what the next bytes are */
    private enum TrackField : byte
    {
        Gap,
        Id,
        Data,
    }

    private sealed class Drive
    {
        public bool Present;
        public bool WriteProtected;
        public int Cylinders;
        public int Sides;

        /* Where the head is (the physical cylinder) */
        public int Cylinder;

        /* The disk's bytes; made for the drive's first disk, and kept for the next */
        public byte[]? Data;

        /* The sectors written since the last ForgetWritten, and whether there are any */
        public bool[] Written = [];
        public bool AnyWritten;
    }

    /// <summary>The drive the interface selects; one that does not exist is no drive.</summary>
    public int DriveIndex { get; set; }

    /// <summary>The side the interface selects, 0 or 1.</summary>
    public int Side { get; set; }

    /// <summary>Whether the master reset line is released.</summary>
    public bool ResetReleased { get; set; }

    /// <summary>The head-load timing input (HLT).</summary>
    public bool HeadLoadTiming { get; set; }

    /// <summary>The track register.</summary>
    public byte Track { get; private set; }

    /// <summary>The sector register.</summary>
    public byte Sector { get; private set; }

    /// <summary>The interrupt request line.</summary>
    public bool Intrq { get; private set; }

    /// <summary>The data request line.</summary>
    public bool Drq { get; private set; }

    /// <summary>The command register, for the IDE.</summary>
    public byte Command => _command;

    /// <summary>The data register, for the IDE; reading it here leaves DRQ alone.</summary>
    public byte Data => _dataRegister;

    /// <summary>Whether a command runs.</summary>
    public bool Busy => _busy;

    private static Drive[] CreateDrives(int count)
    {
        var drives = new Drive[count];
        for (var i = 0; i < count; i++)
        {
            drives[i] = new Drive();
        }
        return drives;
    }

    /// <summary>Tells the controller the time of the access that follows, and the clock with its multiplier.</summary>
    public void SetTime(long now, double tactsPerMillisecond)
    {
        _now = now;
        _tactsPerMs = tactsPerMillisecond;
    }

    private int ByteTacts()
    {
        var tacts = (int)(_tactsPerMs * 32 / 1000);
        return tacts == 0 ? 1 : tacts;
    }

    private long RevolutionTacts() => (long)ByteTacts() * TrackBytes;

    private long MsTacts(int ms) => (long)(_tactsPerMs * ms);

    /* The byte of the track under the head at a tact */
    private int TrackPosition(long tact) => (int)((tact - _rotationOrigin) / ByteTacts() % TrackBytes);

    /* The first tact at or after `from` at which track byte `position` has passed the head */
    private long NextPass(long from, int position)
    {
        var revolution = RevolutionTacts();
        var turns = (from - _rotationOrigin) / revolution;
        var candidate = _rotationOrigin + (turns * revolution) + ((long)position * ByteTacts());
        return candidate < from ? candidate + revolution : candidate;
    }

    private long IndexCount(long tact) => (tact - _rotationOrigin) / RevolutionTacts();

    private Drive? CurrentDrive() => (uint)DriveIndex < (uint)_drives.Length ? _drives[DriveIndex] : null;

    private bool Ready() => CurrentDrive() is { Present: true } && ResetReleased;

    /*
     * Can the controller read the current cylinder and side of the current drive at all? Klive models
     * MFM only: an interface's density line is kept by the interface, not enforced here.
     */
    private bool TrackReadable() =>
        Ready() && CurrentDrive() is { } drive && drive.Cylinder < drive.Cylinders && Side < drive.Sides;

    private int SectorIndex(int cylinder, int side, int sector) =>
        (((cylinder * 2) + side) * _geometry.Sectors) + (sector - 1);

    /* A sector's bytes; empty with no drive, or one that never had a disk */
    private ReadOnlySpan<byte> SectorData(Drive? drive, int side, int sector) =>
        drive?.Data is { } data
            ? data.AsSpan(SectorIndex(drive.Cylinder, side, sector) * _geometry.SectorSize, _geometry.SectorSize)
            : [];

    /* Writes a byte of a sector under the head, unless the drive takes none */
    private void WriteSectorByte(int sector, int index, byte value)
    {
        if (CurrentDrive() is { Present: true, WriteProtected: false } drive)
        {
            var number = SectorIndex(drive.Cylinder, Side, sector);
            drive.Data![(number * _geometry.SectorSize) + index] = value;
            drive.Written[number] = true;
            drive.AnyWritten = true;
        }
    }

    private static byte ByteOf(ReadOnlySpan<byte> data, int index) => index < data.Length ? data[index] : (byte)0;

    /* CRC-CCITT as the controller computes it: polynomial $1021, preset to $FFFF */
    private static ushort Crc(ushort crc, byte value)
    {
        crc ^= (ushort)(value << 8);
        for (var i = 0; i < 8; i++)
        {
            crc = (crc & 0x8000) != 0 ? (ushort)((crc << 1) ^ 0x1021) : (ushort)(crc << 1);
        }
        return crc;
    }

    private static ushort MarkCrc(byte mark) => Crc(Crc(Crc(Crc(0xffff, 0xa1), 0xa1), 0xa1), mark);

    private static ushort IdCrc(byte c, byte h, byte r, byte n) => Crc(Crc(Crc(Crc(MarkCrc(0xfe), c), h), r), n);

    private ushort DataCrc(ReadOnlySpan<byte> data)
    {
        var crc = MarkCrc(0xfb);
        for (var i = 0; i < _geometry.SectorSize; i++)
        {
            crc = Crc(crc, ByteOf(data, i));
        }
        return crc;
    }

    /* The byte Read Track sees at a track position (the layout above) */
    private byte RawTrackByte(int position)
    {
        if (position < FirstSlot)
        {
            return position switch
            {
                < 40 => 0x4e,
                < 52 => 0x00,
                < 55 => 0xc2,
                55 => 0xfc,
                _ => 0x4e,
            };
        }
        var slot = (position - FirstSlot) / _geometry.SlotPitch;
        if (slot >= _geometry.Sectors)
        {
            return 0x4e;
        }
        var at = (position - FirstSlot) % _geometry.SlotPitch;
        var drive = CurrentDrive();
        var cylinder = (byte)(drive?.Cylinder ?? 0);
        var sector = (byte)(slot + 1);
        switch (at)
        {
            case < 12:
                return 0x00;
            case < 15:
                return 0xa1;
            case 15:
                return 0xfe;
            case 16:
                return cylinder;
            case 17:
                return (byte)Side;
            case 18:
                return sector;
            case 19:
                return _geometry.SizeCode;
            case 20:
                return (byte)(IdCrc(cylinder, (byte)Side, sector, _geometry.SizeCode) >> 8);
            case 21:
                return (byte)IdCrc(cylinder, (byte)Side, sector, _geometry.SizeCode);
            case < 44:
                return 0x4e;
            case < 56:
                return 0x00;
            case < 59:
                return 0xa1;
            case 59:
                return 0xfb;
        }
        var data = SectorData(drive, Side, sector);
        var dataEnd = SlotData + _geometry.SectorSize;
        if (at < dataEnd)
        {
            return ByteOf(data, at - SlotData);
        }
        if (at == dataEnd)
        {
            return (byte)(DataCrc(data) >> 8);
        }
        return at == dataEnd + 1 ? (byte)DataCrc(data) : (byte)0x4e;
    }

    // ------------------------------------------------------------------------------------------
    // Command flow

    private void Finish(long tact)
    {
        _busy = false;
        Intrq = true;
        _phase = Phase.Idle;
        _idleSince = tact;
    }

    private void Schedule(Phase phase, long tact)
    {
        _phase = phase;
        _eventTact = tact;
    }

    /* Type II: wait for the sector's ID, or fail after four revolutions */
    private void StartSearch(long tact)
    {
        var found = TrackReadable() && Sector >= 1 && Sector <= _geometry.Sectors && Track == CurrentDrive()!.Cylinder;
        /* The side compare (C flag): the S flag against the side recorded in the ID field */
        if (found && (_command & 0x02) != 0)
        {
            found = ((_command >> 3) & 0x01) == Side;
        }
        if (!found)
        {
            _recordNotFound = true;
            Schedule(Phase.Done, tact + (4 * RevolutionTacts()));
            return;
        }
        _currentSector = Sector;
        var idEnd = NextPass(tact, FirstSlot + ((Sector - 1) * _geometry.SlotPitch) + SlotIdEnd);
        if ((_command & 0xe0) == 0xa0)
        {
            /* DRQ for the first byte when the ID field has passed */
            Schedule(Phase.WriteId, idEnd);
            return;
        }
        _byteIndex = 0;
        Schedule(Phase.ReadByte, idEnd + ((SlotData - SlotIdEnd + 1) * ByteTacts()));
    }

    private void StartTypeOneEnd(long tact)
    {
        /* Verify (V): head settling, then the first ID field's track against the track register */
        if ((_command & 0x04) != 0)
        {
            _headLoad = true;
            Schedule(Phase.Verify, tact + MsTacts(30));
            return;
        }
        Finish(tact);
    }

    private void StepOnce()
    {
        if (CurrentDrive() is not { } drive)
        {
            return;
        }
        if (_stepIn)
        {
            if (drive.Cylinder < _geometry.MaxCylinders - 1)
            {
                drive.Cylinder++;
            }
        }
        else if (drive.Cylinder > 0)
        {
            drive.Cylinder--;
        }
    }

    private void StepTrackRegister() => Track = (byte)(_stepIn ? Track + 1 : Track - 1);

    private long StepTacts() => MsTacts((_command & 0x03) switch { 0 => 6, 1 => 12, 2 => 20, _ => 30 });

    /* The slot of the next ID field to pass after a track position */
    private int NextSlot(int position)
    {
        var slot = position < FirstSlot ? 0 : ((position - FirstSlot) / _geometry.SlotPitch) + 1;
        return slot >= _geometry.Sectors ? 0 : slot;
    }

    private void RunEvent()
    {
        var tact = _eventTact;
        var byteTacts = ByteTacts();
        switch (_phase)
        {
            case Phase.Step:
                RunStep(tact);
                return;

            case Phase.Verify:
                /* The first ID field to pass: its track must equal the track register; else 5 revolutions */
                if (TrackReadable() && Track == CurrentDrive()!.Cylinder)
                {
                    var slot = NextSlot(TrackPosition(tact));
                    Schedule(Phase.Done, NextPass(tact, FirstSlot + (slot * _geometry.SlotPitch) + SlotIdEnd));
                }
                else
                {
                    _seekError = true;
                    Schedule(Phase.Done, tact + (5 * RevolutionTacts()));
                }
                return;

            case Phase.Done:
                Finish(tact);
                return;

            case Phase.Search:
                StartSearch(tact);
                return;

            case Phase.ReadByte:
                DeliverByte(ByteOf(SectorData(CurrentDrive(), Side, _currentSector), _byteIndex));
                if (_byteIndex < _geometry.SectorSize)
                {
                    Schedule(Phase.ReadByte, tact + byteTacts);
                }
                else
                {
                    Schedule(Phase.SectorEnd, tact + (2 * byteTacts));
                }
                return;

            case Phase.SectorEnd:
                /* Multiple records (m): the next sector, until the sector register passes the last one */
                if ((_command & 0x10) != 0)
                {
                    Sector++;
                    if (Sector > _geometry.Sectors)
                    {
                        _recordNotFound = true;
                        Finish(tact);
                        return;
                    }
                    StartSearch(tact);
                    return;
                }
                Finish(tact);
                return;

            case Phase.WriteId:
                /* The ID field has passed: DRQ, served within the 22-byte count after the ID's CRC */
                Drq = true;
                Schedule(Phase.WriteFirst, tact + (22 * byteTacts));
                return;

            case Phase.WriteFirst:
                /* Write Gate opens only if the first DRQ was served; else Lost Data ends the command */
                if (Drq)
                {
                    _lostData = true;
                    Finish(tact);
                    return;
                }
                _byteIndex = 0;
                Schedule(Phase.WriteByte, tact + ((SlotData - SlotIdEnd - 22) * byteTacts));
                return;

            case Phase.WriteByte:
                WriteSectorByte(_currentSector, _byteIndex, TakeByte());
                _byteIndex++;
                if (_byteIndex < _geometry.SectorSize)
                {
                    Drq = true;
                    Schedule(Phase.WriteByte, tact + byteTacts);
                }
                else
                {
                    Schedule(Phase.SectorEnd, tact + (3 * byteTacts));
                }
                return;

            case Phase.AddressByte:
                DeliverByte(_addressBytes[_byteIndex]);
                if (_byteIndex < 6)
                {
                    Schedule(Phase.AddressByte, tact + byteTacts);
                }
                else
                {
                    /* The ID field's track goes to the sector register */
                    Sector = _addressBytes[0];
                    Finish(tact);
                }
                return;

            case Phase.TrackByte:
                DeliverByte(RawTrackByte(_byteIndex));
                if (_byteIndex < TrackBytes)
                {
                    Schedule(Phase.TrackByte, tact + byteTacts);
                }
                else
                {
                    Finish(tact);
                }
                return;

            case Phase.WriteTrackStart:
                /* Writing starts at the index; with the first byte not loaded by then, Lost Data ends it */
                if (Drq)
                {
                    _lostData = true;
                    Finish(tact);
                    return;
                }
                _byteIndex = 0;
                _field = TrackField.Gap;
                _fieldLength = 0;
                _markBefore = false;
                _haveId = false;
                Schedule(Phase.WriteTrackByte, tact);
                return;

            case Phase.WriteTrackByte:
                WriteTrackByte(TakeByte());
                _byteIndex++;
                if (_byteIndex < TrackBytes)
                {
                    Drq = true;
                    Schedule(Phase.WriteTrackByte, tact + byteTacts);
                }
                else
                {
                    Finish(tact);
                }
                return;

            default:
                _phase = Phase.Idle;
                return;
        }
    }

    /*
     * Write Track's address-mark parser: F5 writes A1; an FE after it opens an ID field (C H R N), an FB
     * a data field, whose bytes land in sector R of the cylinder and side the head is on. F7 writes
     * the CRC. A disk's sectors are fixed here, so what does not fit them is lost.
     */
    private void WriteTrackByte(byte value)
    {
        switch (_field)
        {
            case TrackField.Id:
                _writtenId[_fieldLength++] = value;
                if (_fieldLength == 4)
                {
                    _field = TrackField.Gap;
                    _markBefore = false;
                    _haveId = true;
                }
                return;

            case TrackField.Data:
                var sector = _writtenId[2];
                var known = _haveId && _writtenId[3] == _geometry.SizeCode && sector >= 1 && sector <= _geometry.Sectors;
                if (known)
                {
                    WriteSectorByte(sector, _fieldLength, value);
                }
                _fieldLength++;
                if (_fieldLength == _geometry.SectorSize)
                {
                    _field = TrackField.Gap;
                    _markBefore = false;
                    if (known && CurrentDrive() is { Present: true, WriteProtected: false } drive)
                    {
                        /* A formatted track extends the disk */
                        drive.Cylinders = Math.Max(drive.Cylinders, drive.Cylinder + 1);
                        drive.Sides = Math.Max(drive.Sides, Side + 1);
                    }
                    _haveId = false;
                }
                return;

            default:
                if (_markBefore && value is 0xfe or 0xfb)
                {
                    _field = value == 0xfe ? TrackField.Id : TrackField.Data;
                    _fieldLength = 0;
                }
                /* Whether the byte before the next one was an F5 (A1) mark */
                _markBefore = value == 0xf5;
                return;
        }
    }

    /* The byte to write; one the CPU did not supply in time is a zero (Lost Data) */
    private byte TakeByte()
    {
        if (Drq)
        {
            _lostData = true;
            return 0;
        }
        return _dataRegister;
    }

    /* The step phase of RunEvent: Restore, Seek, and the single steps */
    private void RunStep(long tact)
    {
        if ((_command & 0xf0) == 0x00)
        {
            /* Restore: step out until track 0, at most 255 steps */
            if (CurrentDrive() is { Cylinder: 0 })
            {
                Track = 0;
                StartTypeOneEnd(tact);
                return;
            }
            if (_stepsLeft == 0)
            {
                _seekError = true;
                Finish(tact);
                return;
            }
            _stepsLeft--;
            _stepIn = false;
            StepOnce();
            Schedule(Phase.Step, tact + StepTacts());
            return;
        }
        if ((_command & 0xf0) == 0x10)
        {
            /* Seek: step until the track register equals the data register */
            if (Track == _seekTarget)
            {
                StartTypeOneEnd(tact);
                return;
            }
            _stepIn = Track < _seekTarget;
            StepTrackRegister();
            StepOnce();
            Schedule(Phase.Step, tact + StepTacts());
            return;
        }
        /* Step, Step In, Step Out: one step, then the step delay */
        if (_stepsLeft != 0)
        {
            _stepsLeft = 0;
            if ((_command & 0x10) != 0)
            {
                StepTrackRegister();
            }
            StepOnce();
            Schedule(Phase.Step, tact + StepTacts());
            return;
        }
        StartTypeOneEnd(tact);
    }

    /* A byte arriving before the CPU took the last one replaces it (Lost Data) */
    private void DeliverByte(byte value)
    {
        if (Drq)
        {
            _lostData = true;
        }
        _dataRegister = value;
        Drq = true;
        _byteIndex++;
    }

    /// <summary>Plays every event that fell due, then the idle-time effects: the head's unload, the index interrupts.</summary>
    public void Advance()
    {
        var guard = 0;
        while (_phase != Phase.Idle && _now >= _eventTact)
        {
            RunEvent();
            if (++guard > 100000)
            {
                break;
            }
        }
        if (!_busy && _headLoad && _now - _idleSince >= 15 * RevolutionTacts())
        {
            /* Idle for 15 index pulses: the head unloads */
            _headLoad = false;
        }
        if (_interruptOnIndex)
        {
            var count = IndexCount(_now);
            if (count != _indexMark)
            {
                _indexMark = count;
                Intrq = true;
            }
        }
    }

    /// <summary>Writes the command register. The owner advances the controller first.</summary>
    public void StartCommand(byte command)
    {
        /* Loading a command resets INTRQ */
        Intrq = false;
        if ((command & 0xf0) == 0xd0)
        {
            /* Force Interrupt: terminates a running command; with none, the status shows Type I bits */
            if (_busy)
            {
                _busy = false;
                _phase = Phase.Idle;
                _idleSince = _now;
            }
            else
            {
                _typeOneStatus = true;
                _seekError = false;
                _crcError = false;
            }
            Drq = false;
            _interruptOnIndex = (command & 0x04) != 0;
            _indexMark = IndexCount(_now);
            if ((command & 0x08) != 0)
            {
                Intrq = true;
            }
            return;
        }
        if (_busy)
        {
            /* The command register is not loaded while a command runs */
            return;
        }
        _command = command;
        _interruptOnIndex = false;
        _busy = true;
        Drq = false;
        _seekError = false;
        _crcError = false;
        _recordNotFound = false;
        _lostData = false;
        _writeProtectFault = false;

        var kind = command & 0xf0;
        if ((command & 0x80) == 0)
        {
            /* Type I */
            _typeOneStatus = true;
            _headLoad = (command & 0x08) != 0;
            if (kind == 0x00)
            {
                _stepsLeft = 255;
            }
            else if (kind == 0x10)
            {
                _seekTarget = _dataRegister;
            }
            else
            {
                if ((command & 0x60) == 0x40)
                {
                    _stepIn = true;
                }
                if ((command & 0x60) == 0x60)
                {
                    _stepIn = false;
                }
                _stepsLeft = 1;
            }
            Schedule(Phase.Step, _now);
            Advance();
            return;
        }

        /* Types II and III: the drive must be ready, and the head loads */
        _typeOneStatus = false;
        if (!Ready())
        {
            Finish(_now);
            return;
        }
        _headLoad = true;
        var from = _now + ((command & 0x04) != 0 ? MsTacts(30) : 0);
        if (IsWriteCommand(command) && CurrentDrive()!.WriteProtected)
        {
            _writeProtectFault = true;
            Finish(_now);
            return;
        }
        if ((command & 0xc0) == 0x80)
        {
            /* Read Sector, Write Sector */
            Schedule(Phase.Search, from);
        }
        else if (kind == 0xc0)
        {
            StartReadAddress(from);
        }
        else if (kind == 0xe0)
        {
            /* Read Track: from the next index pulse to the one after */
            _byteIndex = 0;
            Schedule(Phase.TrackByte, NextPass(from, 0) + ByteTacts());
        }
        else
        {
            /* Write Track: DRQ at once; writing starts at the next index pulse */
            Drq = true;
            Schedule(Phase.WriteTrackStart, NextPass(from, 0));
        }
        Advance();
    }

    /* Write Sector and Write Track */
    private static bool IsWriteCommand(byte command) => (command & 0xe0) == 0xa0 || (command & 0xf0) == 0xf0;

    /* Read Address: the next ID field to pass */
    private void StartReadAddress(long from)
    {
        if (!TrackReadable())
        {
            _recordNotFound = true;
            Schedule(Phase.Done, from + (4 * RevolutionTacts()));
            return;
        }
        var slot = NextSlot(TrackPosition(from));
        var c = (byte)CurrentDrive()!.Cylinder;
        var h = (byte)Side;
        var r = (byte)(slot + 1);
        var crc = IdCrc(c, h, r, _geometry.SizeCode);
        _addressBytes[0] = c;
        _addressBytes[1] = h;
        _addressBytes[2] = r;
        _addressBytes[3] = _geometry.SizeCode;
        _addressBytes[4] = (byte)(crc >> 8);
        _addressBytes[5] = (byte)crc;
        _byteIndex = 0;
        Schedule(Phase.AddressByte, NextPass(from, FirstSlot + (slot * _geometry.SlotPitch) + SlotIdC) + ByteTacts());
    }

    // ------------------------------------------------------------------------------------------
    // The interface

    /// <summary>The master reset: ends a command and clears the lines; the heads stay where they are.</summary>
    public void ResetController()
    {
        _busy = false;
        Intrq = false;
        Drq = false;
        _phase = Phase.Idle;
        _command = 0x03;
        _typeOneStatus = true;
        _seekError = false;
        _crcError = false;
        _recordNotFound = false;
        _lostData = false;
        _writeProtectFault = false;
        _headLoad = false;
        _interruptOnIndex = false;
        Sector = 1;
    }

    /// <summary>
    /// A machine's reset: the controller, its registers and the disks' rotation start again (the
    /// controller's part of the C core's <c>beta128Reset</c>). The disks and the heads stay.
    /// </summary>
    public void Restart()
    {
        Track = 0;
        _dataRegister = 0;
        _stepIn = false;
        ResetController();
        _rotationOrigin = _now;
        _idleSince = _now;
        _indexMark = 0;
    }

    /// <summary>The status register. Reading the status port resets INTRQ too, which <see cref="TakeStatus"/> does.</summary>
    public byte ReadStatus()
    {
        Advance();
        var status = _busy ? StatusBusy : (byte)0;
        if (!Ready())
        {
            status |= StatusNotReady;
        }
        if (_typeOneStatus)
        {
            var drive = CurrentDrive();
            if (drive is { Present: true, WriteProtected: true })
            {
                status |= StatusProtected;
            }
            if (_headLoad && HeadLoadTiming)
            {
                status |= StatusHeadRecordType;
            }
            if (_seekError)
            {
                status |= StatusSeekRnf;
            }
            if (_crcError)
            {
                status |= StatusCrc;
            }
            if (drive is { Cylinder: 0 })
            {
                status |= StatusTrack0Lost;
            }
            if (Ready() && TrackPosition(_now) < IndexBytes)
            {
                status |= StatusIndexDrq;
            }
            return status;
        }
        if (_writeProtectFault)
        {
            status |= StatusProtected;
        }
        if (_recordNotFound)
        {
            status |= StatusSeekRnf;
        }
        if (_crcError)
        {
            status |= StatusCrc;
        }
        if (_lostData)
        {
            status |= StatusTrack0Lost;
        }
        if (Drq)
        {
            status |= StatusIndexDrq;
        }
        return status;
    }

    /// <summary>Reads the status register as the CPU does: it resets INTRQ.</summary>
    public byte TakeStatus()
    {
        var status = ReadStatus();
        Intrq = false;
        return status;
    }

    /// <summary>Reads the data register as the CPU does: it resets DRQ.</summary>
    public byte TakeData()
    {
        Advance();
        Drq = false;
        return _dataRegister;
    }

    /// <summary>Writes the track register, which a running command does not take.</summary>
    public void WriteTrack(byte value)
    {
        Advance();
        if (!_busy)
        {
            Track = value;
        }
    }

    /// <summary>Writes the sector register, which a running command does not take.</summary>
    public void WriteSector(byte value)
    {
        Advance();
        if (!_busy)
        {
            Sector = value;
        }
    }

    /// <summary>Writes the data register, which resets DRQ.</summary>
    public void WriteData(byte value)
    {
        Advance();
        _dataRegister = value;
        Drq = false;
    }

    // ------------------------------------------------------------------------------------------
    // Media, for the host

    /// <summary>
    /// Puts a disk in a drive: a copy of its bytes in the layout above, and zeros after them. The head
    /// stays where it is. What was written on the disk before it is forgotten.
    /// </summary>
    public void InsertDisk(int drive, ReadOnlySpan<byte> data, int cylinders, int sides, bool writeProtected)
    {
        EndWrite(drive);
        var target = _drives[drive];
        target.Data ??= new byte[_geometry.DriveCapacity];
        if (target.Written.Length == 0)
        {
            target.Written = new bool[_geometry.MaxCylinders * 2 * _geometry.Sectors];
        }
        ForgetWritten(target);
        data.CopyTo(target.Data);
        target.Data.AsSpan(data.Length).Clear();
        target.Cylinders = Math.Min(cylinders, _geometry.MaxCylinders);
        target.Sides = sides == 1 ? 1 : 2;
        target.WriteProtected = writeProtected;
        target.Present = true;
    }

    /// <summary>Takes the disk out of a drive.</summary>
    public void EjectDisk(int drive)
    {
        EndWrite(drive);
        _drives[drive].Present = false;
        ForgetWritten(_drives[drive]);
    }

    /* A write on a drive whose disk goes ends, with its sector not found */
    private void EndWrite(int drive)
    {
        if (_busy && drive == DriveIndex && IsWriteCommand(_command))
        {
            Drq = false;
            _recordNotFound = true;
            Finish(_now);
        }
    }

    private static void ForgetWritten(Drive drive)
    {
        Array.Clear(drive.Written);
        drive.AnyWritten = false;
    }

    /// <summary>Whether a drive's disk was written since <see cref="ForgetWritten(int)"/>: one flag's check.</summary>
    public bool WasWritten(int drive) => _drives[drive].AnyWritten;

    /// <summary>Whether a sector was, by its place in the layout above.</summary>
    public bool WasSectorWritten(int drive, int index) => _drives[drive].Written[index];

    /// <summary>Starts the count of what is written on a drive's disk again.</summary>
    public void ForgetWritten(int drive) => ForgetWritten(_drives[drive]);

    /// <summary>The bytes of the disk in a drive, in the layout above.</summary>
    public ReadOnlySpan<byte> DiskData(int drive) => _drives[drive].Data;

    /// <summary>The cylinders of the disk in a drive, which a formatted track may extend.</summary>
    public int Cylinders(int drive) => _drives[drive].Cylinders;

    /// <summary>The sides of the disk in a drive, which a formatted track may extend.</summary>
    public int Sides(int drive) => _drives[drive].Sides;

    /// <summary>Whether a drive has a disk.</summary>
    public bool HasDisk(int drive) => _drives[drive].Present;

    /// <summary>Whether the disk in a drive is write-protected.</summary>
    public bool IsWriteProtected(int drive) => _drives[drive].WriteProtected;

    /// <summary>Sets or clears a drive's write protection.</summary>
    public void SetWriteProtected(int drive, bool value) => _drives[drive].WriteProtected = value;

    /// <summary>The cylinder a drive's head is on.</summary>
    public int HeadCylinder(int drive) => _drives[drive].Cylinder;
}
