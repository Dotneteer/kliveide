// Ported from the current Klive IDE's test/spectrum-kit/ (floating-bus, halt2int, ula-pictures,
// visual and timing-tests-128k .test.ts), commit f0f84414ca: their 128K tests (ZX Spectrum 128K
// plan, Q3). The programs report their own results or draw a real machine's picture; the current
// kit's published pictures are Klive's own output, so they are not compared here.

using System.Globalization;
using System.Text.RegularExpressions;
using Klive.Emulation.Spectrum;
using Xunit;
using static Klive.Emulation.Tests.SpectrumKit.PictureTests;

namespace Klive.Emulation.Tests.SpectrumKit;

[Trait("Category", "Slow")]
public partial class Sp128KitTests
{
    private const int Black = 0, Blue = 1, Red = 2, Magenta = 3, Green = 4, Cyan = 5, Yellow = 6, White = 7;

    /*
     * The floating bus: Float128K (Mark Woodmass, 2008) lists what an IN from an unattached port
     * reads at each T-state. On the 128K the ULA's reads start at 14,364: a bitmap, its attribute,
     * the next bitmap and attribute, then the bus idles ($FF) for four T-states.
     */
    [Fact]
    public void Float128K_shows_the_ULAs_reads_from_14364_on()
    {
        var s = KitSession.Sp128();
        s.LoadTape("float128k/Float128K (2008-04-02)(Woodmass, Mark)[!].tap");
        s.RunFrames(3000);
        s.SavePicture("float128k");
        var table = FloatRows().Matches(s.ScreenText()).ToDictionary(m => int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), m => int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture));
        Assert.True(table.Count > 15, $"{table.Count} rows");
        foreach (var (tact, value) in table)
        {
            var phase = tact - 14364;
            var reading = phase >= 0 && phase % 8 < 4;
            Assert.True(value == 255 != reading, $"{tact}: {value}");
        }
    }

    /*
     * HALT2INT v3 (Mark Woodmass, 2022), its 128K build: when a HALT reaches its interrupt, and
     * where the floating bus is read, compared by the program with its own tables of a real early
     * and a real late 128K.
     */
    [Theory]
    [InlineData(false, "Float: Early    HALT: Early")]
    [InlineData(true, "Float: Late     HALT: Late")]
    public void HALT2INT_128_matches_the_programs_own_tables(bool late, string verdict)
    {
        var s = KitSession.Sp128(lateTiming: late);
        s.LoadTape("halt2int/halt2int128.tap");
        s.RunFrames(3000);
        s.SavePicture($"halt2int-128k-{(late ? "late" : "early")}");
        Assert.Contains(verdict, s.ScreenText(), StringComparison.Ordinal);
    }

    /*
     * ULA 128 Timing Test (azesmbog, 2012): a picture drawn by timed border writes over the border
     * and the paper. The rows are transcribed from the program's expected screen on its ZXE wiki
     * page, which the real 128K's and +2's photos there show too.
     */
    private static readonly Dictionary<int, (int From, int Colour)[]> _ula128Rows = new()
    {
        [24] = [(0, Blue), (24, Black), (48, Blue), (72, Red), (96, Black), (144, Magenta), (168, Black), (192, Green), (216, Black), (240, Cyan), (264, Black), (312, Yellow), (336, Black)],
        [30] = [(0, Blue), (24, Black), (48, Blue), (72, Red), (96, Black), (120, Magenta), (192, Green), (216, Cyan), (288, Yellow)],
        [60] = [(0, Black), (16, Blue), (72, Red), (120, Magenta), (144, Black), (146, White), (166, Black), (168, Magenta), (192, Green), (216, Cyan), (288, Black), (290, White), (302, Black), (304, Yellow), (344, Black)],
        [100] = [(0, Black), (16, Red), (40, Black), (48, Yellow), (64, Black), (66, Red), (86, Black), (88, Yellow), (96, Black), (98, Red), (118, Black), (120, Yellow), (128, Black), (130, Red), (150, Black), (152, Yellow), (160, Black), (162, Red), (182, Black), (184, Yellow), (192, Black), (194, Red), (214, Black), (216, Yellow), (224, Black), (226, Red), (246, Black), (248, Yellow), (256, Black), (258, Red), (278, Black), (280, Yellow), (288, Black), (290, Red), (304, Black)],
        [140] = [(0, Black), (48, Yellow), (302, Black)],
        [200] = [(0, Black), (24, Blue), (56, Black), (88, Blue), (120, Black), (160, Blue), (224, Black), (280, Blue), (312, Black)],
        [240] = [(0, Black), (24, Red), (56, Black), (88, Red), (120, Black), (216, Red), (256, Black), (280, Red), (312, Black)],
    };

    [Fact]
    public void ULA_128_Timing_Test_draws_the_real_machines_picture()
    {
        var s = Run("ula128-timing/ULA 128 Timing Test (2012-10-06)(azesmbog)[!].tap", "ula128-timing");
        foreach (var (y, runs) in _ula128Rows)
        {
            Assert.True(runs.SequenceEqual(Row(s, y)), $"row {y}: {string.Join(' ', Row(s, y))}");
        }
    }

    /*
     * IR Contention 128 (Mark Woodmass, 2023): on a real 128K, as on the 48K, the four bars in the
     * lower border are the top border's, as the machine's photo on the wiki shows.
     */
    [Fact]
    public void IR_Contention_128_draws_the_lower_borders_bars_as_the_top_borders()
    {
        var s = Run("ir-contention-128/IR Contention 128 (2023-07-02)(Woodmass, Mark)[!].tap", "ir-contention-128");
        var top = Row(s, 8);
        Assert.Equal(4, top.Count(run => run.Colour != Black));
        for (var y = 240; y < 287; y++)
        {
            Assert.True(top.SequenceEqual(Row(s, y)), $"row {y}");
        }
    }

    /*
     * The 128K programs that only draw: each runs, and its picture goes to .local/spectrum-kit/ for
     * a check by eye against its ZXE wiki page. snow128+ shows snow on a real 128K: with the snow
     * effect on and off, its pictures differ.
     */
    public static TheoryData<string, string, bool> DrawingPrograms => new()
    {
        { "snow-tests-snow128", "snow-tests/SnowTests/snow128+.tap", true },
        { "snow-tests-ula128", "snow-tests/SnowTests/ula128.tap", false },
        { "snow128n", "snow128n/snow128n.tap", false },
        { "ula-snow-crash", "ula-snow-crash/ULA Snow Crash (2018-02-06)(Panov, Astamur)[!].tap", false },
    };

    [Theory]
    [MemberData(nameof(DrawingPrograms))]
    public void A_drawing_program_runs_and_snows_where_a_real_128K_does(string name, string file, bool snows)
    {
        var withSnow = Run(file, name, snow: true).ScreenHash();
        if (snows)
        {
            var without = Run(file, $"{name}-nosnow", snow: false).ScreenHash();
            Assert.NotEqual(withSnow, without);
        }
    }

    /*
     * ZX Spectrum Timing Tests - 128K v1.0 (Richard and Tim Butler, 2015), an .szx snapshot: the 48K
     * suite's tests on the 128K in 48K mode, each compared by the program with its authors' real
     * 128K, a late-timing machine. A test that fails waits for a key; one that passes does not. The
     * run presses a key only when the program asks for one, for a single frame: test 15 counts
     * interrupts that run the ROM's keyboard scan, and a key held through it changes the count. The
     * program stops after test 34.
     */
    private const string TimingTests128K = "timing-tests-128k/ZX Spectrum Timing Tests - 128K v1.0 (2015-03-30)(Butler, Richard; Butler, Tim)[!].szx";

    [Fact]
    public void Timing_Tests_128K_passes_every_test_with_late_timing()
    {
        var (results, last) = RunTimingTests(late: true);
        Assert.Empty(results.Where(r => r.Value == "Fail").Select(r => r.Key));
        Assert.True(results.Count > 30, $"{results.Count} results");
        Assert.Contains("Test 34 {Contended}", last, StringComparison.Ordinal);
    }

    [Fact]
    public void Timing_Tests_128K_fails_contended_tests_with_early_timing()
    {
        var (results, _) = RunTimingTests(late: false);
        Assert.Contains(results, r => r.Value == "Fail" && r.Key.EndsWith(" Contended", StringComparison.Ordinal));
    }

    private static (Dictionary<string, string> Results, string Last) RunTimingTests(bool late)
    {
        var s = KitSession.Sp128();
        s.LoadSnapshot(TimingTests128K);
        // The snapshot's own timing is the standard one: the late timing goes on afterwards.
        s.Spectrum128.LateTiming = late;
        s.RunFrames(100);
        s.Press(SpectrumKey.Enter);
        var pages = s.PageThrough(
            text => TimingTestsDone().IsMatch(text),
            frames: 300,
            maxPages: 200,
            prompt: text => TimingTestsPrompt().IsMatch(text));
        s.SavePicture($"timing-tests-128k-{(late ? "late" : "early")}");
        var results = new Dictionary<string, string>();
        foreach (var page in pages)
        {
            foreach (Match m in TimingTestOutcome().Matches(page))
            {
                results[$"{m.Groups[1].Value} {m.Groups[2].Value}"] = m.Groups[3].Value;
            }
        }
        return (results, pages[^1]);
    }

    private static KitSession Run(string file, string name, bool snow = true)
    {
        var s = KitSession.Sp128(snow: snow);
        s.LoadTape(file);
        s.RunFrames(2000);
        s.SavePicture(name);
        return s;
    }

    [GeneratedRegex(@"^(\d{5})\s+(\d+)\s*$", RegexOptions.Multiline)]
    private static partial Regex FloatRows();

    [GeneratedRegex(@"Test 34 \{Contended\}(.|\n)*(Pass|Fail)")]
    private static partial Regex TimingTestsDone();

    [GeneratedRegex(@"Press any key|scroll\?")]
    private static partial Regex TimingTestsPrompt();

    [GeneratedRegex(@"Test (\d+) \{(Uncontended|Contended)\}\n(?:[^\n]*\n){0,3}?R=\d+\s+loop=\d+\s+sp=\d+\s+(Pass|Fail)")]
    private static partial Regex TimingTestOutcome();
}
