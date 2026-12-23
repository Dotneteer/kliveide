using Klive.Emulation.Media;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>A disk's file gets what the machine wrote (ZX Spectrum +2A/+3 plan, D5).</summary>
public sealed class DiskFileTests : IDisposable
{
    private static readonly TimeSpan _wait = TimeSpan.FromSeconds(10);

    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-disk-");

    private string FilePath => Path.Combine(_folder.FullName, "disk.dsk");

    public void Dispose() => _folder.Delete(recursive: true);

    [Fact]
    public void Written_sectors_are_patched_in_the_file_in_their_order()
    {
        var file = Create();
        var before = File.ReadAllBytes(FilePath);

        for (var i = 1; i <= 50; i++)
        {
            file.Write(Sector(3, 4, (byte)i));
        }
        file.Write(Sector(39, 8, 0x77));

        Assert.True(file.Flush(_wait));
        var disk = DskFile.Read(File.ReadAllBytes(FilePath));
        Assert.All(disk.Tracks[3].Sectors[4].Data, b => Assert.Equal(50, b));
        Assert.All(disk.Tracks[39].Sectors[8].Data, b => Assert.Equal(0x77, b));
        Assert.Equal(1024, before.Zip(File.ReadAllBytes(FilePath)).Count(p => p.First != p.Second));
    }

    [Fact]
    public void Sectors_leave_the_rest_of_the_file_to_whoever_changed_it()
    {
        var file = Create();
        var position = file.Disk.Tracks[10].Sectors[0].DataPosition;
        using (var other = File.OpenWrite(FilePath))
        {
            other.Position = position;
            other.WriteByte(0x42);
        }

        file.Write(Sector(3, 4, 1));

        Assert.True(file.Flush(_wait));
        Assert.Equal(0x42, File.ReadAllBytes(FilePath)[position]);
    }

    [Fact]
    public void A_new_layout_replaces_the_file_and_later_sectors_go_into_it()
    {
        var file = Create();
        // 42 tracks, then only 10: the file grows and shrinks.
        foreach (var tracks in new[] { 42, 10 })
        {
            file.Write(DiskChanges.OfNewLayout(Image(tracks, sectors: 9)));
            file.Write(Sector(tracks - 1, 2, 0x33));
            Assert.True(file.Flush(_wait));

            var disk = DskFile.Read(File.ReadAllBytes(FilePath));
            Assert.Equal(tracks, disk.CylinderCount);
            Assert.All(disk.Tracks[tracks - 1].Sectors[2].Data, b => Assert.Equal(0x33, b));
        }
    }

    [Fact]
    public void A_failed_write_says_why_and_the_next_one_writes_everything()
    {
        var file = Create();
        var errors = new List<string?>();
        file.ErrorChanged += (_, _) => errors.Add(file.Error);
        // The file's place is a folder: no system writes there, whoever the user is.
        File.Delete(FilePath);
        Directory.CreateDirectory(FilePath);
        file.Write(Sector(3, 4, 1));
        Assert.False(file.Flush(_wait));
        Assert.NotNull(file.Error);
        file.Write(Sector(5, 6, 2));
        Assert.False(file.Flush(_wait));

        Directory.Delete(FilePath);
        Assert.True(file.Flush(_wait));

        Assert.Null(file.Error);
        Assert.Null(errors[^1]);
        var disk = DskFile.Read(File.ReadAllBytes(FilePath));
        Assert.Equal((1, 2), (disk.Tracks[3].Sectors[4].Data[0], disk.Tracks[5].Sectors[6].Data[0]));
    }

    [Fact]
    public void A_layout_no_file_holds_is_an_error_until_the_next_layout()
    {
        var file = Create();
        var before = File.ReadAllBytes(FilePath);

        // Nine 8K sectors a track: over the format's 65,280 bytes.
        file.Write(DiskChanges.OfNewLayout(Image(40, sectors: 9, n: 6)));
        file.Write(Sector(3, 4, 1));
        Assert.False(file.Flush(_wait));

        Assert.Contains("65,280", file.Error, StringComparison.Ordinal);
        Assert.Equal(before, File.ReadAllBytes(FilePath));

        file.Write(DiskChanges.OfNewLayout(Image(41, sectors: 9)));
        Assert.True(file.Flush(_wait));
        Assert.Equal(41, DskFile.Read(File.ReadAllBytes(FilePath)).CylinderCount);
    }

    [Fact]
    public void Only_a_DSK_file_opens()
    {
        File.WriteAllBytes(FilePath, [1, 2, 3]);
        Assert.Throws<DiskFormatException>(() => DiskFile.Open(FilePath, DiskSystem.Plus3));
        Assert.Throws<FileNotFoundException>(() => DiskFile.Open(FilePath + "x", DiskSystem.Plus3));
    }

    [Fact]
    public void A_file_is_known_by_its_full_path()
    {
        var file = Create();
        Assert.Equal("disk.dsk", file.Name);
        Assert.True(file.IsAt(Path.Combine(_folder.FullName, ".", "disk.dsk")));
        Assert.False(file.IsAt(Path.Combine(_folder.FullName, "disk2.dsk")));
        Assert.Equal(!OperatingSystem.IsLinux(), file.IsAt(Path.Combine(_folder.FullName, "DISK.dsk")));
    }

