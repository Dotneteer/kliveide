using System.Text.RegularExpressions;
using Avalonia.Media;
using Xunit;

namespace Klive.Theming.Tests;

/// <summary>The guards of rule V6: complete, used correctly, readable, and apart from the status colors.</summary>
public partial class TokenTests
{
    public static TheoryData<Theme, AccentId> AccentsAndThemes()
    {
        var data = new TheoryData<Theme, AccentId>();
        foreach (var theme in Enum.GetValues<Theme>())
        {
            foreach (var accent in Enum.GetValues<AccentId>())
            {
                data.Add(theme, accent);
            }
        }

        return data;
    }

    [Fact]
    public void Both_themes_define_the_same_tokens() =>
        Assert.Equal(
            SemanticTokens.ForTheme(Theme.Dark).Keys.Order(StringComparer.Ordinal),
            SemanticTokens.ForTheme(Theme.Light).Keys.Order(StringComparer.Ordinal));

    [Fact]
    public void Every_accent_defines_the_same_tokens_in_both_themes()
    {
        var expected = SemanticTokens.ForAccent(Theme.Dark, Palette.Accents[0]).Keys
            .Order(StringComparer.Ordinal).ToList();
        foreach (var accent in Palette.Accents)
        {
            foreach (var theme in Enum.GetValues<Theme>())
            {
                Assert.Equal(expected, SemanticTokens.ForAccent(theme, accent).Keys.Order(StringComparer.Ordinal));
            }
        }
    }

    [Fact]
    public void There_are_six_accents_with_Sinclair_Blue_first()
    {
        Assert.Equal(Enum.GetValues<AccentId>(), Palette.Accents.Select(a => a.Id));
        Assert.Equal(AccentId.SinclairBlue, Palette.Accents[0].Id);
    }

    [Fact]
    public void No_key_is_defined_twice_across_the_groups()
    {
        var keys = AllKeys().ToList();
        Assert.Equal(keys.Count, keys.Distinct(StringComparer.Ordinal).Count());
    }

    [Fact]
    public void Every_token_used_in_the_views_exists()
    {
        var known = AllKeys().ToHashSet(StringComparer.Ordinal);
        var unknown = new List<string>();
        foreach (var file in Directory.EnumerateFiles(Path.Combine(RepositoryRoot(), "src"), "*.axaml",
                     SearchOption.AllDirectories))
        {
            foreach (Match match in ResourceReference().Matches(File.ReadAllText(file)))
            {
                if (!known.Contains(match.Groups[1].Value))
                {
                    unknown.Add($"{Path.GetFileName(file)}: {match.Groups[1].Value}");
                }
            }
        }

        Assert.Empty(unknown);
    }

    [Fact]
    public void The_views_write_no_color_values()
    {
        var literals = new List<string>();
        foreach (var file in Directory.EnumerateFiles(Path.Combine(RepositoryRoot(), "src"), "*.axaml",
                     SearchOption.AllDirectories))
        {
            foreach (Match match in ColorLiteral().Matches(File.ReadAllText(file)))
            {
                literals.Add($"{Path.GetFileName(file)}: {match.Value}");
            }
        }

        Assert.Empty(literals);
    }

    [Theory]
    [InlineData(Theme.Dark)]
    [InlineData(Theme.Light)]
    public void Text_is_readable_on_every_surface_it_sits_on(Theme theme)
    {
        var t = SemanticTokens.ForTheme(theme);
        string[] surfaces = [TokenKeys.SurfaceCanvas, TokenKeys.SurfaceChrome, TokenKeys.SurfacePanel,
            TokenKeys.SurfaceRaised];
        foreach (var surface in surfaces)
        {
            AssertContrast(t[TokenKeys.TextPrimary], t[surface], 4.5, $"primary text on {surface}");
            AssertContrast(t[TokenKeys.TextSecondary], t[surface], 4.5, $"secondary text on {surface}");

            // Disabled text must read as unavailable, so it stays below the text threshold.
            Assert.True(ColorMath.ContrastRatio(t[TokenKeys.TextDisabled], t[surface]) < 4.5);
        }

        // Tertiary text is for annotations in the side bars, the panel and documents: it promises
        // 4.5:1 there, not on the chrome or a raised surface.
        foreach (var surface in new[] { TokenKeys.SurfaceCanvas, TokenKeys.SurfacePanel })
        {
            AssertContrast(t[TokenKeys.TextTertiary], t[surface], 4.5, $"tertiary text on {surface}");
        }
    }

    [Fact]
    public void Device_text_is_readable_on_the_device_surfaces()
    {
        foreach (var surface in new[] { TokenKeys.DeviceScreen, TokenKeys.DeviceBody })
        {
            AssertContrast(
                SemanticTokens.Device[TokenKeys.DeviceText], SemanticTokens.Device[surface], 4.5, $"device text on {surface}");
        }
    }

