// Ported from the current Klive IDE's src/emu/machines/disk/disk-builder.ts, commit 9189b86a72 (ZX
// Spectrum +2A/+3 plan, D1).

namespace Klive.Emulation.Media;

/// <summary>A sector to build; what is <see langword="null"/> comes from its track.</summary>
internal sealed record SectorSpec(byte R)
{
    public byte? C { get; init; }

    public byte? H { get; init; }

    public byte? N { get; init; }

    public byte St1 { get; init; }

    public byte St2 { get; init; }

    /* The stored bytes, every copy of a weak sector back to back; the filler when null */
    public byte[]? Data { get; init; }
}

/// <summary>A track to build.</summary>
internal sealed record TrackSpec(params SectorSpec[] Sectors)
{
    public byte N { get; init; } = 2;

    public byte Gap3 { get; init; } = 0x4e;

    public byte Filler { get; init; } = 0xe5;
}

/// <summary>Builds a disk in code: the blank disks, and the tests' awkward ones.</summary>
internal static class DiskBuilder
{
    /// <summary>
    /// A disk whose tracks <paramref name="track"/> gives by cylinder and side, in the file's order;
    /// <see langword="null"/> is an unformatted one.
    /// </summary>
    public static DiskImage Build(
        int cylinders,
        int sides,
        Func<int, int, TrackSpec?> track,
        DiskFormat format = DiskFormat.CpcExtended,
        string creator = "",
        byte[]? trailer = null)
    {
        var tracks = new List<DiskTrack>();
        for (var cylinder = 0; cylinder < cylinders; cylinder++)
        {
            for (var side = 0; side < sides; side++)
            {
                tracks.Add(track(cylinder, side) is { } spec
                    ? BuildTrack(spec, cylinder, side)
                    : DskFile.Unformatted(cylinder, side));
            }
        }
        return new DiskImage
        {
            Format = format,
            Creator = creator,
            CylinderCount = cylinders,
            SideCount = sides,
            Tracks = tracks,
            Trailer = trailer ?? [],
        };
    }

    /// <summary><paramref name="count"/> sectors numbered from <paramref name="firstId"/>, in order.</summary>
    public static SectorSpec[] Run(int firstId, int count) =>
        [.. Enumerable.Range(firstId, count).Select(r => new SectorSpec((byte)r))];

    private static DiskTrack BuildTrack(TrackSpec spec, int cylinder, int side)
    {
        var sectors = new DiskSector[spec.Sectors.Length];
        for (var i = 0; i < sectors.Length; i++)
        {
            var sector = spec.Sectors[i];
            var n = sector.N ?? spec.N;
            var nominal = DskFile.NominalSectorLength(n);
            var data = sector.Data;
            if (data is null)
            {
                data = new byte[nominal];
                Array.Fill(data, spec.Filler);
            }
            sectors[i] = new DiskSector
            {
                C = sector.C ?? (byte)cylinder,
                H = sector.H ?? (byte)side,
                R = sector.R,
                N = n,
                St1 = sector.St1,
                St2 = sector.St2,
                Data = data,
                Copies = DskFile.CopiesOf(data.Length, nominal),
            };
        }
        return new DiskTrack
        {
            Cylinder = (byte)cylinder,
            Side = (byte)side,
            SizeCode = spec.N,
            Gap3 = spec.Gap3,
            Filler = spec.Filler,
            Sectors = sectors,
        };
    }
}
