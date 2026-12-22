// Ported from the current Klive IDE's test/spectrum-kit/ula-pictures.test.ts, commit 9189b86a72: its
// +2A/+3 test (ZX Spectrum +2A/+3 plan, Q5).

using Klive.Emulation.Machines.ZxSpectrumP3;
using Xunit;
using static Klive.Emulation.Tests.SpectrumKit.PictureTests;

namespace Klive.Emulation.Tests.SpectrumKit;

[Trait("Category", "Slow")]
public class P3KitTests
{
    private const int Black = 0, Blue = 1, Red = 2, Magenta = 3, Green = 4, Cyan = 5, Yellow = 6, White = 7;

    /*
     * ULA 128E +3 Test (azesmbog, 2012): a picture drawn by timed border writes over the border and
     * the paper. The rows are transcribed from the program's expected screen on its ZXE wiki page,
     * which the real +3's photo there shows too.
     */
    private static readonly Dictionary<int, (int From, int Colour)[]> _rows = new()
    {
        // The top border: "ULA128", drawn by border writes only.
        [24] = [(0, Blue), (24, Black), (48, Blue), (72, Red), (96, Black), (144, Magenta), (168, Black), (192, Green), (216, Black), (240, Cyan), (264, Black), (312, Yellow), (336, Black)],
        [56] = [(0, Blue), (72, Red), (120, Magenta), (144, Black), (146, White), (166, Black), (168, Magenta), (192, Green), (216, Cyan), (288, Black), (304, Yellow)],
        [152] = [(0, White), (86, Black), (88, White), (158, Black), (160, Yellow), (182, Black), (184, White), (254, Black), (256, White), (344, Black)],
        // "TEST", across the paper's edges into the border.
        [200] = [(0, Black), (24, Blue), (56, Black), (88, Blue), (120, Black), (160, Blue), (224, Black), (280, Blue), (312, Black)],
        [236] = [(0, Black), (24, Red), (56, Black), (88, Red), (120, Black), (208, Red), (256, Black), (280, Red), (312, Black)],
    };

    [Fact]
    public void ULA_128E_plus3_Test_draws_the_real_machines_picture()
    {
        var s = KitSession.P3(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 0));
        s.LoadTape("ula128e-plus3/ULA 128E +3 Test (2012-10-10)(azesmbog)[!].tap");
        s.RunFrames(2000);
        s.SavePicture("ula128e-plus3");

        foreach (var (y, runs) in _rows)
        {
            Assert.True(runs.SequenceEqual(Row(s, y)), $"row {y}: {string.Join(' ', Row(s, y))}");
        }
    }
}
