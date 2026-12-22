// Ported from the current Klive IDE's src/emu/machines/disk/blank-dsk.ts, commit 9189b86a72 (ZX
// Spectrum +2A/+3 plan, D1).

namespace Klive.Emulation.Media;

/// <summary>The types of a blank +3DOS disk.</summary>
public enum BlankDiskType
{
    /// <summary>40 tracks, one side, a standard DSK: the +3's own format, 173K free.</summary>
    SingleSided,

    /// <summary>40 tracks, two sides, a standard DSK: 353K free.</summary>
    DoubleSided,

    /// <summary>40 tracks, one side, an extended DSK: 173K free.</summary>
    SingleSidedExtended,

    /// <summary>40 tracks, two sides, an extended DSK: 353K free.</summary>
    DoubleSidedExtended,

    /// <summary>80 tracks, two sides, an extended DSK, for a 3.5" drive B: 706K free.</summary>
    DoubleSided80Extended,
}

/// <summary>
/// Makes blank +3DOS disks: nine sectors of 512 bytes a track, numbered 1 to 9 and filled with $E5,
/// which is an empty directory and free blocks.
/// </summary>
/// <remarks>
/// A single-sided disk needs nothing more: +3DOS takes a first sector full of $E5 as its own format.
/// The others carry a disk specification in the first sector's first ten bytes, as the +3's manual
/// gives it. The +3 boots a disk whose first sector sums to 3, so its byte 15 keeps the sum away
/// from 3.
/// </remarks>
public static class BlankDisk
{
    /*
     * The format; the sides (1: alternate, with $80 for 80 tracks); the tracks a side; the sectors a
     * track; log2(sector size) - 7; the reserved tracks; log2(block size) - 7; the directory's
     * blocks; the gaps for reading and writing, and for formatting.
     */
    private static readonly byte[] _spec40 = [0x03, 0x01, 0x28, 0x09, 0x02, 0x01, 0x03, 0x02, 0x2a, 0x52];
    private static readonly byte[] _spec80 = [0x03, 0x81, 0x50, 0x09, 0x02, 0x01, 0x04, 0x04, 0x2a, 0x52];

    /// <summary>A blank disk's DSK file.</summary>
    public static byte[] Create(BlankDiskType type, string creator = "Klive IDE")
    {
        var (format, cylinders, sides, spec) = type switch
        {
            BlankDiskType.SingleSided => (DiskFormat.Cpc, 40, 1, (byte[]?)null),
            BlankDiskType.DoubleSided => (DiskFormat.Cpc, 40, 2, _spec40),
            BlankDiskType.SingleSidedExtended => (DiskFormat.CpcExtended, 40, 1, null),
            BlankDiskType.DoubleSidedExtended => (DiskFormat.CpcExtended, 40, 2, _spec40),
            BlankDiskType.DoubleSided80Extended => (DiskFormat.CpcExtended, 80, 2, _spec80),
            _ => throw new ArgumentOutOfRangeException(nameof(type), type, "No such blank disk."),
        };
        return DskFile.Write(DiskBuilder.Build(cylinders, sides, Track, format, creator));

        TrackSpec Track(int cylinder, int side)
        {
            var sectors = DiskBuilder.Run(1, 9);
            if (spec is not null && cylinder == 0 && side == 0)
            {
                sectors[0] = sectors[0] with { Data = SpecSector(spec) };
            }
            return new TrackSpec(sectors);
        }
    }

    /* The first sector: the specification, six bytes of 0, then $E5 */
    private static byte[] SpecSector(byte[] spec)
    {
        var sector = new byte[512];
        Array.Fill(sector, (byte)0xe5);
        spec.CopyTo(sector, 0);
        sector.AsSpan(10, 6).Clear();
        if (sector.Sum(b => b) % 256 == 3)
        {
            sector[15] = 1;
        }
        return sector;
    }
}
