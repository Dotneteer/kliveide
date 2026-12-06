using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Styling;
using Klive.Theming;
using Xunit;

namespace Klive.App.Tests;

/// <summary>
/// Rendered frames, one per accent in the dark theme (UI shell plan, step 7): an accent fill and
/// accent text on the canvas, drawn after the accent was switched while the window was open.
/// </summary>
public class AccentFrameTests
{
    public static TheoryData<AccentId> Accents() => [.. Enum.GetValues<AccentId>()];

    [AvaloniaTheory]
    [MemberData(nameof(Accents))]
    public void An_accent_switched_while_open_draws_its_own_color(AccentId accent)
    {
        var app = (App)Application.Current!;
        var before = app.Settings;
        try
        {
            var fill = new Border
            {
                Width = 40,
                Height = 40,
                HorizontalAlignment = Avalonia.Layout.HorizontalAlignment.Left,
                VerticalAlignment = Avalonia.Layout.VerticalAlignment.Top,
            };
            fill[!Border.BackgroundProperty] = fill.GetResourceObservable(TokenKeys.AccentSolid).ToBinding();
            var window = new Window
            {
                Width = 200,
                Height = 100,
                RequestedThemeVariant = ThemeVariant.Dark,
                Content = fill,
            };
            window[!Window.BackgroundProperty] = window.GetResourceObservable(TokenKeys.SurfaceCanvas).ToBinding();
            window.Show();
            window.CaptureRenderedFrame()?.Dispose();

            app.Apply(before with { Accent = accent });
            using var frame = window.CaptureRenderedFrame()!;

            Assert.Equal(Palette.AccentOf(accent).Solid.Dark, MainWindowFrameTests.Pixel(frame, 20, 20));
            Assert.Equal(Palette.Neutral.Canvas.Dark, MainWindowFrameTests.Pixel(frame, 100, 20));
        }
        finally
        {
            app.Apply(before);
        }
    }
}
