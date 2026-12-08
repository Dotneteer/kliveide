namespace Klive.Shell.Audio;

/// <summary>
/// The sound levels (ZX Spectrum 48K plan, A3): the current Klive IDE's, a user setting from the
/// Machine menu (U1). High is the default, as there.
/// </summary>
public static class SoundLevels
{
    /// <summary>No sound.</summary>
    public const double Mute = 0;

    /// <summary>Low.</summary>
    public const double Low = 0.2;

    /// <summary>Medium.</summary>
    public const double Medium = 0.4;

    /// <summary>High: the default.</summary>
    public const double High = 0.8;

    /// <summary>Highest.</summary>
    public const double Highest = 1.0;

    /// <summary>The levels, by name, from the quietest.</summary>
    public static IReadOnlyList<(string Name, double Level)> All { get; } =
    [
        ("Mute", Mute),
        ("Low", Low),
        ("Medium", Medium),
        ("High", High),
        ("Highest", Highest),
    ];
}
