using System.Runtime.InteropServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Klive.Theming.Icons;
using Xunit;

namespace Klive.Theming.Tests;

/// <summary>Reading and drawing the icons (icons plan, I6, I7).</summary>
public class IconTests
{
    [AvaloniaFact]
    public void Every_embedded_icon_is_listed_and_parses()
    {
        var lucide = Directory.EnumerateFiles(
                Path.Combine(TokenTests.RepositoryRoot(), "src", "Klive.Theming", "Icons", "Lucide"), "*.svg")
            .Select(f => Path.GetFileNameWithoutExtension(f))
            .Order(StringComparer.Ordinal)
            .ToList();
        Assert.Equal(lucide, KliveIcons.Names.Where(n => !n.StartsWith("klive-", StringComparison.Ordinal)));

        foreach (var name in KliveIcons.Names)
        {
            // Parse, not Find: Find logs a broken file instead of failing.
            var drawing = SvgIconParser.Parse(name, KliveIcons.Source(name)!);
            Assert.NotEmpty(drawing.Parts);
            Assert.Equal(new Rect(0, 0, 24, 24), drawing.ViewBox);
            Assert.All(drawing.Parts, p => Assert.True(p.Stroked || p.Filled, $"{name} has an invisible part."));
        }
    }

    [AvaloniaFact]
    public void Lucide_paint_is_read_from_the_root()
    {
        var circle = KliveIcons.Find(KliveIcons.Fallback)!.Parts[0];

        Assert.True(circle.Stroked);
        Assert.False(circle.Filled);
        Assert.Equal(2, circle.StrokeWidth);
        Assert.Equal(PenLineCap.Round, circle.LineCap);
        Assert.Equal(PenLineJoin.Round, circle.LineJoin);
        // <circle cx="12" cy="12" r="10" />
        var bounds = circle.Geometry.Bounds;
        Assert.Equal(2, bounds.X, 3);
        Assert.Equal(2, bounds.Y, 3);
        Assert.Equal(20, bounds.Width, 3);
        Assert.Equal(20, bounds.Height, 3);
    }

    [AvaloniaFact]
    public void A_rounded_rectangle_keeps_its_box()
    {
        var drawing = SvgIconParser.Parse("t", Svg("""<rect x="3" y="4" width="18" height="16" rx="2" />"""));

        Assert.Equal(new Rect(3, 4, 18, 16), drawing.Parts[0].Geometry.Bounds);
    }

    [AvaloniaTheory]
    [InlineData("M12 17h.01", 12, 17, 0.01, 0)]
    [InlineData("M0 0L.5.5", 0, 0, 0.5, 0.5)]
    [InlineData("M0 0a2 2 0 011 1", 0, 0, 1, 1)]
    [InlineData("M1 2 3 4 5 6", 1, 2, 4, 4)]
    [InlineData("M6 22a2 2 0 0 1-2-2V4", 4, 4, 2, 18)]
    public void Avalonia_reads_svgs_compact_path_data(string data, double x, double y, double width, double height)
    {
        // Numbers written together, arc flags without separators, implicit repeats.
        var bounds = SvgIconParser.Parse("t", Svg($"""<path d="{data}" />""")).Parts[0].Geometry.Bounds;

        Assert.Equal(x, bounds.X, 3);
        Assert.Equal(y, bounds.Y, 3);
        Assert.Equal(width, bounds.Width, 3);
        Assert.Equal(height, bounds.Height, 3);
    }

    [AvaloniaFact]
    public void Path_data_avalonia_cannot_read_is_refused() =>
        Assert.Throws<SvgIconException>(() => SvgIconParser.Parse("t", Svg("""<path d="M1 2 Q" />""")));

    [AvaloniaTheory]
    [InlineData("""<mask id="m"><rect width="24" height="24" /></mask>""")]
    [InlineData("""<style>path { stroke: red }</style>""")]
    [InlineData("""<g transform="scale(2)"><path d="M0 0L1 1" /></g>""")]
    [InlineData("""<path d="M0 0L1 1" stroke="#ff0000" />""")]
    [InlineData("""<circle cx="12" cy="12" r="4" fill="url(#g)" />""")]
    [InlineData("""<text x="0" y="12">A</text>""")]
    [InlineData("""<image href="x.png" />""")]
    [InlineData("""<path d="M0 0L1 1" style="fill:red" />""")]
    public void What_lucide_does_not_use_is_refused(string body) =>
        Assert.Throws<SvgIconException>(() => SvgIconParser.Parse("t", Svg(body)));

    [AvaloniaFact]
    public void An_svg_without_a_view_box_is_refused() =>
        Assert.Throws<SvgIconException>(() => SvgIconParser.Parse("t", """<svg><path d="M0 0L1 1" /></svg>"""));

    [AvaloniaFact]
    public void An_unknown_id_draws_the_fallback()
    {
        Assert.Null(KliveIcons.Find("no-such-icon"));
        Assert.Null(KliveIcons.Find("../Fonts/Inter-Regular"));
        Assert.Equal(KliveIcons.Fallback, new KliveIcon { Icon = "no-such-icon" }.Drawing.Name);
        Assert.Equal(KliveIcons.Fallback, new KliveIcon().Drawing.Name);
        Assert.Equal("play", new KliveIcon { Icon = "play" }.Drawing.Name);
    }

    [AvaloniaFact]
    public void The_icon_takes_the_inherited_foreground()
    {
        var icon = new KliveIcon { Icon = "play" };
        var host = new Border { Child = icon };
        host.SetValue(TextElement.ForegroundProperty, Brushes.Orange);
        var window = new Window { Content = host };
        window.Show();

        Assert.Same(Brushes.Orange, icon.Foreground);
        window.Close();
    }

