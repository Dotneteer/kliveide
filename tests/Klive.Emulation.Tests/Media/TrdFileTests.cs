// Ported from the current Klive IDE's test/disk/trd-image.test.ts, commit 9189b86a72 (ZX Spectrum clones
// plan, D3). The layout is Kaitai Struct's tr_dos_image.ksy's and the Sinclair Wiki's.

using System.Buffers.Binary;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.Media;

public class TrdFileTests
{
    // 159 x 16 = 2,544 free sectors on two sides of 80 tracks is the Beta 128 user manual's figure.
    [Theory]
    [InlineData(80, 2, 655360, 0x16, 2544)]
    [InlineData(40, 2, 327680, 0x17, 1264)]
    [InlineData(80, 1, 327680, 0x18, 1264)]
    [InlineData(40, 1, 163840, 0x19, 624)]
    public void A_blank_disk_is_formatted_as_TR_DOS_does(int cylinders, int sides, int size, byte type, int free)
    {
        var contents = TrdFile.CreateBlank(cylinders, sides, "games");

        Assert.Equal(size, contents.Length);
        Assert.Equal(new TrdInfo(0, 1, type, 0, free, 0, "games", true), TrdFile.ReadInfo(contents));
        Assert.Empty(TrdFile.ReadCatalogue(contents));
        var disk = TrdFile.Read(contents);
        Assert.Equal((cylinders, sides), (disk.CylinderCount, disk.SideCount));
    }

