// Ported from the current Klive IDE's src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, D3, D6): the drive, its disk's track and sector tables
// (Spp3eDiskDrive, Spp3eDiskTrack, Spp3eDiskSector), and the upload, which is one Insert here. Reading
// the disk back (D4) is that IDE's ZxSpectrumP3eWasmV2Machine.ts: collectWasmDiskChanges,
// wholeDiskChange and readDiskFromWasm.

using Klive.Emulation.Media;

namespace Klive.Emulation.Machines.ZxSpectrumP3;

/*
 * A floppy drive of the +3. Its disk is a table of tracks and one of sectors over a data area: every
 * sector keeps its own ID, the status bytes the dump recorded, the length stored and, for a weak
 * sector, the number of copies. The tables and the data are there from the first disk on.
 */
internal sealed class DiskDrive
{
    /* 1 MB: an 80-track, double-sided 720K disk, with room to format it again */
    private const int DataCapacity = 0x100000;
    private const int SectorCapacity = 8192;
    private const int MaxImageCylinders = 102;

    /* What a drive's head steps to: 42 cylinders, or 84 when the disk has more than 42 */
    private const int DefaultMaxCylinders = 42;
    private const int LongDriveCylinders = 84;

    private DiskTrackEntry[] _tracks = [];
    private DiskSectorEntry[] _sectors = [];
    private byte[] _data = [];
    private int _dataLength;
    private int _sectorsUsed;

    /* The disk's own: what its file says apart from the tracks, and its size, which a format can extend */
    private DiskFormat _format;
    private string _creator = "";
    private int _standardTrackSize;
    private byte[] _trailer = [];
    private int _imageCylinders;
    private int _imageSides = 1;

    /* What the machine wrote since TakeChanges: a sector's Dirty flag, or a new layout */
    private bool _hasDirtySectors;
    private bool _layoutChanged;

    /* Counts the disks put in and taken out, so a running transfer sees that its disk is gone */
    public int DiskNumber { get; private set; }

    public bool HasDisk { get; private set; }

    public bool WriteProtected { get; set; }

    public bool Selected { get; set; }

    public bool HasTwoHeads { get; private set; } = true;

    public byte CurrentHead { get; set; }

    public bool Track0 { get; private set; } = true;

    public bool Ready { get; private set; }

    public bool MotorOn { get; private set; }

    /* 1: speeding up, -1: slowing down */
    private sbyte _motorAcceleration;

    /* In percent; the drive is ready at 100 */
    public byte MotorSpeed { get; private set; }

    public byte CurrentCylinder { get; private set; }

    public byte MaxCylinders { get; private set; } = DefaultMaxCylinders;

    public bool HeadLoaded { get; set; }

    /* The sector of the track that passes under the head next */
    public int Rotation { get; set; }

    /* Counts the reads of weak sectors, so each gives the next copy */
    public byte WeakCounter { get; set; }

    /* spp3eDiskResetDrive: the drive is empty, its head on cylinder 0 and its motor off */
    public void Reset()
    {
        Clear();
        HasDisk = false;
        WriteProtected = false;
        Selected = false;
        HasTwoHeads = true;
        CurrentHead = 0;
        Track0 = true;
        Ready = false;
        MotorOn = false;
        _motorAcceleration = 0;
        MotorSpeed = 0;
        CurrentCylinder = 0;
        MaxCylinders = DefaultMaxCylinders;
        HeadLoaded = false;
        Rotation = 0;
        WeakCounter = 0;
        DiskNumber++;
    }

    /* The C core clears its whole 1 MB; what the disk did not use is clear already */
    private void Clear()
    {
        Array.Clear(_tracks);
        Array.Clear(_sectors, 0, _sectorsUsed);
        Array.Clear(_data, 0, _dataLength);
        _sectorsUsed = 0;
        _dataLength = 0;
        _hasDirtySectors = false;
        _layoutChanged = false;
    }

    /* Whether the tables hold a disk; the exception if not */
    public static void CheckRoom(DiskImage disk)
    {
        if (disk.Format == DiskFormat.Trd)
        {
            throw new DiskFormatException(DiskFormatError.OtherSystem, "The +3 does not read TR-DOS disks.");
        }
        var dataLength = disk.Tracks.Sum(t => t.Sectors.Sum(s => (long)s.Data.Length));
        var sectorCount = disk.Tracks.Sum(t => t.Sectors.Count);
        if (disk.CylinderCount > MaxImageCylinders || dataLength > DataCapacity || sectorCount > SectorCapacity)
        {
            throw new DiskFormatException(
                DiskFormatError.TooLarge,
                $"The disk does not fit the drive: it has {disk.CylinderCount} cylinders, {sectorCount} sectors and {dataLength} bytes.");
        }
    }

