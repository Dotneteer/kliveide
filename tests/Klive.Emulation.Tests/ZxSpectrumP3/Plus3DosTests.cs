// The disks of the current Klive IDE's test/zxSpectrum/p3-rom-sets.test.ts and
// test/sp128-hw/plus3-disk/ (blank-disks, plus3dos-oracle, write-back), commit 9189b86a72 (ZX Spectrum
// +2A/+3 plan, Q4): +3DOS in the real ROMs is the oracle, and drives the controller.

using System.Text.RegularExpressions;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

/*
 * A session with the ROMs is long for an instrumented build, which CI measures the coverage with: the
 * v4.1 ROMs stand for the four sets there and in dotnet test, and the others are Slow.
 */
public partial class Plus3DosTests(ITestOutputHelper output)
{
    /* LD A,42 / LD (40000),A / RET */
    private static readonly byte[] _poke42 = [0x3e, 0x2a, 0x32, 0x40, 0x9c, 0xc9];

    /* 10 LOAD "bin" CODE: RANDOMIZE USR 32768 */
    private static readonly byte[] _bootProgram = Plus3DosDisk.Line(
        10,
        [0xef, .. "\"bin\""u8, 0xaf, (byte)':', 0xf9, 0xc0, .. "32768"u8, 0x0e, 0x00, 0x00, 0x00, 0x80, 0x00]);