    /* ZX Spectrum clones plan, U2: TRD and SCL files */
    [Fact]
    public void A_TRD_files_sectors_are_patched_even_past_its_end()
    {
        // A file may leave out the empty tracks at its end.
        File.WriteAllBytes(TrdPath, TrdFile.CreateBlank(80, 2)[..0x3000]);
        var file = DiskFile.Open(TrdPath, DiskSystem.TrDos);

        file.Write(TrdSector(1, 3, 0x11));
        file.Write(TrdSector(20, 0, 0x22));

        Assert.True(file.Flush(_wait));
        var bytes = File.ReadAllBytes(TrdPath);
        Assert.Equal((20 * 0x1000) + 256, bytes.Length);
        Assert.All(bytes[0x1300..0x1400], b => Assert.Equal(0x11, b));
        Assert.All(bytes[0x14000..], b => Assert.Equal(0x22, b));
        Assert.Equal(TrdFile.CreateBlank(80, 2)[..0x1300], bytes[..0x1300]);
    }

    [Fact]
    public void A_TRDs_later_sectors_go_by_its_new_layout()
    {
        File.WriteAllBytes(TrdPath, TrdFile.CreateBlank(80, 2));
        var file = DiskFile.Open(TrdPath, DiskSystem.TrDos);

        file.Write(DiskChanges.OfNewLayout(TrdFile.Read(TrdFile.CreateBlank(40, 1))));
        file.Write(TrdSector(39, 15, 0x33));

        Assert.True(file.Flush(_wait));
        var bytes = File.ReadAllBytes(TrdPath);
        Assert.Equal(40 * 0x1000, bytes.Length);
        Assert.All(bytes[^256..], b => Assert.Equal(0x33, b));
    }

    [Fact]
    public void An_SCL_takes_no_changes_until_it_is_saved_as_a_TRD()
    {
        byte[] scl = [.. "SINCLAIR"u8, 0];
        scl = [.. scl, .. BitConverter.GetBytes(scl.Sum(b => b))];
        var sclPath = Path.Combine(_folder.FullName, "game.scl");
        File.WriteAllBytes(sclPath, scl);
        var file = DiskFile.Open(sclPath, DiskSystem.TrDos);
        Assert.Null(file.Warning);
        Assert.False(file.SavesChanges);

        file.Write(TrdSector(5, 0, 0x44));
        Assert.True(file.Flush(_wait));
        Assert.Equal(scl, File.ReadAllBytes(sclPath));

        // One that fails changes nothing.
        Assert.ThrowsAny<IOException>(() => file.SaveAs(Path.Combine(_folder.FullName, "none", "x.trd")));
        Assert.Equal((false, "game.scl"), (file.SavesChanges, file.Name));

        file.SaveAs(TrdPath);
        file.Write(TrdSector(6, 0, 0x55));

        Assert.True(file.Flush(_wait));
        Assert.Equal((true, "disk.trd"), (file.SavesChanges, file.Name));
        var bytes = File.ReadAllBytes(TrdPath);
        Assert.Equal((0x44, 0x55), (bytes[0x5000], bytes[0x6000]));
        Assert.Equal(scl, File.ReadAllBytes(sclPath));
    }

    [Fact]
    public void Each_system_opens_only_its_own_files_and_a_bad_SCL_checksum_is_a_warning()
    {
        File.WriteAllBytes(TrdPath, TrdFile.CreateBlank(80, 2));
        Assert.Throws<DiskFormatException>(() => DiskFile.Open(TrdPath, DiskSystem.Plus3));
        Create();
        Assert.Throws<DiskFormatException>(() => DiskFile.Open(FilePath, DiskSystem.TrDos));

        File.WriteAllBytes(TrdPath, [.. "SINCLAIR"u8, 0, 1, 2, 3, 4]);
        Assert.NotNull(DiskFile.Open(TrdPath, DiskSystem.TrDos).Warning);
    }

    private string TrdPath => Path.Combine(_folder.FullName, "disk.trd");

    private static DiskChanges TrdSector(int track, int sector, byte value) =>
        DiskChanges.OfSectors([new DiskSectorChange(track, sector, [.. Enumerable.Repeat(value, 256)])]);

    private DiskFile Create()
    {
        File.WriteAllBytes(FilePath, BlankDisk.Create(BlankDiskType.SingleSided));
        return DiskFile.Open(FilePath, DiskSystem.Plus3);
    }

    private static DiskChanges Sector(int track, int sector, byte value) =>
        DiskChanges.OfSectors([new DiskSectorChange(track, sector, [.. Enumerable.Repeat(value, 512)])]);

    private static DiskImage Image(int cylinders, int sectors, byte n = 2) => new()
    {
        Format = DiskFormat.CpcExtended,
        CylinderCount = cylinders,
        SideCount = 1,
        Tracks =
        [
            .. Enumerable.Range(0, cylinders).Select(c => new DiskTrack
            {
                Cylinder = (byte)c,
                SizeCode = n,
                Sectors =
                [
                    .. Enumerable.Range(1, sectors).Select(r => new DiskSector
                    {
                        C = (byte)c, H = 0, R = (byte)r, N = n, Data = new byte[128 << n],
                    }),
                ],
            }),
        ],
    };
}
