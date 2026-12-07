using System.Runtime.CompilerServices;
using Avalonia.Controls;

namespace Klive.App;

/// <summary>Full screen for any window (UI shell plan, W4), on whichever monitor it is on.</summary>
internal static class FullScreen
{
    // The state each window had before it filled the screen.
    private static readonly ConditionalWeakTable<Window, StrongBox<WindowState>> _before = [];

    /// <summary>Fills the screen with <paramref name="window"/>, or puts it back in the state it had before.</summary>
    public static void Toggle(Window window)
    {
        var before = _before.GetOrCreateValue(window);
        if (window.WindowState == WindowState.FullScreen)
        {
            window.WindowState = before.Value;
        }
        else
        {
            before.Value = window.WindowState;
            window.WindowState = WindowState.FullScreen;
        }
    }
}