    /* The free space: the 39 or 79 or 159 tracks after the reserved one, less the directory */
    [Theory]
    [InlineData(BlankDiskType.SingleSided, "173K free")]
    [InlineData(BlankDiskType.DoubleSided, "353K free")]
    [InlineData(BlankDiskType.SingleSidedExtended, "173K free")]
    [InlineData(BlankDiskType.DoubleSidedExtended, "353K free")]
    [InlineData(BlankDiskType.DoubleSided80Extended, "706K free")]
    public void A_blank_disks_free_space_is_its_formats(BlankDiskType type, string free)
    {
        var s = Basic(ZxSpectrumP3RomSet.Amstrad41, BlankDisk.Create(type));

        Command(s, "cat");

        Assert.Contains(free, s.ScreenText(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, Traits = ["Category", "Slow"])]
    public void CAT_lists_a_disks_files_and_LOAD_loads_them(ZxSpectrumP3RomSet romSet)
    {
        byte[] big = [.. Enumerable.Range(0, 20_000).Select(i => (byte)((i * 7) + 1))];
        var disk = new Plus3DosDisk().AddProgram("disk", _bootProgram, 10).AddCode("bin", _poke42, 32768).AddCode("big", big, 32768);
        var s = Basic(romSet, disk.ToDsk());

        Command(s, "cat");

        var lines = s.ScreenText().Split('\n');
        Assert.Contains(lines, l => Listed("DISK", 1).IsMatch(l));
        Assert.Contains(lines, l => Listed("BIN", 1).IsMatch(l));
        Assert.Contains(lines, l => Listed("BIG", 20).IsMatch(l));
        // 173K less 1K, 1K and 20K.
        Assert.Contains(romSet == ZxSpectrumP3RomSet.Amstrad41Spanish ? "151K LIBRES" : "151K free", lines);

        Command(s, "load \"big\" code");

        // The editor keeps bank 7 at $C000; BASIC loads to bank 0.
        for (var i = 0; i < big.Length; i++)
        {
            var address = 32768 + i;
            var bank = address < 0xc000 ? 2 : 0;
            Assert.Equal(big[i], s.SpectrumP3.ReadRamBank(bank, address & 0x3fff));
        }
    }

    [Theory]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, Traits = ["Category", "Slow"])]
    public void The_Loader_boots_the_disk_in_drive_A(ZxSpectrumP3RomSet romSet)
    {
        var disk = new Plus3DosDisk().AddProgram("disk", _bootProgram, 10).AddCode("bin", _poke42, 32768);
        var s = KitSession.P3(new ZxSpectrumP3Model(romSet, 1));
        s.BootToMenuP3().RunFrames(5);
        s.SpectrumP3.InsertDisk(0, DskFile.Read(disk.ToDsk()), writeProtected: true);

        s.Press(SpectrumKey.Enter);
        for (var frame = 0; frame < 1500 && s.Peek(40000) != 42; frame += 10)
        {
            s.RunFrames(10);
        }

        output.WriteLine(s.ScreenText());
        Assert.Equal(42, s.Peek(40000));
    }

    /* N4a: +3DOS waits for the motor by the CPU's time, so the motor must keep it too */
    [Theory]
    [InlineData(2)]
    [InlineData(8)]
    [InlineData(24)]
    public void The_disk_is_ready_in_time_at_a_higher_clock(int multiplier)
    {
        var s = Basic(ZxSpectrumP3RomSet.Amstrad41, BlankDisk.Create(BlankDiskType.SingleSided), writeProtected: false);
        s.SpectrumP3.TargetClockMultiplier = multiplier;

        Command(s, "save \"abc\" code 32768,120");
        // The motor stops, and starts again.
        s.RunFrames(300);
        Command(s, "cat");

        Assert.Contains(s.ScreenText().Split('\n'), l => Listed("ABC", 1).IsMatch(l));
    }

    [Fact]
    public void A_CPC_data_disk_is_read_too()
    {
        // Sectors $C1 to $C9, no reserved track: 40 tracks, less the directory.
        var disk = DiskBuilder.Build(40, 1, (_, _) => new TrackSpec(DiskBuilder.Run(0xc1, 9)));
        var s = Basic(ZxSpectrumP3RomSet.Amstrad41, DskFile.Write(disk));
        Command(s, "cat");
        Assert.Contains("178K free", s.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void Drive_B_is_read_on_a_machine_that_has_one()
    {
        var s = Basic(ZxSpectrumP3RomSet.Amstrad41, BlankDisk.Create(BlankDiskType.SingleSided), drives: 2);
        s.SpectrumP3.InsertDisk(
            1, DskFile.Read(new Plus3DosDisk().AddCode("bin", _poke42, 32768).ToDsk()), writeProtected: true);

        Command(s, "cat \"b:\"");

        Assert.Contains(s.ScreenText().Split('\n'), l => Listed("BIN", 1).IsMatch(l));
        Assert.Contains("172K free", s.ScreenText(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, Traits = ["Category", "Slow"])]
    public void What_plus3DOS_saves_is_in_the_file_and_another_machine_loads_it(ZxSpectrumP3RomSet romSet)
    {
        var file = BlankDisk.Create(BlankDiskType.SingleSided);
        var s = Basic(romSet, file, writeProtected: false);
        Enter(s, "10 print 42");
        Command(s, "save \"game\" line 10");
        for (var i = 0; i < 120; i++)
        {
            s.SpectrumP3.WriteRamBank(2, i, (byte)(i * 3));
        }
        Command(s, "save \"bin\" code 32768,120");

        var changes = s.SpectrumP3.TakeDiskChanges(0);
        Assert.NotNull(changes);
        Assert.Null(changes.NewLayout);
        file = changes.ApplyTo(file);

        var second = Basic(romSet, file);
        Command(second, "cat");
        var lines = second.ScreenText().Split('\n');
        Assert.Contains(lines, l => Listed("GAME", 1).IsMatch(l));
        Assert.Contains(lines, l => Listed("BIN", 1).IsMatch(l));
        Command(second, "load \"bin\" code");
        for (var i = 0; i < 120; i++)
        {
            Assert.Equal((byte)(i * 3), second.SpectrumP3.ReadRamBank(2, i));
        }
        // The program starts itself at its line 10.
        Command(second, "load \"game\"");
        Assert.Contains("42", second.ScreenText().Split('\n'));
        Assert.Contains("0 OK, 10:1", second.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_CPC_data_disk_keeps_what_plus3DOS_saves()
    {
        var file = DskFile.Write(DiskBuilder.Build(40, 1, (_, _) => new TrackSpec(DiskBuilder.Run(0xc1, 9))));
        var s = Basic(ZxSpectrumP3RomSet.Amstrad41, file, writeProtected: false);
        Enter(s, "10 print 42");
        Command(s, "save \"data\"");
        file = s.SpectrumP3.TakeDiskChanges(0)!.ApplyTo(file);

        Assert.All(DskFile.Read(file).Tracks, t => Assert.All(t.Sectors, x => Assert.True(x.R >= 0xc1)));
        var second = Basic(ZxSpectrumP3RomSet.Amstrad41, file);
        Command(second, "cat");
        Assert.Contains(second.ScreenText().Split('\n'), l => Listed("DATA", 1).IsMatch(l));
        Assert.Contains("177K free", second.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void FORMAT_lays_down_the_disk_BlankDisk_makes()
    {
        var unformatted = DskFile.Write(DiskBuilder.Build(40, 1, (_, _) => null));
        var s = Basic(ZxSpectrumP3RomSet.Amstrad41, unformatted, writeProtected: false);

        Command(s, "format \"a:\"");

        var formatted = s.SpectrumP3.TakeDiskChanges(0)?.NewLayout;
        Assert.NotNull(formatted);
        var created = DskFile.Read(BlankDisk.Create(BlankDiskType.SingleSidedExtended));
        Assert.Equal((created.CylinderCount, created.SideCount), (formatted.CylinderCount, formatted.SideCount));
        for (var t = 0; t < created.Tracks.Count; t++)
        {
            var expected = created.Tracks[t].Sectors;
            Assert.Equal(expected.Select(x => (x.C, x.H, x.R, x.N)), formatted.Tracks[t].Sectors.Select(x => (x.C, x.H, x.R, x.N)));
            for (var i = 0; i < expected.Count; i++)
            {
                Assert.Equal(expected[i].Data, formatted.Tracks[t].Sectors[i].Data);
            }
        }

        var second = Basic(ZxSpectrumP3RomSet.Amstrad41, DskFile.Write(formatted));
        Command(second, "cat");
        Assert.Contains("173K free", second.ScreenText(), StringComparison.Ordinal);
    }

    private static Regex Listed(string name, int size) => new($@"^{name}\s+\.\s+{size}K$");

    /* +3 BASIC, the menu's second item, with a disk in drive A: */
    private static KitSession Basic(ZxSpectrumP3RomSet romSet, byte[] dsk, int drives = 1, bool writeProtected = true)
    {
        var s = KitSession.P3(new ZxSpectrumP3Model(romSet, drives));
        s.BootToMenuP3().RunFrames(5);
        s.SpectrumP3.InsertDisk(0, DskFile.Read(dsk), writeProtected);
        return s.Press(SpectrumKey.CShift, SpectrumKey.N6).Press(SpectrumKey.Enter).RunFrames(50);
    }

    /*
     * Types a line and runs until its report. ENTER first takes a report away, and the editor draws
     * the screen again before it takes keys. A key typed twice in a row is read once.
     */
    private void Command(KitSession s, string line)
    {
        Enter(s, line);
        for (var frame = 0; frame < 3000 && !ReportOk().IsMatch(s.ScreenText()); frame += 10)
        {
            s.RunFrames(10);
        }
        output.WriteLine(s.ScreenText());
        Assert.Matches(ReportOk(), s.ScreenText());
    }

    private static void Enter(KitSession s, string line)
    {
        if (ReportOk().IsMatch(s.ScreenText()))
        {
            s.Press(SpectrumKey.Enter).RunFrames(60);
        }
        Assert.DoesNotMatch(ReportOk(), s.ScreenText());
        s.TypeText(line).Press(SpectrumKey.Enter).RunFrames(20);
    }

    [GeneratedRegex(@"^0 OK, \d+:\d+$", RegexOptions.Multiline)]
    private static partial Regex ReportOk();
}
