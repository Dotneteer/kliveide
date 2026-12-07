using System.Runtime.InteropServices;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Avalonia.Styling;
using Klive.Theming;
using Xunit;

namespace Klive.App.Tests;

/// <summary>
/// Rendered-frame tests of the window frame: the strips draw on the chrome surface, with a subtle
/// border towards the middle, and the middle on the canvas. They read pixels away from any text,
/// so only a change to the frame's colors or heights breaks them.
/// </summary>
public class MainWindowFrameTests
{
    [AvaloniaTheory]
    [InlineData(Theme.Dark)]
    [InlineData(Theme.Light)]
    public void The_frame_draws_with_the_theme_tokens(Theme theme)
    {
        var tokens = SemanticTokens.ForTheme(theme);
        var window = new MainWindow
        {
            RequestedThemeVariant = theme == Theme.Dark ? ThemeVariant.Dark : ThemeVariant.Light,
        };
        window.Show();

        using var frame = window.CaptureRenderedFrame()!;
        var toolbar = (int)(double)Dimensions.All[TokenKeys.StripToolbar];
        var statusTop = 800 - (int)(double)Dimensions.All[TokenKeys.StripStatusBar];

        Assert.Equal(tokens[TokenKeys.SurfaceChrome], Pixel(frame, 1270, toolbar / 2));
        Assert.Equal(tokens[TokenKeys.BorderSubtle], Pixel(frame, 1270, toolbar - 1));
        // The activity bar on the chrome surface; in the main content area, the tab row on the
        // panel surface and the document on the canvas; the panel on its own surface.
        var tabRow = (int)(double)Dimensions.All[TokenKeys.StripDocumentHeader];
        Assert.Equal(tokens[TokenKeys.SurfaceChrome], Pixel(frame, 10, toolbar));
        Assert.Equal(tokens[TokenKeys.SurfacePanel], Pixel(frame, 1200, toolbar + 1));
        Assert.Equal(tokens[TokenKeys.SurfaceCanvas], Pixel(frame, 1270, toolbar + tabRow + 4));
        Assert.Equal(tokens[TokenKeys.SurfacePanel], Pixel(frame, 1270, statusTop - 1));
        Assert.Equal(tokens[TokenKeys.BorderSubtle], Pixel(frame, 640, statusTop));
        Assert.Equal(tokens[TokenKeys.SurfaceChrome], Pixel(frame, 640, statusTop + 13));
    }

    internal static Color Pixel(WriteableBitmap frame, int x, int y)
    {
        using var buffer = frame.Lock();
        var at = (y * buffer.RowBytes) + (x * 4);
        byte Byte(int i) => Marshal.ReadByte(buffer.Address, at + i);
        // The frame is opaque, so premultiplied alpha does not change the colors.
        return buffer.Format == PixelFormat.Rgba8888 ? Color.FromArgb(Byte(3), Byte(0), Byte(1), Byte(2))
            : buffer.Format == PixelFormat.Bgra8888 ? Color.FromArgb(Byte(3), Byte(2), Byte(1), Byte(0))
            : throw new NotSupportedException($"Frame format {buffer.Format}");
    }
}
