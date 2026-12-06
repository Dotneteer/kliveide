using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Media.TextFormatting;
using Xunit;

namespace Klive.Theming.Tests;

public class FontTests
{
    public static TheoryData<string, FontStyle, FontWeight> BundledFaces() => new()
    {
        { "Inter", FontStyle.Normal, FontWeight.Normal },
        { "Inter", FontStyle.Normal, FontWeight.Medium },
        { "Inter", FontStyle.Normal, FontWeight.SemiBold },
        { "Inter", FontStyle.Normal, FontWeight.Bold },
        { "Inter", FontStyle.Italic, FontWeight.Normal },
        { "Iosevka", FontStyle.Normal, FontWeight.Normal },
        { "Iosevka", FontStyle.Normal, FontWeight.Bold },
        { "Iosevka", FontStyle.Italic, FontWeight.Normal },
        { "Inconsolata", FontStyle.Normal, FontWeight.Normal },
        { "Inconsolata", FontStyle.Normal, FontWeight.Bold },
        { "Noto Sans Mono", FontStyle.Normal, FontWeight.Normal },
        { "Noto Sans Mono", FontStyle.Normal, FontWeight.Bold },
        { "JetBrains Mono", FontStyle.Normal, FontWeight.Normal },
        { "JetBrains Mono", FontStyle.Normal, FontWeight.Bold },
        { "JetBrains Mono", FontStyle.Italic, FontWeight.Normal },
        { "Fira Code", FontStyle.Normal, FontWeight.Normal },
        { "Fira Code", FontStyle.Normal, FontWeight.Bold },
    };

    public static TheoryData<string> MonospaceIds() => [.. KliveFonts.Monospace.Select(f => f.Id)];

    [AvaloniaTheory]
    [MemberData(nameof(BundledFaces))]
    public void Every_bundled_face_loads_as_itself(string family, FontStyle style, FontWeight weight)
    {
        var glyphs = new Typeface(new FontFamily($"{KliveFonts.CollectionKey}#{family}"), style, weight).GlyphTypeface;

        Assert.Equal(family, glyphs.FamilyName);
        Assert.Equal(style, glyphs.Style);
        Assert.Equal(weight, glyphs.Weight);
        // A real face, not a slanted or emboldened copy of another one.
        Assert.Equal(FontSimulations.None, glyphs.FontSimulations);
    }

    [AvaloniaFact]
    public void Inter_is_the_default_font()
    {
        Assert.Equal("Inter", new Typeface(FontFamily.Default).GlyphTypeface.FamilyName);
        Assert.Equal("Inter", new Typeface(KliveFonts.Ui).GlyphTypeface.FamilyName);
    }

    [AvaloniaTheory]
    [MemberData(nameof(MonospaceIds))]
    public void Every_character_of_a_monospace_font_has_its_registered_width(string id)
    {
        var font = KliveFonts.MonospaceOf(id);
        var typeface = new Typeface(font.Family);
        const double size = 20;

        foreach (var text in new[] { "0123456789", "ABCDEFabcdef", "mmmmmmmmmm", "iiiiiiiiii", "#$%&()[]{}" })
        {
            var width = Width(text, typeface, size);
            Assert.Equal(text.Length * size * font.CharacterWidth, width, precision: 1);
        }
    }

    [AvaloniaFact]
    public void Iosevka_is_half_an_em_wide_and_JetBrains_Mono_six_tenths()
    {
        Assert.Equal(5, Width("M", new Typeface(KliveFonts.MonospaceOf("iosevka").Family), 10), precision: 2);
        Assert.Equal(6, Width("M", new Typeface(KliveFonts.MonospaceOf("jetbrains-mono").Family), 10), precision: 2);
    }

    [AvaloniaFact]
    public void Inter_digits_have_equal_widths()
    {
        var typeface = new Typeface(KliveFonts.Ui);
        var widths = "0123456789".Select(c => Width(c.ToString(), typeface, 16)).ToList();

        Assert.All(widths, w => Assert.Equal(widths[0], w, precision: 3));
        // Proportional letters stay proportional: tabular digits are not a monospace font.
        Assert.NotEqual(Width("i", typeface, 16), Width("m", typeface, 16), precision: 3);
    }

    [Fact]
    public void Iosevka_is_the_default_monospace_font_and_unknown_ids_fall_back_to_it()
    {
        Assert.Equal("iosevka", KliveFonts.DefaultMonospace.Id);
        Assert.Same(KliveFonts.DefaultMonospace, KliveFonts.MonospaceOf("courier"));
        Assert.Same(KliveFonts.DefaultMonospace, KliveFonts.MonospaceOf(null));
        Assert.Equal("fira-code", KliveFonts.MonospaceOf("fira-code").Id);
    }

    [Fact]
    public void Every_font_file_has_its_licence()
    {
        var fonts = Path.Combine(TokenTests.RepositoryRoot(), "src", "Klive.Theming", "Fonts");
        foreach (var file in Directory.EnumerateFiles(fonts, "*.ttf"))
        {
            var family = Path.GetFileNameWithoutExtension(file).Split('-')[0];
            Assert.True(File.Exists(Path.Combine(fonts, "Licenses", $"{family}-OFL.txt")), $"No licence for {family}.");
        }
    }

    private static double Width(string text, Typeface typeface, double size)
    {
        using var layout = new TextLayout(text, typeface, size, Brushes.Black);
        return layout.WidthIncludingTrailingWhitespace;
    }
}
