// Ported from the current Klive IDE's test/disk/ (dsk-image.test.ts, disk-readers.test.ts,
// disk-changes.test.ts) and test/sp128-hw/plus3-disk/blank-disks.test.ts, commit 9189b86a72 (ZX Spectrum
// +2A/+3 plan, D1, Q3). The tests on that IDE's third-party images are not ported: the corpus stands
// in for them, and dsk.json holds what the IDE writes for it (build/dsk-reference.mjs). What +3DOS
// makes of the disks comes with the controller.

using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.Media;

/// <summary>The DSK reader and writer, the blank disks and the write-back.</summary>
public class DskFileTests
{
    private static readonly JsonElement _reference = JsonDocument.Parse(
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Media", "Reference", "dsk.json"))).RootElement;

    public static TheoryData<string> CorpusNames => [.. DskCorpus.Disks.Keys];

    // ------------------------------------------------------------------------------------------
    // Against the current Klive IDE

    [Theory]
    [MemberData(nameof(CorpusNames))]
    public void A_corpus_disk_is_written_as_the_current_Klive_IDE_writes_it(string name) =>
        AssertReference("corpus", name, DskFile.Write(DskCorpus.Disks[name]()));

    [Fact]
    public void The_corpus_is_the_current_Klive_IDEs() =>
        Assert.Equal(_reference.GetProperty("corpus").EnumerateArray().Select(d => d.GetProperty("name").GetString()), DskCorpus.Disks.Keys);

    [Theory]
    [InlineData("ss", BlankDiskType.SingleSided)]
    [InlineData("ds", BlankDiskType.DoubleSided)]
    [InlineData("sse", BlankDiskType.SingleSidedExtended)]
    [InlineData("dse", BlankDiskType.DoubleSidedExtended)]
    [InlineData("dse80", BlankDiskType.DoubleSided80Extended)]
    public void A_blank_disk_is_the_current_Klive_IDEs_and_has_its_geometry(string name, BlankDiskType type)
    {
        var contents = BlankDisk.Create(type);

        AssertReference("blanks", name, contents);
        var disk = DskFile.Read(contents);
        Assert.Equal(type == BlankDiskType.DoubleSided80Extended ? 80 : 40, disk.CylinderCount);
        Assert.Equal(name.StartsWith("ss", StringComparison.Ordinal) ? 1 : 2, disk.SideCount);
        Assert.Equal("Klive IDE", disk.Creator);
        Assert.All(disk.Tracks, t => Assert.Equal([1, 2, 3, 4, 5, 6, 7, 8, 9], t.Sectors.Select(s => (int)s.R)));
        // The +3 would boot a disk whose first sector sums to 3.
        Assert.NotEqual(3, disk.Tracks[0].Sectors[0].Data.Sum(b => b) % 256);
    }

    [Theory]
    [InlineData("weak-sectors")]
    [InlineData("mixed-sizes")]
    [InlineData("short-sector")]
    [InlineData("cpc-data")]
    public void Changed_sectors_go_where_the_current_Klive_IDE_puts_them(string name)
    {
        var sectors = Reference("changes", name).GetProperty("sectors").EnumerateArray()
            .Select(s => s.EnumerateArray().Select(v => v.GetInt32()).ToArray())
            .Select(s => new DiskSectorChange(s[0], s[1], Filled(s[2], s[3])));

        AssertReference("changes", name, DiskChanges.OfSectors([.. sectors]).ApplyTo(Written(name)));
    }

    // ------------------------------------------------------------------------------------------
    // Round trips

    [Theory]
    [MemberData(nameof(CorpusNames))]
    public void A_corpus_disk_survives_write_read_and_write(string name)
    {
        var disk = DskCorpus.Disks[name]();
        var first = DskFile.Write(disk);

        var back = DskFile.Read(first);

        Assert.Equal(first, DskFile.Write(back));
        Assert.Equal(disk.Tracks.Count, back.Tracks.Count);
        foreach (var (track, read) in disk.Tracks.Zip(back.Tracks))
        {
            Assert.Equal(track.IsUnformatted, read.IsUnformatted);
            Assert.Equal(track.Sectors.Select(Describe), read.Sectors.Select(Describe));
            foreach (var (sector, readSector) in track.Sectors.Zip(read.Sectors))
            {
                Assert.Equal(sector.Data, readSector.Data);
                Assert.Equal(sector.DataPosition, readSector.DataPosition);
                Assert.Equal(sector.Data, first.AsSpan(sector.DataPosition, sector.Data.Length).ToArray());
            }
        }

        static (byte, byte, byte, byte, byte, byte, int) Describe(DiskSector s) => (s.C, s.H, s.R, s.N, s.St1, s.St2, s.Copies);
    }

    // ------------------------------------------------------------------------------------------
    // The reader

    [Fact]
    public void A_standard_disk_has_its_track_size_and_an_extended_one_none()
    {
        var standard = Read("plus3-format0-standard");
        Assert.Equal((DiskFormat.Cpc, 0x1300), (standard.Format, standard.StandardTrackSize));
        Assert.Equal((40, 1, 40), (standard.CylinderCount, standard.SideCount, standard.Tracks.Count));
        Assert.All(standard.Tracks[0].Sectors, s => Assert.Equal(512, s.Data.Length));

        var extended = Read("plus3-format0");
        Assert.Equal((DiskFormat.CpcExtended, 0), (extended.Format, extended.StandardTrackSize));
    }

    [Fact]
    public void An_80_track_double_sided_disk_reads()
    {
        var disk = Read("ds80");
        Assert.Equal((80, 2), (disk.CylinderCount, disk.SideCount));
        Assert.Equal(DskCorpus.Pattern(79, 1, 9, 512), disk.Tracks[159].Sectors[8].Data);
    }

    [Fact]
    public void Weak_sectors_are_stored_as_several_copies()
    {
        var track = Read("weak-sectors").Tracks[4];
        Assert.Equal([1, 2, 3, 1, 1, 1, 1, 1, 1], track.Sectors.Select(s => s.Copies));
        Assert.Equal(DskCorpus.Pattern(4, 0, 3, 512, 2), track.Sectors[2].Data[1024..]);
    }

    [Fact]
    public void A_sector_shorter_than_its_size_code_is_one_copy()
    {
        var sector = Read("short-sector").Tracks[3].Sectors[4];
        Assert.Equal((256, 1), (sector.Data.Length, sector.Copies));
    }

    [Fact]
    public void A_track_header_can_run_past_256_bytes()
    {
        var track = Read("many-sectors").Tracks[0];
        Assert.Equal(32, track.Sectors.Count);
        // 24 + 32 * 8 = 280 bytes of header: the sectors start at 512.
        Assert.Equal(0x100 + 0x200, track.Sectors[0].DataPosition);
        Assert.Equal(DskCorpus.Pattern(0, 0, 32, 128), track.Sectors[31].Data);
    }

    [Fact]
    public void A_standard_tracks_6K_sector_reads()
    {
        var disk = Read("big-sector");
        Assert.Equal(0x1900, disk.StandardTrackSize);
        Assert.Equal(0x1800, disk.Tracks[2].Sectors[0].Data.Length);
    }

    [Fact]
    public void The_bytes_after_the_last_track_are_kept() =>
        Assert.StartsWith("Offset-Info\r\n", Encoding.Latin1.GetString(Read("offset-info").Trailer), StringComparison.Ordinal);

    [Fact]
    public void Unformatted_tracks_have_no_sectors()
    {
        var disk = Read("unformatted-tracks");
        Assert.Equal([38, 39], disk.Tracks.Where(t => t.IsUnformatted).Select(t => (int)t.Cylinder));
        Assert.Empty(disk.Tracks[39].Sectors);
    }

    // ------------------------------------------------------------------------------------------
    // The writer

    [Fact]
    public void A_standard_DSK_takes_only_tracks_of_equal_sectors()
    {
        var mixed = DskCorpus.Disks["mixed-sizes"]();
        var disk = new DiskImage { Format = DiskFormat.Cpc, CylinderCount = 40, SideCount = 1, Tracks = mixed.Tracks };

        Assert.False(DskFile.CanWriteStandard(disk));
        Assert.Equal(DiskFormatError.BadTrack, Assert.Throws<DiskFormatException>(() => DskFile.Write(disk)).Error);
        Assert.False(DskFile.CanWriteStandard(DskCorpus.Disks["unformatted-tracks"]()));
        Assert.True(DskFile.CanWriteStandard(DskCorpus.Disks["plus3-format0"]()));
    }

    [Theory]
    [InlineData(DiskFormat.Cpc, 256, DiskFormatError.BadTracks)]
    [InlineData(DiskFormat.CpcExtended, 205, DiskFormatError.BadTracks)]
    [InlineData(DiskFormat.Cpc, 0, DiskFormatError.BadTracks)]
    public void A_disk_of_more_tracks_than_the_format_holds_is_refused(DiskFormat format, int cylinders, DiskFormatError error)
    {
        var disk = DiskBuilder.Build(cylinders, 1, (_, _) => new TrackSpec(DiskBuilder.Run(1, 1)), format);
        Assert.Equal(error, Assert.Throws<DiskFormatException>(() => DskFile.Write(disk)).Error);
    }

    [Theory]
    [InlineData(DiskFormat.Cpc)]
    [InlineData(DiskFormat.CpcExtended)]
    public void A_track_larger_than_the_format_holds_is_refused(DiskFormat format)
    {
        var disk = DiskBuilder.Build(1, 1, (_, _) => new TrackSpec(DiskBuilder.Run(1, 4)) { N = 7 }, format);
        Assert.Equal(DiskFormatError.TooLarge, Assert.Throws<DiskFormatException>(() => DskFile.Write(disk)).Error);
    }

    // ------------------------------------------------------------------------------------------
    // Broken images

    [Fact]
    public void A_file_that_is_not_a_DSK_is_refused()
    {
        Refused(new byte[512], DiskFormatError.NotDsk);
        Refused([], DiskFormatError.NotDsk);
    }

    [Theory]
    [InlineData("plus3-format0")]
    [InlineData("plus3-format0-standard")]
    public void A_broken_DSK_is_refused_with_its_reason(string name)
    {
        var good = Written(name);

        Refused(good[..100], DiskFormatError.Truncated);
        Refused(good[..^1], DiskFormatError.Truncated);
        Refused(good[..0x110], DiskFormatError.Truncated);
        Refused(Patched(0x18, 0), DiskFormatError.BadHeader);
        Refused(Patched(0x31, 0), DiskFormatError.BadSides);
        Refused(Patched(0x31, 3), DiskFormatError.BadSides);
        Refused(Patched(0x30, 0), DiskFormatError.BadTracks);
        Refused(Patched(0x100, 0), DiskFormatError.MissingTrackInfo);
        Refused(Patched(0x100 + 0x1300, 0), DiskFormatError.MissingTrackInfo);

        byte[] Patched(int offset, byte value)
        {
            byte[] bytes = [.. good];
            bytes[offset] = value;
            return bytes;
        }
    }

    [Fact]
    public void A_track_whose_sectors_do_not_fit_its_block_is_refused()
    {
        // Two tracks of one 512-byte sector: each block is $300 bytes.
        var disk = DiskBuilder.Build(2, 1, (_, _) => new TrackSpec(DiskBuilder.Run(1, 1)));

        // The list of 255 sectors alone is longer than the block.
        var count = DskFile.Write(disk);
        count[0x115] = 255;
        Refused(count, DiskFormatError.BadTrack);

        // The first track's sector stores 768 bytes: it runs into the second track.
        var length = DskFile.Write(disk);
        length[0x100 + 0x18 + 7] = 3;
        Refused(length, DiskFormatError.BadTrack);
    }

    [Fact]
    public void An_extended_DSK_of_more_than_204_tracks_is_refused()
    {
        var bytes = Written("ds80");
        bytes[0x30] = 103;
        Refused(bytes, DiskFormatError.BadTracks);
    }

    // ------------------------------------------------------------------------------------------
    // The write-back

    [Fact]
    public void Two_sectors_with_the_same_ID_are_told_apart()
    {
        var track = DskFile.Read(Changed("duplicate-ids", new(5, 3, Filled(512, 0x33)))).Tracks[5];
        Assert.Equal(DskCorpus.Pattern(5, 0, 3, 512), track.Sectors[2].Data);
        Assert.Equal(Filled(512, 0x33), track.Sectors[3].Data);
    }

    [Fact]
    public void A_change_longer_than_its_sector_does_not_spill()
    {
        var track = DskFile.Read(Changed("mixed-sizes", new(1, 0, Filled(1024, 0x11)))).Tracks[1];
        Assert.Equal(Filled(256, 0x11), track.Sectors[0].Data);
        Assert.Equal(DskCorpus.Pattern(1, 0, 2, 512), track.Sectors[1].Data);
    }

    [Fact]
    public void A_weak_sectors_change_goes_to_every_copy()
    {
        var disk = Read("weak-sectors");
        var position = disk.Tracks[4].Sectors[1].DataPosition;

        var writes = DiskChanges.OfSectors(new DiskSectorChange(4, 1, Filled(512, 7))).FileWrites(disk);

        Assert.Equal([position, position + 512], writes.Select(w => w.Position));
        Assert.All(writes, w => Assert.Equal(Filled(512, 7), w.Data.ToArray()));
    }

    [Theory]
    [InlineData(0, 20)]
    [InlineData(40, 0)]
    [InlineData(-1, 0)]
    public void A_change_to_a_sector_the_image_does_not_have_is_refused(int track, int sector) =>
        Assert.Equal(
            DiskFormatError.NoSector,
            Assert.Throws<DiskFormatException>(() => Changed("plus3-format0", new(track, sector, Filled(512, 1)))).Error);

    [Fact]
    public void A_new_layout_replaces_the_whole_file()
    {
        var formatted = BlankDisk.Create(BlankDiskType.SingleSidedExtended);
        var before = Written("unformatted-tracks");

        var after = DiskChanges.OfWholeImage(formatted).ApplyTo(before);

        Assert.Equal(formatted, after);
        Assert.NotSame(formatted, after);
        Assert.Equal(Written("unformatted-tracks"), before);
    }

    private static byte[] Written(string name) => DskFile.Write(DskCorpus.Disks[name]());

    private static DiskImage Read(string name) => DskFile.Read(Written(name));

    private static byte[] Changed(string name, DiskSectorChange change) => DiskChanges.OfSectors(change).ApplyTo(Written(name));

    private static byte[] Filled(int length, int value)
    {
        var bytes = new byte[length];
        Array.Fill(bytes, (byte)value);
        return bytes;
    }

    private static void Refused(byte[] contents, DiskFormatError error) =>
        Assert.Equal(error, Assert.Throws<DiskFormatException>(() => DskFile.Read(contents)).Error);

    private static JsonElement Reference(string group, string name) =>
        _reference.GetProperty(group).EnumerateArray().Single(e => e.GetProperty("name").GetString() == name);

    private static void AssertReference(string group, string name, byte[] contents)
    {
        var expected = Reference(group, name);
        Assert.Equal(expected.GetProperty("length").GetInt32(), contents.Length);
        Assert.Equal(expected.GetProperty("sha256").GetString(), Convert.ToHexStringLower(SHA256.HashData(contents)));
    }
}
