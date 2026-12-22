// Ported from the current Klive IDE's src/emu/machines/disk/ (disk-readers.ts, disk-writer.ts), commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, D1).

using System.Text;

namespace Klive.Emulation.Media;

/// <summary>
/// Reads and writes the CPC DSK disk images, standard and extended, which the +3 uses too.
/// </summary>
/// <remarks>
/// <para>
/// A file starts with a 256-byte Disk-Info block: the signature, the creator, the tracks and sides,
/// then the size of every track's block (standard), or a table of each track's size in 256 bytes
/// (extended), where 0 is an unformatted track.
/// </para>
/// <para>
/// A track's block starts with its Track-Info: the signature, the cylinder and side, the size code,
/// the number of sectors, the gap and the filler, then eight bytes a sector: its ID, its two status
/// bytes and, in the extended format, the length stored. The sectors' bytes follow in that order,
/// from the next 256-byte boundary. An extended sector that stores a multiple of its size holds that
/// many copies: it is weak.
/// </para>
/// </remarks>
public static class DskFile
{
    private const int DiskInfoSize = 0x100;
    private const int TrackHeaderSize = 0x18;
    private const int SectorInfoSize = 8;
    private const int MaxTrackEntries = 204;
    private const int CreatorOffset = 0x22;
    private const int CreatorLength = 14;
    private const int TrackSizeTable = 0x34;

    private static ReadOnlySpan<byte> StandardSignature => "MV - CPCEMU Disk-File\r\nDisk-Info\r\n"u8;

    private static ReadOnlySpan<byte> ExtendedSignature => "EXTENDED CPC DSK File\r\nDisk-Info\r\n"u8;

    private static ReadOnlySpan<byte> TrackSignature => "Track-Info\r\n"u8;

    /* The signatures are told apart by their first bytes, as every reader of the format does */
    private static ReadOnlySpan<byte> StandardPrefix => "MV - CPC"u8;

    private static ReadOnlySpan<byte> ExtendedPrefix => "EXTENDED CPC"u8;

    private static ReadOnlySpan<byte> DiskInfoSuffix => "Disk-Info\r\n"u8;

    /// <summary>
    /// The bytes a sector of a size code holds. A code above 7 is taken as 7's 16K, the most the
    /// controller transfers in one go.
    /// </summary>
    public static int NominalSectorLength(int sizeCode) => 0x80 << Math.Min(sizeCode & 0xff, 7);

    /// <summary>Reads a DSK file's bytes; one that cannot be read throws <see cref="DiskFormatException"/>.</summary>
    public static DiskImage Read(ReadOnlySpan<byte> contents)
    {
        var standard = contents.StartsWith(StandardPrefix);
        var extended = contents.StartsWith(ExtendedPrefix);
        if (!standard && !extended)
        {
            throw new DiskFormatException(DiskFormatError.NotDsk, "The file is not a DSK disk image.");
        }
        if (contents.Length < DiskInfoSize)
        {
            throw Truncated(DiskInfoSize, contents.Length);
        }
        if (!contents[0x17..].StartsWith(DiskInfoSuffix))
        {
            throw new DiskFormatException(DiskFormatError.BadHeader, "The disk image's header is damaged.");
        }

        var creator = new StringBuilder();
        foreach (var ch in contents.Slice(CreatorOffset, CreatorLength))
        {
            if (ch != 0)
            {
                creator.Append((char)ch);
            }
        }
        int cylinders = contents[0x30];
        int sides = contents[0x31];
        if (sides is < 1 or > 2)
        {
            throw new DiskFormatException(DiskFormatError.BadSides, $"The disk image has {sides} sides; a disk has one or two.");
        }
        var entries = cylinders * sides;
        if (cylinders == 0 || (extended && entries > MaxTrackEntries))
        {
            throw new DiskFormatException(
                DiskFormatError.BadTracks, $"The disk image declares {cylinders} tracks per side, which the format cannot hold.");
        }

        var standardTrackSize = extended ? 0 : contents[0x32] | (contents[0x33] << 8);
        var tracks = new DiskTrack[entries];
        var trackStart = DiskInfoSize;
        for (var index = 0; index < entries; index++)
        {
            var trackSize = extended ? contents[TrackSizeTable + index] << 8 : standardTrackSize;
            var (cylinder, side) = (index / sides, index % sides);
            if (trackSize == 0)
            {
                // An unformatted track takes no room in the file.
                tracks[index] = Unformatted(cylinder, side);
                continue;
            }
            if (trackStart + TrackHeaderSize > contents.Length)
            {
                throw Truncated(trackStart + trackSize, contents.Length);
            }
            if (!contents[trackStart..].StartsWith(TrackSignature))
            {
                throw new DiskFormatException(
                    DiskFormatError.MissingTrackInfo,
                    $"Track {cylinder} on side {side} has no Track-Info block (at offset {trackStart}).");
            }
            tracks[index] = ReadTrack(contents, trackStart, trackSize, index, extended);
            trackStart += trackSize;
        }

        return new DiskImage
        {
            Format = extended ? DiskFormat.CpcExtended : DiskFormat.Cpc,
            Creator = creator.ToString(),
            CylinderCount = cylinders,
            SideCount = sides,
            Tracks = tracks,
            StandardTrackSize = standardTrackSize,
            // The extended format's Offset-Info, or padding.
            Trailer = trackStart < contents.Length ? contents[trackStart..].ToArray() : [],
        };
    }

