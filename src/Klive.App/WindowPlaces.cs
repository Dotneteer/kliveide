using System.Runtime.CompilerServices;
using Avalonia;
using Avalonia.Controls;
using Klive.Layout;

namespace Klive.App;

/// <summary>
/// Where windows are, saved when the IDE closes and put back when it starts (UI shell plan, S1):
/// the place and size a window has while it is neither maximized nor full screen, and whether it
/// is maximized.
/// </summary>
internal static class WindowPlaces
{
    // The place and size each followed window had last while it was neither maximized nor full screen.
    private static readonly ConditionalWeakTable<Window, StrongBox<SavedWindow?>> _normal = [];

    // How much of a window's top left corner, in pixels, must be on a screen for it to come back
    // there: enough of the title bar to drag it.
    private const int VisibleCorner = 48;

    /// <summary>Starts following where <paramref name="window"/> is, so <see cref="Of"/> knows its size before it was maximized.</summary>
    public static void Track(Window window)
    {
        var normal = _normal.GetOrCreateValue(window);
        window.Opened += (_, _) => Note();
        window.PositionChanged += (_, _) => Note();
        window.Resized += (_, _) => Note();

        void Note()
        {
            if (window.WindowState == WindowState.Normal)
            {
                normal.Value = Current(window);
            }
        }
    }

    /// <summary>
    /// Where <paramref name="window"/> is: its place and size, or, while it is maximized or full
    /// screen, the ones it had before, if <see cref="Track"/> saw them.
    /// </summary>
    public static SavedWindow? Of(Window window)
    {
        var place = window.WindowState == WindowState.Normal ? Current(window)
            : _normal.TryGetValue(window, out var normal) ? normal.Value : null;
        return place is null ? null : place with { IsMaximized = window.WindowState == WindowState.Maximized };
    }

    /// <summary>
    /// Puts <paramref name="window"/>, not shown yet, where <paramref name="saved"/> says. A saved
    /// place no screen shows now, such as one on a monitor that is gone, is left to the system;
    /// the size still comes back.
    /// </summary>
    public static void Apply(Window window, SavedWindow? saved)
    {
        if (saved is null)
        {
            return;
        }

        if (IsSize(saved.Width) && IsSize(saved.Height))
        {
            window.Width = saved.Width;
            window.Height = saved.Height;
        }

        var corner = new PixelRect(saved.X, saved.Y, VisibleCorner, VisibleCorner);
        var screens = window.Screens.All;
        if (screens.Count == 0 || screens.Any(s => s.WorkingArea.Intersects(corner)))
        {
            window.WindowStartupLocation = WindowStartupLocation.Manual;
            window.Position = new PixelPoint(saved.X, saved.Y);
        }

        if (saved.IsMaximized)
        {
            window.WindowState = WindowState.Maximized;
        }

        static bool IsSize(double value) => double.IsFinite(value) && value > 0;
    }

    private static SavedWindow Current(Window window) => new()
    {
        X = window.Position.X,
        Y = window.Position.Y,
        Width = Math.Round(window.ClientSize.Width),
        Height = Math.Round(window.ClientSize.Height),
    };
}
