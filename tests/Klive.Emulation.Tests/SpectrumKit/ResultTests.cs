// Ported from the current Klive IDE's test/spectrum-kit/ (timing-tests-48k, halt2int,
// floating-bus, bobrowski and timing-test .test.ts), commit f0f84414ca: their 48K tests (ZX
// Spectrum 48K plan, Q3). The programs report their own results, checked against real machines;
// the current kit's published pictures are Klive's own output, so they are not compared here.

using System.Globalization;
using System.Text.RegularExpressions;
using Klive.Emulation.Spectrum;
using Xunit;

namespace Klive.Emulation.Tests.SpectrumKit;

[Trait("Category", "Slow")]
public partial class ResultTests
{
    /*
     * ZX Spectrum Timing Tests - 48K v1.0 (Richard and Tim Butler, 2010): 35 tests of instruction
     * and contention timing, each compared by the program with a real 48K's results. It loads with
     * its own loader, at the real tape speed.
     */
    [Fact]
    public void Timing_Tests_48K_passes_every_test()
    {
        var s = new KitSession();
        s.LoadTape("timing-tests-48k/ZX Spectrum Timing Tests - 48K v1.0 (2010-04-14)(Butler, Richard; Butler, Tim)[!].tap", slow: true);
        s.RunFrames(8000);
        s.Press(SpectrumKey.Enter);
        var contended = "";
        var pages = s.PageThrough(
            text => text.Contains("All Tests Complete", StringComparison.Ordinal) || text.Contains("tests failed", StringComparison.Ordinal),
            frames: 400,
            onPage: text =>
            {
                if (contended.Length == 0 && ContendedTest23().IsMatch(text))
                {
                    contended = text;
                }
            });
        s.SavePicture("timing-tests-48k");
        Assert.Contains("All Tests Complete 100% Pass", pages[^1], StringComparison.Ordinal);
        Assert.Contains("Test 23 {Contended}", contended, StringComparison.Ordinal);
    }

    /*
     * HALT2INT v3 (Mark Woodmass, 2022): when a HALT reaches its interrupt, and where the floating
     * bus is read. The program compares its results with its own tables of a real early and a real
     * late machine. Its author's photos of both real 48Ks (halt2int/Real 48k (early).png and
     * (late).png) are transcribed here.
     */
    private const string Early48K = """
        Float: Early    HALT: Early
        ADDR  CYCLE R   ADDR  CYCLE R
        16384/12000:0C  32767/12000:0C
        32768/12000:0C  49151/12000:0C
        49152/12000:0C  65535/12000:0C

        16384/14335:44  32767/14335:43
        32768/14335:45  49151/14335:45
        49152/14335:45  65535/14335:45

        16384/14336:44  32767/14336:43
        32768/14336:44  49151/14336:44
        49152/14336:44  65535/14336:44

        16384/14562:1C  32767/14562:0B
        32768/14562:0C  49151/14562:0C
        49152/14562:0C  65535/14562:0C

        16384/57239:5D  32767/57239:5D
        32768/57239:5F  49151/57239:5F
        49152/57239:5F  65535/57239:5F
        """;

    private const string Late48K = """
        Float: Late     HALT: Late
        ADDR  CYCLE R   ADDR  CYCLE R
        16384/12000:0C  32767/12000:0C
        32768/12000:0C  49151/12000:0C
        49152/12000:0C  65535/12000:0C

        16384/14335:45  32767/14335:45
        32768/14335:45  49151/14335:45
        49152/14335:45  65535/14335:45

        16384/14336:44  32767/14336:43
        32768/14336:44  49151/14336:44
        49152/14336:44  65535/14336:44

        16384/14562:1C  32767/14562:0B
        32768/14562:0C  49151/14562:0C
        49152/14562:0C  65535/14562:0C

        16384/57239:5E  32767/57239:5F
        32768/57239:5F  49151/57239:5F
        49152/57239:5F  65535/57239:5F
        """;

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void HALT2INT_shows_the_real_48Ks_photo(bool late)
    {
        var s = new KitSession(lateTiming: late);
        s.LoadTape("halt2int/halt2int.tap");
        s.RunFrames(3000);
        s.SavePicture($"halt2int-48k-{(late ? "late" : "early")}");
        Assert.Contains((late ? Late48K : Early48K).ReplaceLineEndings("\n"), s.ScreenText(), StringComparison.Ordinal);
    }

