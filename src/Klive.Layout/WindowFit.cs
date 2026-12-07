namespace Klive.Layout;

/// <summary>
/// A screen's working area (without the menu bar, task bar or dock), in screen pixels, and how
/// many pixels a device-independent pixel takes on it.
/// </summary>
public readonly record struct ScreenArea(int X, int Y, int Width, int Height, double Scaling = 1);

/// <summary>
/// Puts a saved window on the screens connected now (UI shell plan, S3): a window whose monitor
/// is gone, or that is partly off the screens, moves onto the screen it is most on, or the
/// nearest one, and shrinks to fit a smaller screen. A pure function, so the tests try every case.
/// </summary>
public static class WindowFit
{
    /// <summary>
    /// <paramref name="window"/> moved, and shrunk where needed, to lie whole on one of
    /// <paramref name="screens"/>; a window already whole on a screen stays as it is, and so does
    /// any window when no screen is known. Its place is in screen pixels, its size in
    /// device-independent pixels, as <see cref="SavedWindow"/> keeps them.
    /// </summary>
    public static SavedWindow Fit(SavedWindow window, IReadOnlyList<ScreenArea> screens)
    {
        ArgumentNullException.ThrowIfNull(window);
        ArgumentNullException.ThrowIfNull(screens);
        var usable = screens.Where(s => s.Width > 0 && s.Height > 0).ToList();
        if (usable.Count == 0)
        {
            return window;
        }

        if (usable.Any(s => Contains(s, Pixels(window, s))))
        {
            return window;
        }

        // The screen the window is most on; with none, the one nearest its centre.
        var screen = usable
            .OrderByDescending(s => Overlap(s, Pixels(window, s)))
            .ThenBy(s => Distance(s, Pixels(window, s)))
            .First();
        var scaling = Scaling(screen);
        var width = Math.Min(window.Width, Math.Floor(screen.Width / scaling));
        var height = Math.Min(window.Height, Math.Floor(screen.Height / scaling));
        var pixelWidth = (int)Math.Ceiling(width * scaling);
        var pixelHeight = (int)Math.Ceiling(height * scaling);
        return window with
        {
            X = Math.Clamp(window.X, screen.X, screen.X + screen.Width - pixelWidth),
            Y = Math.Clamp(window.Y, screen.Y, screen.Y + screen.Height - pixelHeight),
            Width = width,
            Height = height,
        };
    }

    private readonly record struct Rect(long X, long Y, long Width, long Height);

    private static double Scaling(ScreenArea screen) =>
        double.IsFinite(screen.Scaling) && screen.Scaling > 0 ? screen.Scaling : 1;

    // The window's rectangle in pixels, were it on that screen.
    private static Rect Pixels(SavedWindow window, ScreenArea screen) => new(
        window.X,
        window.Y,
        (long)Math.Ceiling(Math.Max(0, window.Width) * Scaling(screen)),
        (long)Math.Ceiling(Math.Max(0, window.Height) * Scaling(screen)));

    private static bool Contains(ScreenArea screen, Rect rect) =>
        rect.X >= screen.X && rect.Y >= screen.Y
        && rect.X + rect.Width <= (long)screen.X + screen.Width && rect.Y + rect.Height <= (long)screen.Y + screen.Height;

    private static long Overlap(ScreenArea screen, Rect rect)
    {
        var width = Math.Min(rect.X + rect.Width, (long)screen.X + screen.Width) - Math.Max(rect.X, screen.X);
        var height = Math.Min(rect.Y + rect.Height, (long)screen.Y + screen.Height) - Math.Max(rect.Y, screen.Y);
        return width > 0 && height > 0 ? width * height : 0;
    }

    // How far the window's centre is from the screen, squared.
    private static double Distance(ScreenArea screen, Rect rect)
    {
        var x = rect.X + (rect.Width / 2.0);
        var y = rect.Y + (rect.Height / 2.0);
        var dx = Math.Max(0, Math.Max(screen.X - x, x - ((double)screen.X + screen.Width)));
        var dy = Math.Max(0, Math.Max(screen.Y - y, y - ((double)screen.Y + screen.Height)));
        return (dx * dx) + (dy * dy);
    }
}