    [AvaloniaFact]
    public void The_size_follows_the_icon_token_and_the_zoom_until_it_is_set()
    {
        var resources = new ResourceDictionary();
        KliveTheme.Install(resources, AccentId.SinclairBlue);
        var window = new Window();
        window.Resources.MergedDictionaries.Add(resources);
        var icon = new KliveIcon { Icon = "play" };
        var sized = new KliveIcon { Icon = "play", Size = 20 };
        window.Content = new StackPanel { Children = { icon, sized } };
        window.Show();
        window.UpdateLayout();
        Assert.Equal(new Size(16, 16), icon.DesiredSize);
        Assert.Equal(new Size(20, 20), sized.DesiredSize);

        KliveTheme.SetZoom(resources, 1.5);
        window.UpdateLayout();

        Assert.Equal(new Size(24, 24), icon.DesiredSize);
        Assert.Equal(new Size(20, 20), sized.DesiredSize);
        window.Close();
    }

    [AvaloniaFact]
    public void A_stroked_icon_draws_its_outline_and_leaves_its_inside_empty()
    {
        // Lucide's square: <rect width="18" height="18" x="3" y="3" rx="2" />, at 48 px a 4 px stroke.
        var pixels = Render("square", 48);

        Assert.True(pixels.IsRed(24, 6));
        Assert.True(pixels.IsEmpty(24, 24));
        Assert.True(pixels.IsEmpty(1, 1));
    }

    [AvaloniaFact]
    public void A_filled_part_is_painted_inside()
    {
        KliveIcons.Add("test-filled", Svg("""<rect x="4" y="4" width="16" height="16" fill="currentColor" stroke="none" />"""));

        var pixels = Render("test-filled", 24);

        Assert.True(pixels.IsRed(12, 12));
        Assert.True(pixels.IsEmpty(1, 1));
    }

    [AvaloniaFact]
    public void Fills_follow_svgs_nonzero_rule()
    {
        // Two squares drawn the same way round: nonzero fills the inner one, even-odd would not.
        KliveIcons.Add("test-nonzero", Svg("""<path d="M2 2H22V22H2Z M8 8H16V16H8Z" fill="currentColor" stroke="none" />"""));

        Assert.True(Render("test-nonzero", 24).IsRed(12, 12));
    }

    [AvaloniaFact]
    public void Dashes_are_measured_in_view_box_units()
    {
        // At 48 px a unit is two pixels: four units on, four off, from the left edge, whatever the
        // stroke's weight.
        KliveIcons.Add("test-dashed", Svg("""<path d="M0 12H24" stroke-linecap="butt" stroke-dasharray="4 4" />"""));

        var pixels = Render("test-dashed", 48);

        Assert.True(pixels.IsRed(4, 24));
        Assert.True(pixels.IsEmpty(12, 24));
        Assert.True(pixels.IsRed(20, 24));
        Assert.True(pixels.IsEmpty(28, 24));
    }

    [AvaloniaTheory]
    [InlineData(KliveIcon.DefaultStrokeWidth, 3)]
    [InlineData(2, 4)]
    [InlineData(1, 2)]
    public void Strokes_are_drawn_at_the_icon_weight(double strokeWidth, int pixels)
    {
        // A 2-unit horizontal line through the middle; at 48 px a unit is two pixels.
        KliveIcons.Add("test-line", Svg("""<path d="M0 12H24" stroke-linecap="butt" />"""));

        var drawn = Render("test-line", 48, strokeWidth);
        var rows = Enumerable.Range(0, 48).Count(y => drawn.IsRed(10, y));
        var touched = Enumerable.Range(0, 48).Count(y => !drawn.IsEmpty(10, y));

        // Whole rows plus, for an odd width, the two half-covered rows at its edges.
        Assert.Equal(pixels - (pixels % 2 == 1 ? 1 : 0), rows);
        Assert.Equal(pixels + (pixels % 2 == 1 ? 1 : 0), touched);
    }

    [AvaloniaFact]
    public void Klives_icon_weight_is_one_and_a_half_units() =>
        Assert.Equal(1.5, new KliveIcon().StrokeWidth);

    private static string Svg(string body) =>
        $"""
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{body}</svg>
        """;

    private static Pixels Render(string id, int size, double strokeWidth = KliveIcon.DefaultStrokeWidth)
    {
        var icon = new KliveIcon { Icon = id, Size = size, Foreground = Brushes.Red, StrokeWidth = strokeWidth };
        icon.Measure(new Size(size, size));
        icon.Arrange(new Rect(0, 0, size, size));
        using var bitmap = new RenderTargetBitmap(new PixelSize(size, size));
        bitmap.Render(icon);
        var data = new byte[size * size * 4];
        var handle = GCHandle.Alloc(data, GCHandleType.Pinned);
        try
        {
            bitmap.CopyPixels(new PixelRect(0, 0, size, size), handle.AddrOfPinnedObject(), data.Length, size * 4);
        }
        finally
        {
            handle.Free();
        }

        // The byte order is the platform's: RGBA or BGRA.
        return new Pixels(data, size, bitmap.Format == PixelFormats.Rgba8888 ? 0 : 2);
    }

    /// <summary>A rendered icon's pixels, four bytes each, red at <paramref name="Red"/>, alpha last.</summary>
    private sealed record Pixels(byte[] Data, int Size, int Red)
    {
        private int At(int x, int y) => ((y * Size) + x) * 4;

        public bool IsRed(int x, int y) =>
            Data[At(x, y) + 3] > 200 && Data[At(x, y) + Red] > 200 && Data[At(x, y) + 1] < 50;

        public bool IsEmpty(int x, int y) => Data[At(x, y) + 3] < 30;
    }
}
