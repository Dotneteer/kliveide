// Ported from the current Klive IDE's src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, D3, D6): the drive, its disk's track and sector tables
// (Spp3eDiskDrive, Spp3eDiskTrack, Spp3eDiskSector), and the upload, which is one Insert here.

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
    }

    /* The C core clears its whole 1 MB; what the disk did not use is clear already */
    private void Clear()
    {
        Array.Clear(_tracks);
        Array.Clear(_sectors, 0, _sectorsUsed);
        Array.Clear(_data, 0, _dataLength);
        _sectorsUsed = 0;
        _dataLength = 0;
    }

    /*
     * Puts a disk in the drive (spp3eDiskBeginUpload to spp3eDiskFinishUpload, and the host's
     * syncDiskMediaToWasmV2). The head stays where it is. A disk the tables do not hold is refused, and
     * the drive keeps the one in it.
     */
    public void Insert(DiskImage disk, bool writeProtected)
    {
        var dataLength = disk.Tracks.Sum(t => t.Sectors.Sum(s => (long)s.Data.Length));
        var sectorCount = disk.Tracks.Sum(t => t.Sectors.Count);
        if (disk.CylinderCount > MaxImageCylinders || dataLength > DataCapacity || sectorCount > SectorCapacity)
        {
            throw new DiskFormatException(
                DiskFormatError.TooLarge,
                $"The disk does not fit the drive: it has {disk.CylinderCount} cylinders, {sectorCount} sectors and {dataLength} bytes.");
        }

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

    /* spp3eDiskEject */
    public void Eject()
    {
        HasDisk = false;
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

    /* The motor takes 50 frames to its full speed, and as many to stop (spp3eDiskOnFrameCompleted) */
    public void OnFrameCompleted()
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

/* A track: its sectors are the table's entries from FirstSector on, in their physical order */
internal struct DiskTrackEntry
{
    public bool Formatted;
    public ushort FirstSector;
    public byte SectorCount;
}

/* A sector: its ID, the dump's status bytes, and Copies stored copies of Length bytes, from Offset on */
internal struct DiskSectorEntry
{
    public byte C;
    public byte H;
    public byte R;
    public byte N;
    public byte St1;
    public byte St2;
    public byte Copies;
    public int Offset;
    public ushort Length;
}
