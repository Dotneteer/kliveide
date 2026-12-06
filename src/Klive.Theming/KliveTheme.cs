using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Immutable;
using Avalonia.Styling;

namespace Klive.Theming;

/// <summary>
/// Puts the tokens into an app's resources: one dictionary for the theme-dependent tokens, with a
/// dark and a light variant, and one swappable dictionary for the accent, also with both variants.
/// Avalonia's theme variant picks between dark and light; <see cref="SetAccent"/> swaps the accent.
/// </summary>
public static class KliveTheme
{
    /// <summary>
    /// The keys of Fluent's accent colors. The accent dictionary sets them too, so Avalonia's
    /// Fluent controls (selections, focus borders, checked states) follow the accent.
    /// </summary>
    public static IReadOnlyList<string> FluentAccentKeys { get; } =
    [
        "SystemAccentColor",
        "SystemAccentColorLight1", "SystemAccentColorLight2", "SystemAccentColorLight3",
        "SystemAccentColorDark1", "SystemAccentColorDark2", "SystemAccentColorDark3",
    ];

    /// <summary>Adds the tokens to <paramref name="resources"/>, with <paramref name="accent"/>.</summary>
    public static void Install(IResourceDictionary resources, AccentId accent)
    {
        ArgumentNullException.ThrowIfNull(resources);
        var tokens = new TokenResources();
        foreach (var (key, value) in Dimensions.All)
        {
            tokens[key] = value;
        }

        foreach (var (key, color) in SemanticTokens.Device)
        {
            tokens[key] = new ImmutableSolidColorBrush(color);
        }

        tokens.ThemeDictionaries[ThemeVariant.Dark] = Brushes(SemanticTokens.ForTheme(Theme.Dark));
        tokens.ThemeDictionaries[ThemeVariant.Light] = Brushes(SemanticTokens.ForTheme(Theme.Light));
        resources.MergedDictionaries.Add(tokens);
        resources.MergedDictionaries.Add(AccentDictionary(accent));
    }

    /// <summary>Swaps the accent in resources that <see cref="Install"/> filled.</summary>
    public static void SetAccent(IResourceDictionary resources, AccentId accent)
    {
        ArgumentNullException.ThrowIfNull(resources);
        var index = IndexOfAccent(resources)
            ?? throw new InvalidOperationException("The tokens are not installed in these resources.");
        resources.MergedDictionaries[index] = AccentDictionary(accent);
    }

    /// <summary>
    /// Zooms the whole UI (rule V13): every dimension token becomes its base value times
    /// <paramref name="factor"/>, and whatever refers to the tokens grows or shrinks at once.
    /// </summary>
    public static void SetZoom(IResourceDictionary resources, double factor)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(factor);
        var tokens = Tokens(resources);
        foreach (var (key, value) in Dimensions.Scaled(factor))
        {
            tokens[key] = value;
        }

        tokens.Zoom = factor;
    }

    /// <summary>The zoom factor <see cref="SetZoom"/> set last, 1 at first.</summary>
    public static double CurrentZoom(IResourceDictionary resources) => Tokens(resources).Zoom;

    private static TokenResources Tokens(IResourceDictionary resources) =>
        resources.MergedDictionaries.OfType<TokenResources>().SingleOrDefault()
        ?? throw new InvalidOperationException("The tokens are not installed in these resources.");

    /// <summary>The accent that <see cref="Install"/> or <see cref="SetAccent"/> put in last.</summary>
    public static AccentId? CurrentAccent(IResourceDictionary resources) =>
        IndexOfAccent(resources) is { } index
            ? ((AccentResources)resources.MergedDictionaries[index]).Accent
            : null;

    private static int? IndexOfAccent(IResourceDictionary resources)
    {
        for (var i = 0; i < resources.MergedDictionaries.Count; i++)
        {
            if (resources.MergedDictionaries[i] is AccentResources)
            {
                return i;
            }
        }

        return null;
    }

    private static AccentResources AccentDictionary(AccentId id)
    {
        var accent = Palette.AccentOf(id);
        var dictionary = new AccentResources(id);
        foreach (var (variant, theme) in new[] { (ThemeVariant.Dark, Theme.Dark), (ThemeVariant.Light, Theme.Light) })
        {
            var brushes = Brushes(SemanticTokens.ForAccent(theme, accent));
            AddFluentAccent(brushes, accent.Solid.In(theme));
            dictionary.ThemeDictionaries[variant] = brushes;
        }

        return dictionary;
    }

    /// <summary>Fluent's accent colors: the accent, and three steps towards white and towards black.</summary>
    private static void AddFluentAccent(ResourceDictionary dictionary, Color solid)
    {
        dictionary[FluentAccentKeys[0]] = solid;
        for (var step = 1; step <= 3; step++)
        {
            dictionary[FluentAccentKeys[step]] = Mix(solid, Colors.White, 0.15 * step);
            dictionary[FluentAccentKeys[step + 3]] = Mix(solid, Colors.Black, 0.15 * step);
        }
    }

    private static Color Mix(Color from, Color to, double amount)
    {
        byte Channel(byte a, byte b) => (byte)Math.Round(a + ((b - a) * amount));
        return Color.FromRgb(Channel(from.R, to.R), Channel(from.G, to.G), Channel(from.B, to.B));
    }

    private static ResourceDictionary Brushes(IReadOnlyDictionary<string, Color> colors)
    {
        var dictionary = new ResourceDictionary();
        foreach (var (key, color) in colors)
        {
            dictionary[key] = new ImmutableSolidColorBrush(color);
        }

        return dictionary;
    }

    /// <summary>The dictionary of the theme tokens and dimensions, marked so the zoom can find it.</summary>
    private sealed class TokenResources : ResourceDictionary
    {
        public double Zoom { get; set; } = 1;
    }

    /// <summary>The accent's dictionary, marked so it can be found and swapped.</summary>
    private sealed class AccentResources(AccentId accent) : ResourceDictionary
    {
        public AccentId Accent { get; } = accent;
    }
}
