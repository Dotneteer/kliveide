using Avalonia;
using Avalonia.Media;
using Avalonia.Media.Fonts;

namespace Klive.Theming;

/// <summary>One of the bundled monospace fonts, for code and data (rule V9).</summary>
/// <param name="Id">The name settings store.</param>
/// <param name="DisplayName">The name in menus.</param>
/// <param name="FamilyName">The font's family name inside the collection.</param>
/// <param name="CharacterWidth">How wide every character is, in em: what a column of data needs.</param>
public sealed record MonospaceFont(string Id, string DisplayName, string FamilyName, double CharacterWidth)
{
    /// <summary>The family to give a view, from the bundled collection.</summary>
    public FontFamily Family => new($"{KliveFonts.CollectionKey}#{FamilyName}");
}

/// <summary>
/// The bundled fonts (rules V8-V11): Inter for the UI, and the monospace fonts for code and data,
/// as TTF files embedded in this assembly. Every font is bundled, so the app looks the same on
/// every platform.
/// </summary>
public static class KliveFonts
{
    /// <summary>The key of the font collection the fonts are registered under.</summary>
    public const string CollectionKey = "fonts:Klive";

    /// <summary>The UI font: menus, tabs, headers, buttons and dialogs.</summary>
    public static FontFamily Ui { get; } = new($"{CollectionKey}#Inter");

    /// <summary>
    /// The monospace fonts, the default first. The editor font and the panel font are two settings
    /// that each pick one of these (rule V9).
    /// </summary>
    public static IReadOnlyList<MonospaceFont> Monospace { get; } =
    [
        new("iosevka", "Iosevka", "Iosevka", 0.5),
        new("inconsolata", "Inconsolata", "Inconsolata", 0.5),
        new("noto-sans-mono", "Noto Sans Mono", "Noto Sans Mono", 0.6),
        new("jetbrains-mono", "JetBrains Mono", "JetBrains Mono", 0.6),
        new("fira-code", "Fira Code", "Fira Code", 1200.0 / 1950),
    ];

    /// <summary>The default monospace font, Iosevka: its narrow characters fit the most columns.</summary>
    public static MonospaceFont DefaultMonospace => Monospace[0];

    /// <summary>The monospace font with <paramref name="id"/>, or the default for an unknown id.</summary>
    public static MonospaceFont MonospaceOf(string? id) =>
        Monospace.FirstOrDefault(f => f.Id == id) ?? DefaultMonospace;

    /// <summary>
    /// Registers the bundled fonts and makes Inter the default font of every control. Call it
    /// instead of <c>WithInterFont()</c>: Klive ships its own Inter, with an italic and tabular
    /// digits.
    /// </summary>
    public static AppBuilder WithKliveFonts(this AppBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        return builder
            .ConfigureFonts(fonts => fonts.AddFontCollection(new EmbeddedFontCollection(
                new Uri(CollectionKey), new Uri("avares://Klive.Theming/Fonts"))))
            .With(new FontManagerOptions { DefaultFamilyName = $"{CollectionKey}#Inter" });
    }
}
