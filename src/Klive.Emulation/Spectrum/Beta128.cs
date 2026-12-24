// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-beta128.c,
// commit 9189b86a72 (ZX Spectrum clones plan, D1). Its sources there are the FD179X data sheet and the
// Beta 128 documentation. The ROM's paging is the machine's, as in the C core. The disks are the host's
// Beta128Disks.ts there (D3).

using Klive.Emulation.Machines.Common;
using Klive.Emulation.Media;

namespace Klive.Emulation.Spectrum;

/// <summary>
/// The Beta 128 disk interface of the Pentagon and the Scorpion: a <see cref="Wd1793"/>, a system
/// register and two drives. It does not wire INTRQ to the Z80, so nothing outside its ports sees the
/// controller between two accesses.
/// </summary>
internal sealed class Beta128
{
    public const int DriveCount = 2;

    /* The system register (port $FF on write) */
    private const byte SystemDrive = 0x03;
    private const byte SystemReset = 0x04;
    private const byte SystemHlt = 0x08;
    private const byte SystemSide = 0x10;

    /* A TR-DOS disk: up to 86 cylinders, sixteen 256-byte sectors a track */
    public static readonly Wd1793Geometry Geometry = new(DriveCount, 86, 16, 256, 1, 384);

    private byte _systemRegister;

    /* The shape of each disk's file, and what the file has past the disk */
    private readonly (int Cylinders, int Sides)[] _fileShapes = new (int, int)[DriveCount];
    private readonly byte[][] _trailers = [[], []];

    public Beta128() => SetLines();

    /// <summary>The controller and its drives.</summary>
    public Wd1793 Controller { get; } = new(Geometry);

    /// <summary>The system register, as last written.</summary>
    public byte SystemRegister => _systemRegister;

    /// <summary>A machine's reset: the interface and the controller; the disks and the heads stay.</summary>
    public void Reset(long now, double tactsPerMillisecond)
    {
        Controller.SetTime(now, tactsPerMillisecond);
        _systemRegister = 0;
        SetLines();
        Controller.Restart();
    }

    /// <summary>Whether a port is the interface's: A0 to A4 are high, and A7 picks the system register.</summary>
    public static bool IsPort(int address) => (address & 0x1f) == 0x1f;

    /// <summary>Reads one of the interface's ports at a tact.</summary>
    public byte ReadPort(int address, long now, double tactsPerMillisecond)
    {
        Controller.SetTime(now, tactsPerMillisecond);
        if ((address & 0x80) != 0)
        {
            Controller.Advance();
            return (byte)((Controller.Intrq ? 0x80 : 0) | (Controller.Drq ? 0x40 : 0) | 0x3f);
        }
        return ((address >> 5) & 0x03) switch
        {
            0 => Controller.TakeStatus(),
            1 => Controller.Track,
            2 => Controller.Sector,
            _ => Controller.TakeData(),
        };
    }

    /// <summary>Writes one of the interface's ports at a tact.</summary>
    public void WritePort(int address, byte value, long now, double tactsPerMillisecond)
    {
        Controller.SetTime(now, tactsPerMillisecond);
        if ((address & 0x80) != 0)
        {
            Controller.Advance();
            var old = _systemRegister;
            _systemRegister = value;
            SetLines();
            if ((value & SystemReset) == 0)
            {
                /* Master reset held low */
                Controller.ResetController();
            }
            else if ((old & SystemReset) == 0)
            {
                /* Leaving reset runs a Restore */
                Controller.StartCommand(0x03);
            }
            return;
        }
        switch ((address >> 5) & 0x03)
        {
            case 0:
                Controller.Advance();
                Controller.StartCommand(value);
                break;
            case 1:
                Controller.WriteTrack(value);
                break;
            case 2:
                Controller.WriteSector(value);
                break;
            default:
                Controller.WriteData(value);
                break;
        }
    }

    // ------------------------------------------------------------------------------------------
    // The disks