    /*
     * The floating bus: Float48K (Mark Woodmass, 2008) lists what an IN from an unattached port
     * reads at each T-state; FloatSpy v0.33 (RAMSOFT, 2002) finds the ULA type from it. From the
     * first bitmap read on, the ULA reads a bitmap, its attribute, the next bitmap and attribute,
     * then the bus idles ($FF) for four T-states.
     */
    [Fact]
    public void Float48K_shows_the_ULAs_reads_from_14338_on()
    {
        var s = new KitSession();
        s.LoadTape("float48k/Float48K (2008-03-24)(Woodmass, Mark)[!].tap");
        s.RunFrames(3000);
        s.SavePicture("float48k");
        var table = FloatRows().Matches(s.ScreenText()).ToDictionary(m => int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), m => int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture));
        Assert.True(table.Count > 15, $"{table.Count} rows");
        foreach (var (tact, value) in table)
        {
            var phase = tact - 14338;
            var reading = phase >= 0 && phase % 8 < 4;
            Assert.True(value == 255 != reading, $"{tact}: {value}");
        }
    }

    [Fact]
    public void FloatSpy_finds_a_48K_ULA()
    {
        var s = new KitSession();
        s.LoadTape("floating-spy/floatspy.tap");
        s.RunFrames(1500);
        s.SavePicture("floatspy-48k");
        Assert.Matches("ULA TYPE: 48K", s.ScreenText());
    }

    /*
     * Jan Bobrowski's Border Time and Screen Time (2011). Each repeats one action at a T-state shown
     * on the screen (Q and A change it) and draws its effect at the top left of the paper. They
     * number a machine cycle one higher than the WoS FAQ does.
     *
     * Border Time: the I/O cycle ends 4 T-states after it starts at 14,335-14,338: the program's
     * 14,336-14,339 change the border at the paper's left edge (x 48), 14,340 one chunk (8 pixels)
     * to the right, 14,335 one to the left.
     */
    [Fact]
    public void Border_Time_lands_the_FAQs_OUT_window_on_the_papers_left_edge()
    {
        var s = new KitSession();
        s.LoadTape("border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap");
        s.RunFrames(1500);
        Assert.Contains("14112 + 224 = 14336", s.ScreenText(), StringComparison.Ordinal);
        s.SavePicture("border-time-14336");
        // The border line above the paper is the picture's row 47.
        const int row = 47;
        Step(s, SpectrumKey.A);
        int[] expected = [40, 48, 48, 48, 48, 56];
        for (var i = 0; i < expected.Length; i++)
        {
            var tstate = 14335 + i;
            Assert.Contains($"= {tstate}", s.ScreenText(), StringComparison.Ordinal);
            Assert.True(FirstChange(s, row) == expected[i], $"{tstate}: {FirstChange(s, row)}");
            Step(s, SpectrumKey.Q);
        }
    }

    /*
     * Screen Time: a write to $4000 in the write cycle shown. A write cycle at 14,334 (the
     * program's 14,335) is in the RAM in time for the ULA's read; one at 14,335 (its 14,336) is not.
     */
    [Fact]
    public void Screen_Time_reads_a_write_at_14334_but_not_one_at_14335()
    {
        var s = new KitSession();
        s.LoadTape("screen-time/Screen Time (2011-08-20)(Bobrowski, Jan)[!].tap");
        s.RunFrames(1500);
        Assert.Contains("14335", s.ScreenText(), StringComparison.Ordinal);
        s.SavePicture("screen-time-14335");
        // $4000's cell: the picture's row 48, columns 48-55.
        var paper = s.PictureRgb(60, 100);
        bool CellShowsInk() => Enumerable.Range(0, 8).Any(i => s.PictureRgb(48, 48 + i) != paper);
        Assert.True(CellShowsInk(), "14335");
        Step(s, SpectrumKey.Q);
        Assert.Contains("14336", s.ScreenText(), StringComparison.Ordinal);
        Assert.False(CellShowsInk(), "14336");
    }

    /*
     * Timing Test v0.3 (Patrik Rak, 2013): test 0 times a NOP at $7FFF, in contended memory, from
     * 8 T-states before the first contended T-state the program expects (base=14328 on the 48K).
     * Each duration is 4 plus the WoS 48K FAQ's delay, 6,5,4,3,2,1,0,0.
     */
    [Fact]
    public void Timing_Test_0_times_a_contended_NOP_as_the_FAQ_says()
    {
        var s = new KitSession();
        s.LoadTape("timing-test/timingtest-0.3/timing.tap");
        s.RunFrames(300);
        s.Press(SpectrumKey.N0);
        s.Press(SpectrumKey.Enter);
        s.RunFrames(1500);
        s.SavePicture("timing-test-0");
        var rows = TimingRows().Matches(s.ScreenText()).ToDictionary(
            m => int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture),
            m => m.Groups[2].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(v => int.Parse(v, CultureInfo.InvariantCulture)).ToArray());
        Assert.Equal([4, 4, 4, 4, 4, 4, 4, 4], rows[14328]);
        for (var t = 14336; t <= 14376; t += 8)
        {
            Assert.Equal([10, 9, 8, 7, 6, 5, 4, 4], rows[t]);
        }
    }

    /* The first column of a row that differs from the column before it */
    private static int FirstChange(KitSession s, int row)
    {
        for (var col = 1; col < 352; col++)
        {
            if (s.PictureRgb(row, col) != s.PictureRgb(row, 0))
            {
                return col;
            }
        }
        return -1;
    }

    private static void Step(KitSession s, SpectrumKey key)
    {
        s.Press(key);
        s.RunFrames(100);
    }

    [GeneratedRegex(@"Test 23 \{Contended\}(?:\n[^\n]*){1,3}?Pass")]
    private static partial Regex ContendedTest23();

    [GeneratedRegex(@"^(\d{5})\s+(\d+)\s*$", RegexOptions.Multiline)]
    private static partial Regex FloatRows();

    [GeneratedRegex(@"^(\d{5})((?:\s+\d+){8})\s*$", RegexOptions.Multiline)]
    private static partial Regex TimingRows();
}