    /// <summary>
    /// Writes a disk as a DSK file of its <see cref="DiskImage.Format"/>, and sets each sector's
    /// <see cref="DiskSector.DataPosition"/> to its place in it. The extended format holds any disk;
    /// the standard one, only what <see cref="CanWriteStandard"/> says.
    /// </summary>
    public static byte[] Write(DiskImage disk)
    {
        ArgumentNullException.ThrowIfNull(disk);
        var extended = disk.Format == DiskFormat.CpcExtended;
        var entries = disk.CylinderCount * disk.SideCount;
        if (disk.SideCount is < 1 or > 2)
        {
            throw new DiskFormatException(DiskFormatError.BadSides, $"A disk has one or two sides, not {disk.SideCount}.");
        }
        if (disk.Tracks.Count != entries || disk.CylinderCount is 0 or > 0xff)
        {
            throw new DiskFormatException(
                DiskFormatError.BadTracks,
                $"The disk has {disk.Tracks.Count} tracks for {disk.CylinderCount} cylinders on {disk.SideCount} sides.");
        }
        if (extended && entries > MaxTrackEntries)
        {
            throw new DiskFormatException(DiskFormatError.BadTracks, $"An extended DSK holds at most {MaxTrackEntries} tracks.");
        }

        var standardTrackSize = extended ? 0 : StandardTrackSize(disk);
        var sizes = new int[entries];
        var total = DiskInfoSize + disk.Trailer.Length;
        for (var i = 0; i < entries; i++)
        {
            sizes[i] = extended ? TrackBlockLength(disk.Tracks[i], extended: true) : standardTrackSize;
            // The table has one byte for a track, its size in 256 bytes.
            if (extended && sizes[i] > 0xff00)
            {
                throw new DiskFormatException(DiskFormatError.TooLarge, "An extended DSK track cannot exceed 65,280 bytes.");
            }
            total += sizes[i];
        }

        var contents = new byte[total];
        (extended ? ExtendedSignature : StandardSignature).CopyTo(contents);
        for (var i = 0; i < CreatorLength && i < disk.Creator.Length; i++)
        {
            contents[CreatorOffset + i] = (byte)disk.Creator[i];
        }
        contents[0x30] = (byte)disk.CylinderCount;
        contents[0x31] = (byte)disk.SideCount;
        if (extended)
        {
            for (var i = 0; i < entries; i++)
            {
                contents[TrackSizeTable + i] = (byte)(sizes[i] >> 8);
            }
        }
        else
        {
            contents[0x32] = (byte)standardTrackSize;
            contents[0x33] = (byte)(standardTrackSize >> 8);
        }

        var trackStart = DiskInfoSize;
        for (var i = 0; i < entries; i++)
        {
            if (!disk.Tracks[i].IsUnformatted)
            {
                WriteTrack(contents, trackStart, disk.Tracks[i], extended);
            }
            trackStart += sizes[i];
        }
        disk.Trailer.CopyTo(contents, trackStart);
        return contents;
    }

    /// <summary>Whether the disk fits a standard DSK: no track is unformatted, and a track's sectors are all as long.</summary>
    public static bool CanWriteStandard(DiskImage disk)
    {
        ArgumentNullException.ThrowIfNull(disk);
        return StandardProblem(disk) is null;
    }

    /// <summary>An unformatted track.</summary>
    internal static DiskTrack Unformatted(int cylinder, int side) =>
        new() { IsUnformatted = true, Cylinder = (byte)cylinder, Side = (byte)side };

