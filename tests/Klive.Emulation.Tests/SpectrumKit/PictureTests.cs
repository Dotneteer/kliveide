// Ported from the current Klive IDE's test/spectrum-kit/ula-pictures.test.ts and visual.test.ts,
// commit f0f84414ca: their 48K tests (ZX Spectrum 48K plan, Q3). A picture is compared with a real
// machine's picture, never with a golden recorded from Klive.

using Xunit;

namespace Klive.Emulation.Tests.SpectrumKit;

[Trait("Category", "Slow")]
public class PictureTests
{
    private const int Black = 0, Blue = 1, Red = 2, Magenta = 3, Green = 4, Cyan = 5, White = 7;

    /*
     * ULA 48 Simple Test (azesmbog, 2012): a picture drawn by timed border writes over the border and
     * the paper; a timing error puts stripes in the wrong place. The rows are transcribed from the
     * program's expected screen on its ZXE wiki page. Colours are compared by ZX colour (0-7).
     */
    private static readonly Dictionary<int, (int From, int Colour)[]> _ula48Rows = new()
    {
        [26] = [(0, Blue), (24, Black), (48, Blue), (72, Red), (96, Black), (144, Magenta), (168, Black), (216, Green), (240, Black), (264, Green), (288, Black), (312, Cyan), (336, Black)],
        [44] = [(0, Blue), (24, Black), (48, Blue), (72, Red), (96, Black), (120, Magenta), (192, Black), (216, Green), (288, Black), (312, Cyan), (336, Black)],
        [56] = [(0, Blue), (72, Red), (120, Magenta), (144, Black), (146, White), (166, Black), (168, Magenta), (192, Black), (194, White), (262, Black), (264, Green), (288, Cyan)],
        [70] = [(0, Black), (48, White), (304, Black)],
        [100] = [(0, Blue), (24, Black), (48, Blue), (72, White), (80, Blue), (96, White), (104, Blue), (120, White), (128, Blue), (144, White), (152, Blue), (168, White), (176, Blue), (190, White), (236, Blue), (252, White), (272, Blue), (296, Black), (304, White), (312, Blue), (336, Black)],
        [180] = [(0, Red), (88, Magenta), (160, Blue), (256, Green), (336, Black)],
        [230] = [(0, Black), (24, Red), (56, White), (88, Magenta), (112, White), (192, Blue), (256, White), (280, Green), (312, Black)],
    };

    [Fact]
    public void ULA_48_Simple_Test_draws_the_real_machines_picture()
    {
        var s = Run("ula48-simple/ULA 48 Simple Test (2012-10-06)(azesmbog)[!].tap", "ula48-simple");
        foreach (var (y, runs) in _ula48Rows)
        {
            Assert.True(runs.SequenceEqual(Row(s, y)), $"row {y}: {string.Join(' ', Row(s, y))}");
        }
    }

    /*
     * IR Contention (Mark Woodmass, 2023): code with IR in contended memory runs through the display;
     * on a real 48K "the 4 bars in lower border are symmetrical to those in top border", as the
     * machine's photo on the wiki shows.
     */
    [Fact]
    public void IR_Contention_draws_the_lower_borders_bars_as_the_top_borders()
    {
        var s = Run("ir-contention/IR Contention (2023-01-08)(Woodmass, Mark)[!].tap", "ir-contention");
        var top = Row(s, 8);
        Assert.Equal(4, top.Count(run => run.Colour != Black));
        for (var y = 240; y < 287; y++)
        {
            Assert.True(top.SequenceEqual(Row(s, y)), $"row {y}");
        }
    }

