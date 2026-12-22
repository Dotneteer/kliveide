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
        Assert.Throws<DiskFormatException>(() => DiskFile.Open(FilePath));
        Assert.Throws<FileNotFoundException>(() => DiskFile.Open(FilePath + "x"));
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

    private DiskFile Create()
    {
        File.WriteAllBytes(FilePath, BlankDisk.Create(BlankDiskType.SingleSided));
        return DiskFile.Open(FilePath);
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