    /*
     * Puts a disk in the drive (spp3eDiskBeginUpload to spp3eDiskFinishUpload, and the host's
     * syncDiskMediaToWasmV2). The head stays where it is. A disk the tables do not hold is refused, and
     * the drive keeps the one in it.
     */
    public void Insert(DiskImage disk, bool writeProtected)
    {
        CheckRoom(disk);

        if (_data.Length == 0)
        {
            _tracks = new DiskTrackEntry[MaxImageCylinders * 2];
            _sectors = new DiskSectorEntry[SectorCapacity];
            _data = new byte[DataCapacity];
        }
        Clear();
        for (var i = 0; i < disk.Tracks.Count; i++)
        {
            var track = disk.Tracks[i];
            if (track.IsUnformatted)
            {
                continue;
            }
            _tracks[(i / disk.SideCount * 2) + (i % disk.SideCount)] = new DiskTrackEntry
            {
                Formatted = true,
                FirstSector = (ushort)_sectorsUsed,
                SectorCount = (byte)track.Sectors.Count,
                HeaderCylinder = track.Cylinder,
                HeaderSide = track.Side,
                DataRate = track.DataRate,
                RecordingMode = track.RecordingMode,
                SizeCode = track.SizeCode,
                Gap3 = track.Gap3,
                Filler = track.Filler,
            };
            foreach (var sector in track.Sectors)
            {
                // A table entry counts up to 255 copies.
                var copies = Math.Clamp(sector.Copies, 1, 255);
                _sectors[_sectorsUsed++] = new DiskSectorEntry
                {
                    C = sector.C,
                    H = sector.H,
                    R = sector.R,
                    N = sector.N,
                    St1 = sector.St1,
                    St2 = sector.St2,
                    Copies = (byte)copies,
                    Offset = _dataLength,
                    Length = (ushort)(sector.Data.Length / Math.Max(1, sector.Copies)),
                };
                sector.Data.CopyTo(_data, _dataLength);
                _dataLength += sector.Data.Length;
            }
        }

        // A disk with no formatted track is still a disk in the drive.
        HasDisk = true;
        DiskNumber++;
        _format = disk.Format;
        _creator = disk.Creator;
        _standardTrackSize = disk.StandardTrackSize;
        _trailer = disk.Trailer;
        _imageCylinders = disk.CylinderCount;
        _imageSides = disk.SideCount;
        WriteProtected = writeProtected;
        HasTwoHeads = disk.SideCount > 1;
        MaxCylinders = disk.CylinderCount > DefaultMaxCylinders ? (byte)LongDriveCylinders : (byte)DefaultMaxCylinders;
        Rotation = 0;
        WeakCounter = 0;
        if (CurrentCylinder >= MaxCylinders)
        {
            CurrentCylinder = (byte)(MaxCylinders - 1);
        }
        Track0 = CurrentCylinder == 0;
        CurrentHead = HasTwoHeads ? CurrentHead : (byte)0;
        HeadLoaded = Selected;
        RefreshReady();
    }

    /* spp3eDiskEject. What TakeChanges did not take goes with the disk */
    public void Eject()
    {
        Clear();
        HasDisk = false;
        DiskNumber++;
        WriteProtected = false;
        HeadLoaded = false;
        Ready = false;
    }

    /* A seek: the head goes as far as the drive steps, at once */
    public void StepTo(int cylinder)
    {
        CurrentCylinder = (byte)Math.Min(cylinder, MaxCylinders - 1);
        Track0 = CurrentCylinder == 0;
        Rotation = 0;
    }

    /* The formatted track under the head that has sectors, or null (spp3eFdcCurrentTrack) */
    public bool TryGetCurrentTrack(out DiskTrackEntry track)
    {
        track = HasDisk ? _tracks[(CurrentCylinder * 2) + CurrentHead] : default;
        return track.Formatted && track.SectorCount > 0;
    }

    public ref readonly DiskSectorEntry SectorAt(int index) => ref _sectors[index];

    /* A byte of the data area; 0 past it, when a disk changes under a running transfer */
    public byte DataAt(int offset) => offset < _data.Length ? _data[offset] : (byte)0;

    public void SetDataAt(int offset, byte value) => _data[offset] = value;