    /*
     * The programs that only draw and have no real-machine picture checked yet: each runs, and its
     * picture goes to .local/spectrum-kit/ for a check by eye against the photos and videos on its
     * ZXE wiki page. Those that show snow on a real machine must show some here: with the snow
     * effect on and off, their pictures differ. Snow48 var b51 shows none since the refresh stopped
     * being contended; no real-machine video of it exists.
     */
    public static TheoryData<string, string, bool> DrawingPrograms => new()
    {
        { "snow", "snow/Snow (2014-01-16)(Hikaru)[!].tap", true },
        // Asks for a cycle to test ("Cycle:"); the picture is its prompt.
        { "snow-contention", "snow-contention/Snow Contention (2009-06-20)(Woodmass, Mark)[!].tap", false },
        { "snow-hold", "snow-hold/snowhold.tap", true },
        // Shows no difference with snow off: to be checked by eye against its wiki video.
        { "snow-r", "snow-r/Snow R (2022-10-20)(Neo Spectruman)[!].tap", false },
        { "snow-tests-snow", "snow-tests/SnowTests/snow.tap", true },
        { "snow-tests-snow48", "snow-tests/SnowTests/snow48+.tap", true },
        { "snow48", "snow48/Snow48 (2021-09-13)(azesmbog)[!].tap", true },
        { "snow48-1", "snow48/Snow48 (var b) (2021-09-12)(azesmbog)[!].tap", true },
        { "snow48-2", "snow48/Snow48 (var b2) (2021-09-12)(azesmbog)[!].tap", true },
        { "snow48-3", "snow48/Snow48 (var b3) (2021-09-12)(azesmbog)[!].tap", true },
        { "snow48-4", "snow48/Snow48 (var b5) (2021-09-13)(azesmbog)[!].tap", true },
        { "snow48-5", "snow48/Snow48 (var b51) (2021-09-14)(azesmbog)[!].tap", false },
        { "snow48-6", "snow48/Snow48 (var b52) (2021-09-15)(azesmbog)[!].tap", true },
        { "snow48-7", "snow48/Snow48 (var b6) (2021-09-15)(azesmbog)[!].tap", true },
        { "snow48-8", "snow48/Snow48 (var b7) (2021-09-16)(azesmbog)[!].tap", true },
        { "snow48-9", "snow48/Snow48 (var b9) (2021-09-17)(azesmbog)[!].tap", true },
        { "snow48-10", "snow48/Snow48 (var c0) (2021-09-18)(azesmbog)[!].tap", true },
    };

    [Theory]
    [MemberData(nameof(DrawingPrograms))]
    public void A_drawing_program_runs_and_snows_where_a_real_machine_does(string name, string file, bool snows)
    {
        var withSnow = Run(file, name, snow: true).ScreenHash();
        if (snows)
        {
            var without = Run(file, $"{name}-nosnow", snow: false).ScreenHash();
            Assert.NotEqual(withSnow, without);
        }
    }

    /* 1stint.rom (Peter Helcmanovsky, 2022, MIT) measures the T-states from the reset to the first interrupt */
    [Fact]
    public void Time_to_First_INT_runs_as_the_48Ks_ROM()
    {
        var s = new KitSession(rom: File.ReadAllBytes(Path.Combine(KitSession.KitFolder, "time-to-first-int", "1stint.rom")));
        s.RunFrames(200);
        s.SavePicture("time-to-first-int");
        Assert.NotEmpty(s.ScreenText().Trim());
    }

    private static KitSession Run(string file, string name, bool snow = true)
    {
        var s = new KitSession(snow: snow);
        s.LoadTape(file);
        s.RunFrames(2000);
        s.SavePicture(name);
        return s;
    }

    /* A ZX colour, brightness ignored */
    internal static int ZxColour(int rgb)
    {
        static int On(int v) => v > 0x40 ? 1 : 0;
        return (On(rgb >> 16) * 2) + (On((rgb >> 8) & 0xff) * 4) + On(rgb & 0xff);
    }

    /* A picture row as runs of ZX colours */
    internal static List<(int From, int Colour)> Row(KitSession s, int y)
    {
        var runs = new List<(int From, int Colour)>();
        for (var x = 0; x < 352; x++)
        {
            var colour = ZxColour(s.PictureRgb(y, x));
            if (runs.Count == 0 || runs[^1].Colour != colour)
            {
                runs.Add((x, colour));
            }
        }
        return runs;
    }
}
