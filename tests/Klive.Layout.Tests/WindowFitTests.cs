using Xunit;

namespace Klive.Layout.Tests;

/// <summary>A saved window put on the screens connected now (UI shell plan, S3).</summary>
public class WindowFitTests
{
    // A 1920 × 1080 screen with a 25-pixel menu bar, and a 2560 × 1440 one to its right.
    private static readonly ScreenArea _main = new(0, 25, 1920, 1055);
    private static readonly ScreenArea _right = new(1920, 0, 2560, 1440);

    private static SavedWindow Window(int x, int y, double width, double height, bool maximized = false) =>
        new() { X = x, Y = y, Width = width, Height = height, IsMaximized = maximized };

    // S3
    [Fact]
    public void A_window_whole_on_a_screen_stays_where_it_is()
    {
        var onMain = Window(100, 100, 1280, 800);
        var onRight = Window(2400, 300, 1600, 1000);

        Assert.Equal(onMain, WindowFit.Fit(onMain, [_main, _right]));
        Assert.Equal(onRight, WindowFit.Fit(onRight, [_main, _right]));
    }

    // S3
    [Fact]
    public void A_window_whose_screen_is_gone_moves_onto_the_nearest_one_keeping_its_size()
    {
        // It was on the right-hand screen, now unplugged: it comes to the main screen's right edge.
        var fitted = WindowFit.Fit(Window(2400, 300, 1280, 800, maximized: true), [_main]);

        Assert.Equal(Window(1920 - 1280, 1080 - 800, 1280, 800, maximized: true), fitted);

        // Above and to the left of every screen: to the top left corner.
        Assert.Equal(Window(0, 25, 640, 480), WindowFit.Fit(Window(-3000, -2000, 640, 480), [_main, _right]));
    }

    // S3
    [Fact]
    public void A_window_larger_than_its_screen_shrinks_to_fit_it()
    {
        var fitted = WindowFit.Fit(Window(1920 + 100, 50, 2400, 1400), [_main]);

        Assert.Equal(Window(0, 25, 1920, 1055), fitted);
    }

    // S3
    [Fact]
    public void A_window_partly_off_the_screens_moves_onto_the_screen_it_is_most_on()
    {
        // Mostly on the main screen, hanging over its bottom.
        Assert.Equal(Window(200, 1080 - 600, 800, 600), WindowFit.Fit(Window(200, 900, 800, 600), [_main, _right]));

        // Over the edge between the screens, mostly on the right one.
        Assert.Equal(Window(1920, 100, 1000, 700), WindowFit.Fit(Window(1720, 100, 1000, 700), [_main, _right]));

        // Over the main screen's menu bar.
        Assert.Equal(Window(300, 25, 800, 600), WindowFit.Fit(Window(300, 0, 800, 600), [_main]));
    }

    // S3
    [Fact]
    public void Sizes_are_device_independent_pixels_and_places_screen_pixels()
    {
        // A Retina screen: 2 pixels a point. 1280 × 800 points take 2560 × 1600 pixels.
        var retina = new ScreenArea(0, 50, 3024, 1914, Scaling: 2);
        var window = Window(100, 100, 1280, 800);

        Assert.Equal(window, WindowFit.Fit(window, [retina]));
        Assert.Equal(Window(3024 - 2560, 100, 1280, 800), WindowFit.Fit(Window(1000, 100, 1280, 800), [retina]));
        Assert.Equal(Window(0, 50, 1512, 957), WindowFit.Fit(Window(0, 0, 2000, 1200), [retina]));
    }

    // S3
    [Fact]
    public void With_no_screen_known_the_window_stays_as_saved()
    {
        var window = Window(-5000, 7000, 1280, 800);

        Assert.Equal(window, WindowFit.Fit(window, []));
        Assert.Equal(window, WindowFit.Fit(window, [new ScreenArea(0, 0, 0, 0)]));
    }
}
