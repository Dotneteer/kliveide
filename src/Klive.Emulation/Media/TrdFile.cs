// Ported from the current Klive IDE's src/emu/machines/disk/trd/trdImage.ts and the TR-DOS part of its
// disk-changes.ts, commit 9189b86a72 (ZX Spectrum clones plan, D3). Its sources for the layout are
// Kaitai Struct's tr_dos_image.ksy (CC0) and the Sinclair Wiki.

using System.Text;

namespace Klive.Emulation.Media;

/// <summary>
/// Reads and writes TR-DOS disk images, <c>.trd</c> files, and makes blank ones.
/// </summary>
/// <remarks>
/// <para>
/// A file has no header: it is the disk's tracks of sixteen 256-byte sectors, the sides taking turns
/// on a double-sided disk. Sectors 1 to 8 of the first track are the catalogue, 128 entries of 16
/// bytes, and sector 9 is the disk's information, with its type: 40 or 80 tracks, one or two sides.
/// </para>
/// <para>
/// So a file's shape is known only by its information sector, which a machine's FORMAT writes too.
/// Without one it is taken as double-sided. A file may end before the disk does: the tracks left out
/// are empty.
/// </para>
/// </remarks>
public static class TrdFile
{
    /// <summary>The most cylinders a drive reaches, and a file can fill.</summary>
    public const int MaxCylinders = 86;

    internal const int SectorSize = 256;
    internal const int SectorsPerTrack = 16;
    internal const int TrackSize = SectorSize * SectorsPerTrack;
    internal const byte SizeCode = 1;

    private const int InfoOffset = 8 * SectorSize;
    private const int FirstFreeSectorOffset = InfoOffset + 0xe1;
    private const int FirstFreeTrackOffset = InfoOffset + 0xe2;
    private const int DiskTypeOffset = InfoOffset + 0xe3;
    private const int FileCountOffset = InfoOffset + 0xe4;
    private const int FreeSectorsOffset = InfoOffset + 0xe5;
    private const int IdOffset = InfoOffset + 0xe7;
    private const int PasswordOffset = InfoOffset + 0xea;
    private const int DeletedFilesOffset = InfoOffset + 0xf4;
    private const int LabelOffset = InfoOffset + 0xf5;
    private const int LabelLength = 8;
    private const byte TrDosId = 0x10;

    private const int MaxFiles = 128;
    private const int EntrySize = 16;
    private const int NameLength = 8;

    /// <summary>
    /// Reads a TRD file's bytes. Nothing in a file says it is one, so only an empty file is a
    /// <see cref="DiskFormatException"/>. What a drive cannot reach is the disk's <see cref="DiskImage.Trailer"/>.
    /// </summary>
    public static DiskImage Read(ReadOnlySpan<byte> contents)
    {
        if (contents.IsEmpty)
        {
            throw new DiskFormatException(DiskFormatError.Truncated, "The TR-DOS disk image is empty.");
        }
        var (cylinders, sides) = Geometry(contents);
        var tracks = new DiskTrack[cylinders * sides];
        for (var i = 0; i < tracks.Length; i++)
        {
            tracks[i] = Track(i, sides, _ => new byte[SectorSize]);
            foreach (var sector in tracks[i].Sectors)
            {
                if (sector.DataPosition < contents.Length)
                {
                    var stored = contents[sector.DataPosition..];
                    stored[..Math.Min(SectorSize, stored.Length)].CopyTo(sector.Data);
                }
            }
        }
        return new DiskImage
        {
            Format = DiskFormat.Trd,
            CylinderCount = cylinders,
            SideCount = sides,
            Tracks = tracks,
            Trailer = contents.Length > tracks.Length * TrackSize ? contents[(tracks.Length * TrackSize)..].ToArray() : [],
        };
    }

    /// <summary>
    /// Writes a TR-DOS disk's file. A disk of another shape than tracks of sixteen 256-byte sectors is
    /// a <see cref="DiskFormatException"/>.
    /// </summary>
    public static byte[] Write(DiskImage disk)
    {
        ArgumentNullException.ThrowIfNull(disk);
        CheckShape(disk);
        var length = disk.Tracks.Count * TrackSize;
        var contents = new byte[length + disk.Trailer.Length];
        for (var i = 0; i < disk.Tracks.Count; i++)
        {
            foreach (var sector in disk.Tracks[i].Sectors)
            {
                sector.DataPosition = (i * TrackSize) + ((sector.R - 1) * SectorSize);
                sector.Data.CopyTo(contents, sector.DataPosition);
            }
        }
        disk.Trailer.CopyTo(contents, length);
        return contents;
    }