    /*
     * A sector was written to its end (spp3eFdcSectorDone's part, spp3eDiskMarkDirty): its other copies
     * get the new bytes, so it reads the same each time. It has a new data mark and a good CRC, so the
     * dump's status no longer applies; as the file holds the status, that is a new layout.
     */
    public void SectorWritten(int index, byte st2)
    {
        ref var sector = ref _sectors[index];
        for (var copy = 1; copy < sector.Copies; copy++)
        {
            Array.Copy(_data, sector.Offset, _data, sector.Offset + (copy * sector.Length), sector.Length);
        }
        if (sector.St1 != 0 || sector.St2 != st2)
        {
            sector.St1 = 0;
            sector.St2 = st2;
            _layoutChanged = true;
        }
        sector.Dirty = true;
        _hasDirtySectors = true;
    }

    /*
     * Lays a new track under the head (spp3eFdcFormatTrack): four ID bytes a sector, all of one length
     * and full of the filler. False when the disk has no room for it; the old track is gone then too.
     */
    public bool FormatTrack(ReadOnlySpan<byte> ids, byte sizeCode, byte gap3, byte filler)
    {
        var count = ids.Length / 4;
        var length = DskFile.NominalSectorLength(sizeCode);
        ref var track = ref _tracks[(CurrentCylinder * 2) + CurrentHead];
        _layoutChanged = true;
        track = default;
        // The old track's room is left behind; the others move down when the new one does not fit.
        if (!HasRoom(count, length))
        {
            Compact();
            if (!HasRoom(count, length))
            {
                return false;
            }
        }

        track = new DiskTrackEntry
        {
            Formatted = true,
            FirstSector = (ushort)_sectorsUsed,
            SectorCount = (byte)count,
            HeaderCylinder = CurrentCylinder,
            HeaderSide = CurrentHead,
            SizeCode = Math.Min(sizeCode, (byte)7),
            Gap3 = gap3,
            Filler = filler,
        };
        Array.Fill(_data, filler, _dataLength, count * length);
        for (var i = 0; i < count; i++)
        {
            var id = ids.Slice(i * 4, 4);
            _sectors[_sectorsUsed++] = new DiskSectorEntry
            {
                C = id[0],
                H = id[1],
                R = id[2],
                N = id[3],
                Copies = 1,
                Offset = _dataLength,
                Length = (ushort)length,
            };
            _dataLength += length;
        }
        Rotation = 0;
        _imageCylinders = Math.Max(_imageCylinders, CurrentCylinder + 1);
        _imageSides = Math.Max(_imageSides, CurrentHead + 1);
        return true;
    }

    private bool HasRoom(int count, int length) =>
        _dataLength + (count * length) <= DataCapacity && _sectorsUsed + count <= SectorCapacity;

    /*
     * Moves the tracks down over the room formats left behind (spp3eDiskCompact). A track's sectors
     * and data are always appended together, so one pass in the sectors' order moves both.
     */
    private void Compact()
    {
        var dataCursor = 0;
        var sectorCursor = 0;
        var last = -1;
        while (true)
        {
            var next = -1;
            for (var t = 0; t < _tracks.Length; t++)
            {
                if (_tracks[t].Formatted && _tracks[t].SectorCount > 0 && _tracks[t].FirstSector > last
                    && (next < 0 || _tracks[t].FirstSector < _tracks[next].FirstSector))
                {
                    next = t;
                }
            }
            if (next < 0)
            {
                break;
            }
            ref var track = ref _tracks[next];
            last = track.FirstSector;
            for (var i = 0; i < track.SectorCount; i++)
            {
                var sector = _sectors[last + i];
                var size = sector.Length * sector.Copies;
                Array.Copy(_data, sector.Offset, _data, dataCursor, size);
                sector.Offset = dataCursor;
                dataCursor += size;
                _sectors[sectorCursor + i] = sector;
            }
            track.FirstSector = (ushort)sectorCursor;
            sectorCursor += track.SectorCount;
        }
        _dataLength = dataCursor;
        _sectorsUsed = sectorCursor;
    }

    /* What the machine wrote since the last call: the sectors, or the whole disk after a new layout */
    public DiskChanges? TakeChanges()
    {
        if (!_layoutChanged && !_hasDirtySectors)
        {
            return null;
        }
        var changes = _layoutChanged ? DiskChanges.OfNewLayout(ToDiskImage()) : DiskChanges.OfSectors(DirtySectors());
        for (var i = 0; i < _sectorsUsed; i++)
        {
            _sectors[i].Dirty = false;
        }
        _hasDirtySectors = false;
        _layoutChanged = false;
        return changes;
    }