    [Fact]
    public void A_blank_disk_has_only_TR_DOSs_shapes()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => TrdFile.CreateBlank(35, 2));
        Assert.Throws<ArgumentOutOfRangeException>(() => TrdFile.CreateBlank(80, 3));
        // A long name is cut.
        Assert.Equal("12345678", TrdFile.ReadInfo(TrdFile.CreateBlank(80, 2, "123456789")).Label);
    }

    [Fact]
    public void Files_go_from_the_first_free_sector_on_and_count()
    {
        var contents = TrdFile.CreateBlank(80, 2);
        var code = Pattern(300, 1);
        Add(contents, "prog", 'C', 32768, 300, code);
        Add(contents, "boot", 'B', 100, 100, Pattern(104, 2));

        var files = TrdFile.ReadCatalogue(contents);

        Assert.Equal(
            [
                new TrdEntry("prog", 'C', 32768, 300, 2, 0, 1, false),
                new TrdEntry("boot", 'B', 100, 100, 1, 2, 1, false),
            ],
            files);
        Assert.Equal(code, TrdFile.ReadFileData(contents, files[0])[..300].ToArray());
        var info = TrdFile.ReadInfo(contents);
        Assert.Equal((2, 2541, 1, 3), (info.FileCount, info.FreeSectors, info.FirstFreeTrack, info.FirstFreeSector));
    }

    [Fact]
    public void A_double_sided_files_tracks_take_turns_on_the_sides()
    {
        var contents = TrdFile.CreateBlank(80, 2);
        // The file's fourth track is cylinder 1, side 1.
        Pattern(256, 9).CopyTo(contents, (3 * 4096) + (5 * 256));

        var disk = TrdFile.Read(contents);

        var track = disk.Tracks[3];
        Assert.Equal((1, 1), (track.Cylinder, track.Side));
        Assert.Equal(6, track.Sectors[5].R);
        Assert.Equal(Pattern(256, 9), track.Sectors[5].Data);
        Assert.Equal(contents, TrdFile.Write(disk));
    }

    [Fact]
    public void A_single_sided_files_tracks_are_all_on_side_0()
    {
        var contents = TrdFile.CreateBlank(40, 1);
        Pattern(256, 3).CopyTo(contents, 2 * 4096);

        var disk = TrdFile.Read(contents);

        Assert.Equal((2, 0), (disk.Tracks[2].Cylinder, disk.Tracks[2].Side));
        Assert.Equal(Pattern(256, 3), disk.Tracks[2].Sectors[0].Data);
        Assert.Equal(contents, TrdFile.Write(disk));
    }

    [Theory]
    [InlineData(40 * 2 * 4096, 40)]
    [InlineData(100, 1)]
    public void An_unformatted_file_is_double_sided_and_sized_by_its_length(int length, int cylinders)
    {
        var disk = TrdFile.Read(new byte[length]);

        Assert.Equal((cylinders, 2), (disk.CylinderCount, disk.SideCount));
    }

    [Fact]
    public void A_file_may_end_before_its_disk_and_grows_when_it_is_written_there()
    {
        var contents = TrdFile.CreateBlank(80, 2)[..4000];
        var disk = TrdFile.Read(contents);
        Assert.Equal(80, disk.CylinderCount);
        Assert.Equal(new byte[256], disk.Tracks[159].Sectors[15].Data);

        var after = DiskChanges.OfSectors(new DiskSectorChange(2, 1, Pattern(256, 7))).ApplyTo(contents, disk);

        Assert.Equal((2 * 4096) + 512, after.Length);
        Assert.Equal(contents, after[..4000]);
        Assert.Equal(new byte[(2 * 4096) + 256 - 4000], after[4000..^256]);
        Assert.Equal(Pattern(256, 7), after[^256..]);
    }

    [Fact]
    public void What_no_drive_reaches_is_kept()
    {
        var contents = new byte[(90 * 2 * 4096) + 10];
        Array.Fill(contents, (byte)0x5a, 86 * 2 * 4096, contents.Length - (86 * 2 * 4096));

        var disk = TrdFile.Read(contents);

        Assert.Equal(86, disk.CylinderCount);
        Assert.Equal(contents, TrdFile.Write(disk));
    }

    [Fact]
    public void Only_a_TR_DOS_disk_makes_a_TRD()
    {
        Assert.Equal(DiskFormatError.Truncated, Assert.Throws<DiskFormatException>(() => TrdFile.Read([])).Error);
        var plus3 = DskFile.Read(BlankDisk.Create(BlankDiskType.SingleSided));
        Assert.Equal(DiskFormatError.OtherSystem, Assert.Throws<DiskFormatException>(() => TrdFile.Write(plus3)).Error);
    }

    // ------------------------------------------------------------------------------------------
    // SCL

    [Fact]
    public void An_SCLs_files_make_the_disk_they_came_from()
    {
        var trd = DiskWithFiles();

        var scl = ToScl(trd);

        Assert.True(SclFile.IsScl(scl));
        Assert.False(SclFile.IsScl(trd));
        Assert.Equal(trd, SclFile.ToTrd(scl, out var warning));
        Assert.Equal(SclWarning.None, warning);
    }

    [Fact]
    public void A_wrong_or_missing_checksum_only_warns()
    {
        var trd = DiskWithFiles();
        var scl = ToScl(trd);

        Assert.Equal(trd, SclFile.ToTrd(scl.AsSpan()[..^4], out var warning));
        Assert.Equal(SclWarning.NoChecksum, warning);
        scl[^1] ^= 0xff;
        Assert.Equal(trd, SclFile.ToTrd(scl, out warning));
        Assert.Equal(SclWarning.WrongChecksum, warning);
    }

    [Theory]
    [InlineData(20, DiskFormatError.Truncated)] // in its list of files
    [InlineData(60, DiskFormatError.Truncated)] // in its first file
    [InlineData(8, DiskFormatError.NotScl)]
    public void An_SCL_that_ends_early_is_refused(int length, DiskFormatError error)
    {
        var scl = ToScl(DiskWithFiles());

        Assert.Equal(error, Assert.Throws<DiskFormatException>(() => SclFile.ToTrd(scl.AsSpan(0, length), out _)).Error);
    }

    [Theory]
    [InlineData(10, 255)] // 2,550 sectors, and a disk has 2,544
    [InlineData(129, 1)] // a catalogue has 128 entries
    public void An_SCL_with_more_than_a_disk_holds_is_refused(int count, byte sectors)
    {
        List<byte> scl = [.. "SINCLAIR"u8, (byte)count];
        for (var i = 0; i < count; i++)
        {
            scl.AddRange([.. "file    C"u8, 0, 0, 0, 0, sectors]);
        }
        scl.AddRange(new byte[count * sectors * 256]);

        var error = Assert.Throws<DiskFormatException>(() => SclFile.ToTrd([.. scl], out _));

        Assert.Equal(DiskFormatError.TooLarge, error.Error);
    }

    private static byte[] DiskWithFiles()
    {
        var trd = TrdFile.CreateBlank(80, 2);
        Add(trd, "one", 'C', 24000, 700, Pattern(700, 4));
        Add(trd, "boot", 'B', 50, 50, Pattern(54, 5));
        return trd;
    }

    private static void Add(byte[] contents, string name, char type, int parameter1, int parameter2, byte[] data)
    {
        var header = new byte[13];
        TrdFile.WriteName(header.AsSpan(0, 8), name);
        header[8] = (byte)type;
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(9), (ushort)parameter1);
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(11), (ushort)parameter2);
        TrdFile.AddFile(contents, header, data);
    }

    /* A disk's files as an SCL (trdToScl) */
    private static byte[] ToScl(byte[] trd)
    {
        var files = TrdFile.ReadCatalogue(trd);
        List<byte> scl = [.. "SINCLAIR"u8, (byte)files.Count];
        for (var i = 0; i < files.Count; i++)
        {
            scl.AddRange(trd[(i * 16)..((i * 16) + 14)]);
        }
        foreach (var file in files)
        {
            scl.AddRange(TrdFile.ReadFileData(trd, file));
        }
        var sum = new byte[4];
        BinaryPrimitives.WriteUInt32LittleEndian(sum, (uint)scl.Sum(b => b));
        return [.. scl, .. sum];
    }

    private static byte[] Pattern(int length, int seed) => [.. Enumerable.Range(0, length).Select(i => (byte)((i * 7) + seed))];
}
