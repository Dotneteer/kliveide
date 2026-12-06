namespace Klive.Theming;

/// <summary>The two themes (rule V2). The theme and the accent are separate user settings.</summary>
public enum Theme
{
    /// <summary>The dark theme, the default.</summary>
    Dark,

    /// <summary>The light theme.</summary>
    Light,
}

/// <summary>A color with one value per theme.</summary>
/// <param name="Dark">The value in the dark theme.</param>
/// <param name="Light">The value in the light theme.</param>
public readonly record struct ThemedColor(Avalonia.Media.Color Dark, Avalonia.Media.Color Light)
{
    /// <summary>The value in <paramref name="theme"/>.</summary>
    public Avalonia.Media.Color In(Theme theme) => theme == Theme.Dark ? Dark : Light;

    internal static ThemedColor Parse(string dark, string light) =>
        new(Avalonia.Media.Color.Parse(dark), Avalonia.Media.Color.Parse(light));
}