    /// <summary>Puts a TR-DOS disk in a drive; a <see cref="DiskFormatException"/> for another one, and the drive keeps its own.</summary>
    public void InsertDisk(int drive, DiskImage disk, bool writeProtected)
    {
        TrdFile.CheckShape(disk);
        var data = new byte[disk.CylinderCount * 2 * TrdFile.TrackSize];
        for (var i = 0; i < disk.Tracks.Count; i++)
        {
            var track = (i / disk.SideCount * 2) + (i % disk.SideCount);
            foreach (var sector in disk.Tracks[i].Sectors)
            {
                sector.Data.CopyTo(data, (track * TrdFile.TrackSize) + ((sector.R - 1) * TrdFile.SectorSize));
            }
        }
        Controller.InsertDisk(drive, data, disk.CylinderCount, disk.SideCount, writeProtected);
        _fileShapes[drive] = (disk.CylinderCount, disk.SideCount);
        _trailers[drive] = disk.Trailer;
    }

    /// <summary>The disk in a drive as its file has to hold it; <see langword="null"/> for an empty drive.</summary>
    public DiskImage? GetDisk(int drive) => Controller.HasDisk(drive) ? ToDiskImage(drive, FileShape(drive)) : null;

    /// <summary>
    /// What was written on a drive's disk since the last call; <see langword="null"/> for nothing, which
    /// is one flag's check.
    /// </summary>
    /// <remarks>
    /// A TRD file is read by what its information sector says, and a FORMAT writes that sector: a disk
    /// of two sides becomes one of one side, or the other way. The file's tracks are then in other
    /// places, so that is a new layout, as more cylinders are. The C core's host patches the file by
    /// the shape it had when it was opened, and it reads back wrong.
    /// </remarks>
    public DiskChanges? TakeChanges(int drive)
    {
        if (!Controller.WasWritten(drive))
        {
            return null;
        }
        var shape = FileShape(drive);
        if (shape != _fileShapes[drive])
        {
            _fileShapes[drive] = shape;
            Controller.ForgetWritten(drive);
            return DiskChanges.OfNewLayout(ToDiskImage(drive, shape));
        }
        var sectors = new List<DiskSectorChange>();
        for (var index = 0; index < shape.Cylinders * 2 * TrdFile.SectorsPerTrack; index++)
        {
            var track = index / TrdFile.SectorsPerTrack;
            // A side the file has no place for: its disk says it has one.
            if (Controller.WasSectorWritten(drive, index) && track % 2 < shape.Sides)
            {
                sectors.Add(new DiskSectorChange(
                    (track / 2 * shape.Sides) + (track % 2), index % TrdFile.SectorsPerTrack, SectorData(drive, index)));
            }
        }
        Controller.ForgetWritten(drive);
        return sectors.Count == 0 ? null : DiskChanges.OfSectors(sectors);
    }

    private (int Cylinders, int Sides) FileShape(int drive) =>
        (Controller.Cylinders(drive), TrdFile.SidesOf(Controller.DiskData(drive)[..TrdFile.TrackSize]));

    private DiskImage ToDiskImage(int drive, (int Cylinders, int Sides) shape)
    {
        var tracks = new DiskTrack[shape.Cylinders * shape.Sides];
        for (var i = 0; i < tracks.Length; i++)
        {
            var track = (i / shape.Sides * 2) + (i % shape.Sides);
            tracks[i] = TrdFile.Track(
                i, shape.Sides, sector => SectorData(drive, (track * TrdFile.SectorsPerTrack) + sector - 1));
        }
        return new DiskImage
        {
            Format = DiskFormat.Trd,
            CylinderCount = shape.Cylinders,
            SideCount = shape.Sides,
            Tracks = tracks,
            Trailer = _trailers[drive],
        };
    }

    private byte[] SectorData(int drive, int index) =>
        Controller.DiskData(drive).Slice(index * TrdFile.SectorSize, TrdFile.SectorSize).ToArray();

    /*
     * What the controller reads of the system register. The side bit is inverted: TR-DOS 5.03 selects
     * side 0 with it set (BETA128_SIDE1_WHEN_BIT_CLEAR).
     */
    private void SetLines()
    {
        Controller.DriveIndex = _systemRegister & SystemDrive;
        Controller.Side = (_systemRegister & SystemSide) != 0 ? 0 : 1;
        Controller.ResetReleased = (_systemRegister & SystemReset) != 0;
        Controller.HeadLoadTiming = (_systemRegister & SystemHlt) != 0;
    }
}