    private List<DiskSectorChange> DirtySectors()
    {
        var changes = new List<DiskSectorChange>();
        for (var index = 0; index < _imageCylinders * _imageSides; index++)
        {
            var track = _tracks[TrackEntryIndex(index)];
            for (var i = 0; i < track.SectorCount; i++)
            {
                ref readonly var sector = ref _sectors[track.FirstSector + i];
                if (sector.Dirty)
                {
                    changes.Add(new DiskSectorChange(index, i, _data.AsSpan(sector.Offset, sector.Length).ToArray()));
                }
            }
        }
        return changes;
    }

    /* The disk as it is now, a copy; a standard one that no longer fits its format becomes extended */
    public DiskImage ToDiskImage()
    {
        var tracks = new DiskTrack[_imageCylinders * _imageSides];
        for (var index = 0; index < tracks.Length; index++)
        {
            var track = _tracks[TrackEntryIndex(index)];
            tracks[index] = track.Formatted
                ? new DiskTrack
                {
                    Cylinder = track.HeaderCylinder,
                    Side = track.HeaderSide,
                    DataRate = track.DataRate,
                    RecordingMode = track.RecordingMode,
                    SizeCode = track.SizeCode,
                    Gap3 = track.Gap3,
                    Filler = track.Filler,
                    Sectors = [.. Enumerable.Range(track.FirstSector, track.SectorCount).Select(ToDiskSector)],
                }
                : DskFile.Unformatted(index / _imageSides, index % _imageSides);
        }
        var disk = Image(_format, _standardTrackSize);
        return _format == DiskFormat.Cpc && !DskFile.CanWriteStandard(disk) ? Image(DiskFormat.CpcExtended, 0) : disk;

        DiskImage Image(DiskFormat format, int standardTrackSize) => new()
        {
            Format = format,
            Creator = _creator,
            CylinderCount = _imageCylinders,
            SideCount = _imageSides,
            Tracks = tracks,
            StandardTrackSize = standardTrackSize,
            Trailer = _trailer,
        };
    }

    private DiskSector ToDiskSector(int index)
    {
        ref readonly var sector = ref _sectors[index];
        return new DiskSector
        {
            C = sector.C,
            H = sector.H,
            R = sector.R,
            N = sector.N,
            St1 = sector.St1,
            St2 = sector.St2,
            Data = _data.AsSpan(sector.Offset, sector.Length * sector.Copies).ToArray(),
            Copies = sector.Copies,
        };
    }

    /* The table has two entries a cylinder, whatever the disk's sides */
    private int TrackEntryIndex(int trackIndex) => (trackIndex / _imageSides * 2) + (trackIndex % _imageSides);

    /* spp3eDiskRefreshReady */
    private void RefreshReady() => Ready = MotorSpeed == 100 && HasDisk;

    /* spp3eFdcSetMotor's part for the drive */
    public void SetMotor(bool on)
    {
        if (on != MotorOn)
        {
            MotorOn = on;
            _motorAcceleration = on ? (sbyte)1 : (sbyte)-1;
        }
        RefreshReady();
    }

    /* A frame at 1x: the motor takes 50 of them to its full speed, and as many to stop (spp3eDiskOnFrameCompleted) */
    public void StepMotor()
    {
        if (_motorAcceleration > 0)
        {
            if (MotorSpeed < 100)
            {
                MotorSpeed += 2;
            }
            else
            {
                _motorAcceleration = 0;
            }
        }
        else if (_motorAcceleration < 0)
        {
            if (MotorSpeed > 0)
            {
                MotorSpeed -= 2;
            }
            else
            {
                _motorAcceleration = 0;
            }
        }
        RefreshReady();
    }
}

/*
 * A track: its sectors are the table's entries from FirstSector on, in their physical order. The rest is
 * its header in the disk's file, kept for writing it back.
 */
internal struct DiskTrackEntry
{
    public bool Formatted;
    public ushort FirstSector;
    public byte SectorCount;
    public byte HeaderCylinder;
    public byte HeaderSide;
    public byte DataRate;
    public byte RecordingMode;
    public byte SizeCode;
    public byte Gap3;
    public byte Filler;
}

/*
 * A sector: its ID, the dump's status bytes, and Copies stored copies of Length bytes, from Offset on.
 * Dirty: the machine wrote it since the host last took the changes.
 */
internal struct DiskSectorEntry
{
    public byte C;
    public byte H;
    public byte R;
    public byte N;
    public byte St1;
    public byte St2;
    public byte Copies;
    public bool Dirty;
    public int Offset;
    public ushort Length;
}
