// The disks of the current Klive IDE's test/zxSpectrum/p3-rom-sets.test.ts and the reading half of
// test/sp128-hw/plus3-disk/ (blank-disks, plus3dos-oracle), commit 9189b86a72 (ZX Spectrum +2A/+3 plan,
// Q4): +3DOS in the real ROMs is the oracle, and drives the controller. What it writes comes with the
// plan's step 7.

using System.Text.RegularExpressions;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

public partial class Plus3DosTests(ITestOutputHelper output)
{
    /* LD A,42 / LD (40000),A / RET */
    private static readonly byte[] _poke42 = [0x3e, 0x2a, 0x32, 0x40, 0x9c, 0xc9];

    /* 10 LOAD "bin" CODE: RANDOMIZE USR 32768 */
    private static readonly byte[] _bootProgram = Plus3DosDisk.Line(
        10,
        [0xef, .. "\"bin\""u8, 0xaf, (byte)':', 0xf9, 0xc0, .. "32768"u8, 0x0e, 0x00, 0x00, 0x00, 0x80, 0x00]);

    public static TheoryData<ZxSpectrumP3RomSet> RomSets => [.. Enum.GetValues<ZxSpectrumP3RomSet>()];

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
    [MemberData(nameof(RomSets))]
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
    [MemberData(nameof(RomSets))]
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

    private static Regex Listed(string name, int size) => new($@"^{name}\s+\.\s+{size}K$");

    /* +3 BASIC, the menu's second item, with a disk in drive A: */
    private static KitSession Basic(ZxSpectrumP3RomSet romSet, byte[] dsk, int drives = 1)
    {
        var s = KitSession.P3(new ZxSpectrumP3Model(romSet, drives));
        s.BootToMenuP3().RunFrames(5);
        s.SpectrumP3.InsertDisk(0, DskFile.Read(dsk), writeProtected: true);
        return s.Press(SpectrumKey.CShift, SpectrumKey.N6).Press(SpectrumKey.Enter).RunFrames(50);
    }

    /*
     * Types a line and runs until its report. ENTER first takes a report away, and the editor draws
     * the screen again before it takes keys. A key typed twice in a row is read once.
     */
    private void Command(KitSession s, string line)
    {
        if (ReportOk().IsMatch(s.ScreenText()))
        {
            s.Press(SpectrumKey.Enter).RunFrames(60);
        }
        Assert.DoesNotMatch(ReportOk(), s.ScreenText());
        s.TypeText(line).Press(SpectrumKey.Enter);
        for (var frame = 0; frame < 3000 && !ReportOk().IsMatch(s.ScreenText()); frame += 10)
        {
            s.RunFrames(10);
        }
        output.WriteLine(s.ScreenText());
        Assert.Matches(ReportOk(), s.ScreenText());
    }

    [GeneratedRegex(@"^0 OK, \d+:\d+$", RegexOptions.Multiline)]
    private static partial Regex ReportOk();
}