    /// <summary>A blank disk's file, as TR-DOS formats one: 40 or 80 cylinders, one or two sides.</summary>
    /// <param name="cylinders">40 or 80.</param>
    /// <param name="sides">1 or 2.</param>
    /// <param name="label">The disk's name; TR-DOS keeps 8 characters.</param>
    public static byte[] CreateBlank(int cylinders, int sides, string label = "")
    {
        ArgumentNullException.ThrowIfNull(label);
        if (cylinders is not (40 or 80))
        {
            throw new ArgumentOutOfRangeException(nameof(cylinders), cylinders, "A TR-DOS disk has 40 or 80 cylinders.");
        }
        if (sides is not (1 or 2))
        {
            throw new ArgumentOutOfRangeException(nameof(sides), sides, "A disk has 1 or 2 sides.");
        }
        var contents = new byte[cylinders * sides * TrackSize];
        /* The first track holds the catalogue: files start on the second */
        contents[FirstFreeTrackOffset] = 1;
        contents[DiskTypeOffset] = (cylinders, sides) switch
        {
            (80, 2) => 0x16,
            (40, 2) => 0x17,
            (80, 1) => 0x18,
            _ => 0x19,
        };
        SetWord(contents, FreeSectorsOffset, ((cylinders * sides) - 1) * SectorsPerTrack);
        contents[IdOffset] = TrDosId;
        WriteName(contents.AsSpan(PasswordOffset, 9), "");
        WriteName(contents.AsSpan(LabelOffset, LabelLength), label);
        return contents;
    }

    /*
     * A file's shape: its information sector's, with more cylinders if the file has them, else by its
     * size, double-sided. A longer file than a drive reaches is cut (trdGeometry).
     */
    internal static (int Cylinders, int Sides) Geometry(ReadOnlySpan<byte> contents)
    {
        var (cylinders, sides) = InfoGeometry(contents) ?? (1, 2);
        var sizeCylinders = (contents.Length + (TrackSize * sides) - 1) / (TrackSize * sides);
        return (Math.Min(MaxCylinders, Math.Max(cylinders, sizeCylinders)), sides);
    }

    /// <summary>The sides a file that starts with these bytes is read with; a track is enough.</summary>
    internal static int SidesOf(ReadOnlySpan<byte> contents) => InfoGeometry(contents)?.Sides ?? 2;

    private static (int Cylinders, int Sides)? InfoGeometry(ReadOnlySpan<byte> contents)
    {
        if (contents.Length <= IdOffset || contents[IdOffset] != TrDosId)
        {
            return null;
        }
        return contents[DiskTypeOffset] switch
        {
            0x16 => (80, 2),
            0x17 => (40, 2),
            0x18 => (80, 1),
            0x19 => (40, 1),
            _ => null,
        };
    }

    /// <summary>A track of a disk with this many sides, at its place in the file; <paramref name="data"/> gives a sector's bytes by its number.</summary>
    internal static DiskTrack Track(int index, int sides, Func<int, byte[]> data)
    {
        var cylinder = (byte)(index / sides);
        var side = (byte)(index % sides);
        var sectors = new DiskSector[SectorsPerTrack];
        for (var i = 0; i < sectors.Length; i++)
        {
            sectors[i] = new DiskSector
            {
                C = cylinder,
                H = side,
                R = (byte)(i + 1),
                N = SizeCode,
                Data = data(i + 1),
                DataPosition = (index * TrackSize) + (i * SectorSize),
            };
        }
        return new DiskTrack { Cylinder = cylinder, Side = side, SizeCode = SizeCode, Sectors = sectors };
    }

    /// <summary>Checks that a disk is one a TR-DOS drive holds; a <see cref="DiskFormatException"/> if not.</summary>
    internal static void CheckShape(DiskImage disk)
    {
        if (disk.Format != DiskFormat.Trd)
        {
            throw new DiskFormatException(DiskFormatError.OtherSystem, "The disk is not a TR-DOS disk.");
        }
        if (disk.CylinderCount is < 1 or > MaxCylinders)
        {
            throw new DiskFormatException(
                DiskFormatError.TooLarge, $"A TR-DOS disk has up to {MaxCylinders} cylinders, not {disk.CylinderCount}.");
        }
        if (disk.SideCount is not (1 or 2))
        {
            throw new DiskFormatException(DiskFormatError.BadSides, $"A disk has 1 or 2 sides, not {disk.SideCount}.");
        }
        if (disk.Tracks.Count != disk.CylinderCount * disk.SideCount || !disk.Tracks.All(IsTrDosTrack))
        {
            throw new DiskFormatException(
                DiskFormatError.BadTrack, "A TR-DOS disk's tracks have sixteen sectors of 256 bytes, numbered from 1.");
        }
    }

    private static bool IsTrDosTrack(DiskTrack track)
    {
        if (track.Sectors.Count != SectorsPerTrack)
        {
            return false;
        }
        for (var i = 0; i < track.Sectors.Count; i++)
        {
            if (track.Sectors[i].R != i + 1 || track.Sectors[i].Data.Length != SectorSize)
            {
                return false;
            }
        }
        return true;
    }

