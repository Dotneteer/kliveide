// Ported from the current Klive IDE's test/disk/dskCorpus.ts, commit 9189b86a72 (ZX Spectrum +2A/+3
// plan, Q3): awkward disks made in code, so no third-party image is needed. Every sector's bytes say
// where they belong (Pattern), so one read, written or loaded to the wrong place shows.

using Klive.Emulation.Media;

namespace Klive.Emulation.Tests.Media;

internal static class DskCorpus
{
    private static readonly SectorSpec[] _run = DiskBuilder.Run(1, 9);

    /// <summary>The disks by name; each call makes a new one.</summary>
    public static IReadOnlyDictionary<string, Func<DiskImage>> Disks { get; } = new Dictionary<string, Func<DiskImage>>
    {
        // The +3's format: 40 tracks, one side, 9 x 512, R = 1..9; then the same in a standard DSK
        ["plus3-format0"] = () => DiskBuilder.Build(40, 1, Format0),
        ["plus3-format0-standard"] = () => DiskBuilder.Build(40, 1, Format0, DiskFormat.Cpc),
        // The CPC's data and system formats: R = $C1..$C9 and $41..$49
        ["cpc-data"] = () => DiskBuilder.Build(40, 1, (c, h) => new(Patterned(c, h, DiskBuilder.Run(0xc1, 9)))),
        ["cpc-system"] = () => DiskBuilder.Build(40, 1, (c, h) => new(Patterned(c, h, DiskBuilder.Run(0x41, 9)))),
        // A 720K disk for drive B
        ["ds80"] = () => DiskBuilder.Build(80, 2, Format0),
        // The sectors in a skewed physical order
        ["interleaved"] = () => DiskBuilder.Build(40, 1, (c, h) =>
            new([.. new[] { 1, 6, 2, 7, 3, 8, 4, 9, 5 }.Select(r => Patterned(c, h, r))])),
        // Track 1 mixes 256, 512, 1024 and 128-byte sectors
        ["mixed-sizes"] = () => DiskBuilder.Build(40, 1, (c, h) => c == 1
            ? new(Patterned(c, h, 1, 1), Patterned(c, h, 2, 2), Patterned(c, h, 3, 3), Patterned(c, h, 4, 0))
            : Format0(c, h)),
        // One 6K sector a track (N = 6, stored as $1800 bytes), in a standard DSK
        ["big-sector"] = () => DiskBuilder.Build(3, 1, (c, h) =>
            new(new SectorSpec(1) { N = 6, Data = Pattern(c, h, 1, 0x1800) }) { N = 6 }, DiskFormat.Cpc),
        // A 512-byte sector that stores only 256 bytes (an incomplete read when dumped)
        ["short-sector"] = () => DiskBuilder.Build(40, 1, (c, h) =>
            With(c, h, 3, 5, s => s with { Data = Pattern(c, h, 5, 256) })),
        // Track 4's sector 2 stores two copies, its sector 3 three
        ["weak-sectors"] = () => DiskBuilder.Build(40, 1, (c, h) => new([.. _run.Select(s => c == 4 && s.R is 2 or 3
            ? new SectorSpec(s.R) { N = 2, Data = Weak(c, h, s.R, s.R), St1 = 0x20, St2 = 0x20 }
            : Patterned(c, h, s.R))])),
        // Track 5 has two sectors with R = 3 (a protection trick)
        ["duplicate-ids"] = () => DiskBuilder.Build(40, 1, (c, h) => c == 5
            ? new([.. new[] { 1, 2, 3, 3, 4 }.Select((r, i) =>
                new SectorSpec((byte)r) { N = 2, Data = Pattern(c, h, r, 512, i == 3 ? 1 : 0) })])
            : Format0(c, h)),
        // Track 6: a deleted-data sector (ST2 bit 6) and a data CRC error (ST1 bit 5, ST2 bit 5)
        ["status-bytes"] = () => DiskBuilder.Build(40, 1, (c, h) => c == 6
            ? new([.. _run.Select(s => Patterned(c, h, s.R) with
            {
                St1 = (byte)(s.R == 7 ? 0x20 : 0),
                St2 = (byte)(s.R == 4 ? 0x40 : s.R == 7 ? 0x20 : 0),
            })])
            : Format0(c, h)),
        // Tracks 38 and 39 unformatted
        ["unformatted-tracks"] = () => DiskBuilder.Build(40, 1, (c, h) => c >= 38 ? null : Format0(c, h)),
        // Track 0 holds 32 sectors of 128 bytes: its Track-Info runs past 256 bytes
        ["many-sectors"] = () => DiskBuilder.Build(2, 1, (c, h) => c == 0
            ? new([.. DiskBuilder.Run(1, 32).Select(s => Patterned(c, h, s.R, 0))]) { N = 0 }
            : Format0(c, h)),
        // An extended DSK v5's Offset-Info block after the last track
        ["offset-info"] = () => DiskBuilder.Build(2, 1, Format0, trailer: "Offset-Info\r\n\0\u0001\u0002\u0003"u8.ToArray()),
        // Track 7's sectors carry cylinder 9 and head 1 in their IDs (a protection trick)
        ["foreign-ids"] = () => DiskBuilder.Build(40, 1, (c, h) => c == 7
            ? new([.. _run.Select(s => Patterned(c, h, s.R) with { C = 9, H = 1 })])
            : Format0(c, h)),
    };

    /// <summary>The bytes that identify a sector: its cylinder, side, record and copy.</summary>
    public static byte[] Pattern(int c, int h, int r, int length, int copy = 0) =>
        [.. Enumerable.Range(0, length).Select(i => (byte)((c * 7) + (h * 101) + (r * 13) + (copy * 59) + i))];

    private static TrackSpec Format0(int c, int h) => new(Patterned(c, h, _run));

    private static SectorSpec[] Patterned(int c, int h, SectorSpec[] sectors) => [.. sectors.Select(s => Patterned(c, h, s.R))];

    private static SectorSpec Patterned(int c, int h, int r, int n = 2) =>
        new((byte)r) { N = (byte)n, Data = Pattern(c, h, r, 0x80 << n) };

    /* The +3's format, with one sector of one track changed */
    private static TrackSpec With(int c, int h, int track, int r, Func<SectorSpec, SectorSpec> change) =>
        new([.. _run.Select(s => c == track && s.R == r ? change(Patterned(c, h, s.R)) : Patterned(c, h, s.R))]);

    private static byte[] Weak(int c, int h, int r, int copies) =>
        [.. Enumerable.Range(0, copies).SelectMany(copy => Pattern(c, h, r, 512, copy))];
}
