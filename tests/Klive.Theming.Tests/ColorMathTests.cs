using Avalonia.Media;
using Xunit;

namespace Klive.Theming.Tests;

public class ColorMathTests
{
    [Fact]
    public void Black_on_white_has_the_highest_contrast_and_a_color_on_itself_the_lowest()
    {
        Assert.Equal(21, ColorMath.ContrastRatio(Colors.Black, Colors.White), precision: 6);
        Assert.Equal(1, ColorMath.ContrastRatio(Colors.Teal, Colors.Teal), precision: 6);
    }

    [Fact]
    public void A_known_contrast_ratio_matches()
    {
        // #767676 on white is the classic 4.54:1, the lightest gray that passes 4.5:1.
        Assert.Equal(4.54, ColorMath.ContrastRatio(Color.Parse("#767676"), Colors.White), precision: 2);
    }

    // Sharma, Wu and Dalal, "The CIEDE2000 Color-Difference Formula" (2005), test data pairs 1, 7,
    // 17 and 25, which cover the hue-angle special cases.
    [Theory]
    [InlineData(50, 2.6772, -79.7751, 50, 0, -82.7485, 2.0425)]
    [InlineData(50, 0, 0, 50, -1, 2, 2.3669)]
    [InlineData(50, 2.5, 0, 56, -27, -3, 31.9030)]
    [InlineData(60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644)]
    public void DeltaE2000_matches_the_published_test_data(
        double l1, double a1, double b1, double l2, double a2, double b2, double expected) =>
        Assert.Equal(expected, ColorMath.DeltaE2000(l1, a1, b1, l2, a2, b2), precision: 4);

    [Fact]
    public void WithAlpha_keeps_the_color_and_sets_the_opacity()
    {
        var color = ColorMath.WithAlpha(Color.Parse("#45A5E6"), 18);

        Assert.Equal(Color.FromArgb(46, 0x45, 0xA5, 0xE6), color);
    }
}
