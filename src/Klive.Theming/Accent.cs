namespace Klive.Theming;

/// <summary>The six accents (rule V4).</summary>
public enum AccentId
{
    /// <summary>The default accent.</summary>
    SinclairBlue,

    /// <summary>A magenta.</summary>
    SpectrumMagenta,

    /// <summary>A gold.</summary>
    Ember,

    /// <summary>A violet.</summary>
    Ultraviolet,

    /// <summary>A teal.</summary>
    DeepTeal,

    /// <summary>A green.</summary>
    PhosphorGreen,
}

/// <summary>An accent: the app's one highlight color, chosen by the user apart from the theme.</summary>
/// <param name="Id">Which accent it is.</param>
/// <param name="Label">Its name in the menus.</param>
/// <param name="Solid">The accent itself, for fills, indicators and accent text.</param>
/// <param name="Secondary">
/// A second hue of the same accent, derived from <paramref name="Solid"/> by turning its hue, for two
/// things in one view that must both read as accent yet stay apart.
/// </param>
public sealed record Accent(AccentId Id, string Label, ThemedColor Solid, ThemedColor Secondary);