    [Theory]
    [MemberData(nameof(AccentsAndThemes))]
    public void Every_accent_is_readable_as_text_and_visible_as_an_indicator(Theme theme, AccentId id)
    {
        var t = SemanticTokens.ForTheme(theme);
        var a = SemanticTokens.ForAccent(theme, Palette.AccentOf(id));
        foreach (var surface in new[] { TokenKeys.SurfaceCanvas, TokenKeys.SurfacePanel })
        {
            AssertContrast(a[TokenKeys.AccentText], t[surface], 4.5, $"accent text on {surface}");
            AssertContrast(a[TokenKeys.AccentSecondaryText], t[surface], 4.5, $"secondary text on {surface}");
        }

        AssertContrast(a[TokenKeys.TextOnAccent], a[TokenKeys.AccentSolid], 4.5, "text on the accent");
        AssertContrast(a[TokenKeys.TextOnAccentSecondary], a[TokenKeys.AccentSecondarySolid], 4.5,
            "text on the secondary accent");
        foreach (var surface in new[] { TokenKeys.SurfaceChrome, TokenKeys.SurfaceHover })
        {
            AssertContrast(a[TokenKeys.AccentSolid], t[surface], 3, $"accent indicator on {surface}");
        }
    }

    [Theory]
    [MemberData(nameof(AccentsAndThemes))]
    public void Every_accent_stays_apart_from_the_status_colors(Theme theme, AccentId id)
    {
        var solid = Palette.AccentOf(id).Solid.In(theme);
        foreach (var status in new[] { Palette.Status.Error, Palette.Status.Warning, Palette.Status.Success })
        {
            var distance = ColorMath.DeltaE2000(solid, status.In(theme));
            Assert.True(distance >= 12, $"{id} is ΔE {distance:F1} from {status.In(theme)} in {theme}.");
        }
    }

    [Theory]
    [InlineData(Theme.Dark)]
    [InlineData(Theme.Light)]
    public void Status_colors_are_visible_on_the_panel(Theme theme)
    {
        var t = SemanticTokens.ForTheme(theme);
        foreach (var status in new[] { TokenKeys.StatusError, TokenKeys.StatusWarning, TokenKeys.StatusSuccess,
                     TokenKeys.StatusInfo })
        {
            AssertContrast(t[status], t[TokenKeys.SurfacePanel], 3, status);
        }
    }

    [Theory]
    [MemberData(nameof(AccentsAndThemes))]
    public void Toolbar_icon_colours_are_visible_on_the_toolbar(Theme theme, AccentId id)
    {
        var t = SemanticTokens.ForTheme(theme);
        var a = SemanticTokens.ForAccent(theme, Palette.AccentOf(id));
        var colours = new Dictionary<string, Color>
        {
            [TokenKeys.ToolbarIconRun] = t[TokenKeys.ToolbarIconRun],
            [TokenKeys.ToolbarIconStop] = t[TokenKeys.ToolbarIconStop],
            [TokenKeys.ToolbarIconView] = t[TokenKeys.ToolbarIconView],
            [TokenKeys.ToolbarIconDebug] = a[TokenKeys.ToolbarIconDebug],
        };
        foreach (var (key, colour) in colours)
        {
            // An icon is a graphic: 3:1, on the toolbar and under the pointer.
            foreach (var surface in new[] { TokenKeys.SurfaceChrome, TokenKeys.SurfaceHover })
            {
                AssertContrast(colour, t[surface], 3, $"{key} on {surface} ({id})");
            }
        }
    }

    private static void AssertContrast(Color foreground, Color background, double minimum, string what)
    {
        var ratio = ColorMath.ContrastRatio(foreground, background);
        Assert.True(ratio >= minimum, $"{what}: {ratio:F2}:1, needs {minimum}:1.");
    }

    internal static IEnumerable<string> AllKeys() =>
        SemanticTokens.ForTheme(Theme.Dark).Keys
            .Concat(SemanticTokens.ForAccent(Theme.Dark, Palette.Accents[0]).Keys)
            .Concat(SemanticTokens.Device.Keys)
            .Concat(Dimensions.All.Keys);

    internal static string RepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir != null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Klive.slnx")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("The repository root was not found.");
    }

    [GeneratedRegex(@"(?:DynamicResource|StaticResource)\s+(Klive\.[A-Za-z0-9.]+)")]
    private static partial Regex ResourceReference();

    [GeneratedRegex(@"""#[0-9A-Fa-f]{3,8}""")]
    private static partial Regex ColorLiteral();
}