    // ------------------------------------------------------------------------------------------
    // The catalogue

    /// <summary>What the information sector of a file says.</summary>
    internal static TrdInfo ReadInfo(ReadOnlySpan<byte> contents) => new(
        contents[FirstFreeSectorOffset], contents[FirstFreeTrackOffset], contents[DiskTypeOffset], contents[FileCountOffset],
        Word(contents, FreeSectorsOffset), contents[DeletedFilesOffset], ReadName(contents.Slice(LabelOffset, LabelLength)),
        contents[IdOffset] == TrDosId);

    /// <summary>The files of a disk up to the catalogue's end, the deleted ones too.</summary>
    internal static List<TrdEntry> ReadCatalogue(ReadOnlySpan<byte> contents)
    {
        var files = new List<TrdEntry>();
        for (var at = 0; at < MaxFiles * EntrySize && contents[at] != 0; at += EntrySize)
        {
            files.Add(new TrdEntry(
                ReadName(contents.Slice(at, NameLength)), (char)contents[at + 8], Word(contents, at + 9), Word(contents, at + 11),
                contents[at + 13], contents[at + 14], contents[at + 15], contents[at] == 1));
        }
        return files;
    }

    /// <summary>A file's sectors.</summary>
    internal static ReadOnlySpan<byte> ReadFileData(ReadOnlySpan<byte> contents, TrdEntry file) =>
        contents.Slice(((file.FirstTrack * SectorsPerTrack) + file.FirstSector) * SectorSize, file.Sectors * SectorSize);

    /// <summary>
    /// Adds a file to a disk after its last one, as TR-DOS's SAVE does: the catalogue's entry, the data
    /// from the first free sector on, and the counters. A full disk or catalogue is a <see cref="DiskFormatException"/>.
    /// </summary>
    /// <param name="contents">The disk's file, which changes.</param>
    /// <param name="header">The entry's first 13 bytes: the name, the type and the two parameters.</param>
    /// <param name="data">The file's bytes.</param>
    internal static void AddFile(Span<byte> contents, ReadOnlySpan<byte> header, ReadOnlySpan<byte> data)
    {
        var info = ReadInfo(contents);
        var at = ReadCatalogue(contents).Count * EntrySize;
        if (at >= MaxFiles * EntrySize)
        {
            throw new DiskFormatException(DiskFormatError.TooLarge, "The TR-DOS disk's catalogue is full.");
        }
        var sectors = (data.Length + SectorSize - 1) / SectorSize;
        if (sectors > info.FreeSectors || sectors > 0xff)
        {
            throw new DiskFormatException(DiskFormatError.TooLarge, "The file does not fit the TR-DOS disk.");
        }
        header[..13].CopyTo(contents[at..]);
        contents[at + 13] = (byte)sectors;
        contents[at + 14] = info.FirstFreeSector;
        contents[at + 15] = info.FirstFreeTrack;
        var start = (info.FirstFreeTrack * SectorsPerTrack) + info.FirstFreeSector;
        data.CopyTo(contents[(start * SectorSize)..]);
        var next = start + sectors;
        contents[FirstFreeSectorOffset] = (byte)(next % SectorsPerTrack);
        contents[FirstFreeTrackOffset] = (byte)(next / SectorsPerTrack);
        contents[FileCountOffset]++;
        SetWord(contents, FreeSectorsOffset, info.FreeSectors - sectors);
    }

    internal static void WriteName(Span<byte> target, string name)
    {
        target.Fill((byte)' ');
        for (var i = 0; i < Math.Min(target.Length, name.Length); i++)
        {
            target[i] = (byte)name[i];
        }
    }

    private static string ReadName(ReadOnlySpan<byte> bytes) => Encoding.Latin1.GetString(bytes).TrimEnd();

    private static int Word(ReadOnlySpan<byte> bytes, int offset) => bytes[offset] | (bytes[offset + 1] << 8);

    private static void SetWord(Span<byte> bytes, int offset, int value)
    {
        bytes[offset] = (byte)value;
        bytes[offset + 1] = (byte)(value >> 8);
    }
}

/// <summary>The information sector of a TR-DOS disk.</summary>
internal sealed record TrdInfo(
    byte FirstFreeSector, byte FirstFreeTrack, byte DiskType, byte FileCount, int FreeSectors, byte DeletedFiles, string Label, bool IsTrDos);

/// <summary>
/// A file in a TR-DOS catalogue. The type is B for BASIC, C for code, D for an array, # for a stream. The
/// parameters are a code file's address and length, or a BASIC program's length with and without its
/// variables.
/// </summary>
internal sealed record TrdEntry(
    string Name, char Type, int Parameter1, int Parameter2, byte Sectors, byte FirstSector, byte FirstTrack, bool Deleted);