    private static DiskTrack ReadTrack(ReadOnlySpan<byte> contents, int trackStart, int trackSize, int trackIndex, bool extended)
    {
        var header = contents.Slice(trackStart, TrackHeaderSize);
        var sizeCode = header[0x14];
        int sectorCount = header[0x15];
        var dataStart = TrackDataOffset(sectorCount);
        if (dataStart > trackSize && sectorCount > 0)
        {
            throw new DiskFormatException(
                DiskFormatError.BadTrack, $"Track {trackIndex} lists {sectorCount} sectors, more than its block can hold.");
        }

        // A standard image stores every sector at the track's size; sectors that do not fit (one of
        // size code 6 in a 6K track, for example) share the block.
        var standardLength = NominalSectorLength(sizeCode);
        if (!extended && sectorCount > 0)
        {
            standardLength = Math.Min(standardLength, (trackSize - dataStart) / sectorCount);
        }

        var sectors = new DiskSector[sectorCount];
        var dataPosition = trackStart + dataStart;
        for (var i = 0; i < sectorCount; i++)
        {
            var infoStart = trackStart + TrackHeaderSize + (i * SectorInfoSize);
            if (infoStart + SectorInfoSize > contents.Length)
            {
                throw Truncated(dataPosition, contents.Length);
            }
            var info = contents.Slice(infoStart, SectorInfoSize);
            var n = info[3];
            var length = extended ? info[6] | (info[7] << 8) : standardLength;
            if (dataPosition + length > contents.Length)
            {
                throw Truncated(dataPosition + length, contents.Length);
            }
            var nominal = NominalSectorLength(n);
            sectors[i] = new DiskSector
            {
                C = info[0],
                H = info[1],
                R = info[2],
                N = n,
                St1 = info[4],
                St2 = info[5],
                Data = contents.Slice(dataPosition, length).ToArray(),
                Copies = extended && n <= 7 ? CopiesOf(length, nominal) : 1,
                DataPosition = dataPosition,
            };
            dataPosition += length;
        }
        if (dataPosition > trackStart + trackSize)
        {
            throw new DiskFormatException(DiskFormatError.BadTrack, $"The sectors of track {trackIndex} overflow its block.");
        }

        return new DiskTrack
        {
            Cylinder = header[0x10],
            Side = header[0x11],
            DataRate = header[0x12],
            RecordingMode = header[0x13],
            SizeCode = sizeCode,
            Gap3 = header[0x16],
            Filler = header[0x17],
            Sectors = sectors,
        };
    }

    /// <summary>How many copies of a sector of <paramref name="nominal"/> bytes the stored bytes are.</summary>
    internal static int CopiesOf(int length, int nominal) => length > nominal && length % nominal == 0 ? length / nominal : 1;

    private static void WriteTrack(byte[] contents, int trackStart, DiskTrack track, bool extended)
    {
        var header = contents.AsSpan(trackStart);
        TrackSignature.CopyTo(header);
        header[0x10] = track.Cylinder;
        header[0x11] = track.Side;
        header[0x12] = track.DataRate;
        header[0x13] = track.RecordingMode;
        header[0x14] = track.SizeCode;
        header[0x15] = (byte)track.Sectors.Count;
        header[0x16] = track.Gap3;
        header[0x17] = track.Filler;

        var dataPosition = trackStart + TrackDataOffset(track.Sectors.Count);
        for (var i = 0; i < track.Sectors.Count; i++)
        {
            var sector = track.Sectors[i];
            var info = header.Slice(TrackHeaderSize + (i * SectorInfoSize), SectorInfoSize);
            info[0] = sector.C;
            info[1] = sector.H;
            info[2] = sector.R;
            info[3] = sector.N;
            info[4] = sector.St1;
            info[5] = sector.St2;
            if (extended)
            {
                info[6] = (byte)sector.Data.Length;
                info[7] = (byte)(sector.Data.Length >> 8);
            }
            sector.Data.CopyTo(contents, dataPosition);
            sector.DataPosition = dataPosition;
            dataPosition += sector.Data.Length;
        }
    }

    /* The size of a standard image's every track: the one it was read with, or what the longest needs */
    private static int StandardTrackSize(DiskImage disk)
    {
        if (StandardProblem(disk) is { } problem)
        {
            throw new DiskFormatException(DiskFormatError.BadTrack, $"The disk cannot be written as a standard DSK: {problem}");
        }
        var size = Math.Max(disk.StandardTrackSize, disk.Tracks.Max(t => TrackBlockLength(t, extended: false)));
        return size <= 0xffff
            ? size
            : throw new DiskFormatException(DiskFormatError.TooLarge, "A standard DSK track cannot exceed 65,535 bytes.");
    }

    /* Why a disk does not fit the standard format, or null when it does */
    private static string? StandardProblem(DiskImage disk)
    {
        for (var i = 0; i < disk.Tracks.Count; i++)
        {
            var track = disk.Tracks[i];
            if (track.IsUnformatted)
            {
                return $"track {i} is unformatted.";
            }
            foreach (var sector in track.Sectors)
            {
                if (sector.Data.Length != track.Sectors[0].Data.Length)
                {
                    return $"track {i} has a sector of {sector.Data.Length} bytes instead of {track.Sectors[0].Data.Length}.";
                }
            }
        }
        return null;
    }

    /* The bytes a track's block takes in the file; an extended one ends on a 256-byte boundary */
    private static int TrackBlockLength(DiskTrack track, bool extended)
    {
        if (track.IsUnformatted)
        {
            return 0;
        }
        var length = TrackDataOffset(track.Sectors.Count) + track.Sectors.Sum(s => s.Data.Length);
        return extended ? RoundUp(length) : length;
    }

    /* Where a track's sectors start in its block: 256, unless more than 29 sectors push them on */
    private static int TrackDataOffset(int sectorCount) =>
        Math.Max(0x100, RoundUp(TrackHeaderSize + (sectorCount * SectorInfoSize)));

    private static int RoundUp(int length) => (length + 0xff) & ~0xff;

    private static DiskFormatException Truncated(int needed, int length) =>
        new(DiskFormatError.Truncated, $"The disk image is cut short: its contents need {needed} bytes, the file has {length}.");
}
