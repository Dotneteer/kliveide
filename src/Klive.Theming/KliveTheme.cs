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
    /// <summary>Adds the tokens to <paramref name="resources"/>, with <paramref name="accent"/>.</summary>
    public static void Install(IResourceDictionary resources, AccentId accent)
    {
        ArgumentNullException.ThrowIfNull(resources);
        var tokens = new ResourceDictionary();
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
        dictionary.ThemeDictionaries[ThemeVariant.Dark] = Brushes(SemanticTokens.ForAccent(Theme.Dark, accent));
        dictionary.ThemeDictionaries[ThemeVariant.Light] = Brushes(SemanticTokens.ForAccent(Theme.Light, accent));
        return dictionary;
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

    /// <summary>The accent's dictionary, marked so it can be found and swapped.</summary>
    private sealed class AccentResources(AccentId accent) : ResourceDictionary
    {
        public AccentId Accent { get; } = accent;
    }
}
