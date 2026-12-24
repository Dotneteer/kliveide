using System.Text.Json;
using Klive.Layout;
using Klive.Shell.Audio;
using Klive.Shell.Machines;
using Klive.Theming;

namespace Klive.Shell.Settings;

/// <summary>Where the menus are on macOS (UI shell plan, B3). Windows and Linux always show them in the window.</summary>
public enum MacMenuBar
{
    /// <summary>In the system's menu bar at the top of the screen, the default.</summary>
    Native,

    /// <summary>In a menu bar inside the main window, as on Windows and Linux.</summary>
    InWindow,
}

/// <summary>
/// The user's settings, the same for every project. Every property has its default here, so a
/// missing or broken value in the file falls back to it.
/// </summary>
public sealed record UserSettings
{
    /// <summary>The smallest zoom, in percent.</summary>
    public const int MinZoomPercent = 50;

    /// <summary>The largest zoom, in percent.</summary>
    public const int MaxZoomPercent = 300;

    /// <summary>One zoom step, in percent (UI shell plan, V13).</summary>
    public const int ZoomStepPercent = 10;

    /// <summary>The theme (V2).</summary>
    public Theme Theme { get; init; } = Theme.Dark;

    /// <summary>The accent (V2, V4).</summary>
    public AccentId Accent { get; init; } = AccentId.SinclairBlue;

    /// <summary>The zoom of the whole UI, in percent: a step between the minimum and the maximum (V13).</summary>
    public int ZoomPercent { get; init; } = 100;

    /// <summary>Where the menus are on macOS (B3).</summary>
    public MacMenuBar MacMenuBar { get; init; } = MacMenuBar.Native;

    /// <summary>
    /// The ids of the status bar items the user hid (B2), sorted. An id the IDE does not show now
    /// stays: its item may come back, for example with its document.
    /// </summary>
    public IReadOnlyList<string> HiddenStatusBarItems { get; init; } = [];

    /// <summary>Whether the emulator shows the virtual keyboard, as the current Klive IDE keeps it; shown by default.</summary>
    public bool ShowKeyboard { get; init; } = true;

    /// <summary>How the emulator's picture is scaled into its space, from View › Emulator Screen.</summary>
    public ScreenScaling EmulatorScreen { get; init; } = ScreenScaling.Fit;

    /// <summary>
    /// The machine's model, from Machine › Machine Type (ZX Spectrum 48K plan, U1, U2): its id in
    /// <see cref="MachineModels"/>, such as <c>sp48/pal</c> or <c>spp3e/plus3-fdd1</c> (ZX
    /// Spectrum 128K plan, U3; ZX Spectrum +2A/+3 plan, U5).
    /// </summary>
    public string MachineModel { get; init; } = MachineModels.Sp48Pal.Id;

    /// <summary>The clock multiplier, from Machine › Speed: one of <see cref="ClockMultipliers"/>.</summary>
    public int ClockMultiplier { get; init; } = 1;

    /// <summary>The sound level, from Machine › Sound: one of <see cref="SoundLevels.All"/>.</summary>
    public double SoundLevel { get; init; } = SoundLevels.High;

    /// <summary>Fast loading from the tape (T2), from Machine › Tape › Fast Load.</summary>
    public bool FastLoad { get; init; } = true;

    /// <summary>The ULA's snow effect, on as in the current Klive IDE.</summary>
    public bool SnowEffect { get; init; } = true;

    /// <summary>The late ULA timing, off as in the current Klive IDE.</summary>
    public bool LateUlaTiming { get; init; }

    /// <summary>
    /// The full path of the user's own TR-DOS ROM, which connects the disk drives of the Pentagon, and of
    /// the Scorpion without its own ROM (ZX Spectrum clones plan, R1); <see langword="null"/> for none. The file may be gone or wrong: <see cref="RomFile"/> says so.
    /// </summary>
    public string? TrdosRomFile { get; init; }

    /// <summary>
    /// The full path of the user's own Scorpion ROM, 64K, which the Scorpion boots (ZX Spectrum clones plan,
    /// R1); <see langword="null"/> for none: it then boots the 128K's ROMs.
    /// </summary>
    public string? ScorpionRomFile { get; init; }

    /// <summary>
    /// The full path of the user's own Timex Computer 2048 ROM, 16K (ZX Spectrum clones plan, R1);
    /// <see langword="null"/> for none: the machine then boots the 48K's ROM.
    /// </summary>
    public string? Tc2048RomFile { get; init; }

    /// <summary>The full path of the user's own Timex Computer 2068 ROM, 24K, as <see cref="Tc2048RomFile"/>.</summary>
    public string? Tc2068RomFile { get; init; }

    /// <summary>The full path of the user's own Timex Sinclair 2068 ROM, 24K, as <see cref="Tc2048RomFile"/>.</summary>
    public string? Ts2068RomFile { get; init; }

    /// <summary>
    /// The layout the IDE had when it closed last (S1): the main window, the side bars, the panel
    /// and the panes; <see langword="null"/> for the default layout.
    /// </summary>
    public SavedShell? Layout { get; init; }

    /// <summary>
    /// The documents open when the IDE closed last, in the main window and the pop-out windows
    /// (S1); <see langword="null"/> for the default ones. They are a project's part of the layout,
    /// kept in the user settings while there are no projects (S2).
    /// </summary>
    public SavedDocuments? Documents { get; init; }

    /// <summary>
    /// Whether <paramref name="other"/> holds the same values, the hidden items compared one by
    /// one and the layout as the file writes it.
    /// </summary>
    public bool Equals(UserSettings? other) =>
        other is not null && Theme == other.Theme && Accent == other.Accent && ZoomPercent == other.ZoomPercent
        && MacMenuBar == other.MacMenuBar && HiddenStatusBarItems.SequenceEqual(other.HiddenStatusBarItems)
        && MachineModel == other.MachineModel && ClockMultiplier == other.ClockMultiplier
        && SoundLevel.Equals(other.SoundLevel) && FastLoad == other.FastLoad && SnowEffect == other.SnowEffect
        && LateUlaTiming == other.LateUlaTiming && EmulatorScreen == other.EmulatorScreen
        && ShowKeyboard == other.ShowKeyboard && UserRoms.SameFiles(this, other)
        && Json(Layout, SettingsJsonContext.Default.SavedShell) == Json(other.Layout, SettingsJsonContext.Default.SavedShell)
        && Json(Documents, SettingsJsonContext.Default.SavedDocuments) == Json(other.Documents, SettingsJsonContext.Default.SavedDocuments);

    private static string? Json<T>(T? value, System.Text.Json.Serialization.Metadata.JsonTypeInfo<T> type)
        where T : class => value is null ? null : JsonSerializer.Serialize(value, type);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(Theme, Accent, ZoomPercent, MacMenuBar, HiddenStatusBarItems.Count);

    /// <summary>The zoom of View › Zoom › Actual Size.</summary>
    public const int ActualSizePercent = 100;

    /// <summary>
    /// The zoom levels View › Zoom lists, every one valid (<see cref="IsValidZoom"/>). 75% and
    /// 175% are off Zoom In's and Zoom Out's 10% steps.
    /// </summary>
    public static IReadOnlyList<int> ZoomLevels { get; } = [50, 60, 75, 90, 100, 110, 150, 175, 200];

    /// <summary>
    /// The zoom one step in from <paramref name="percent"/>: the next 10% step, so 75% goes to
    /// 80%; never past the maximum.
    /// </summary>
    public static int ZoomedIn(int percent) =>
        Math.Min(MaxZoomPercent, (percent / ZoomStepPercent * ZoomStepPercent) + ZoomStepPercent);

    /// <summary>
    /// The zoom one step out from <paramref name="percent"/>: the previous 10% step, so 75% goes
    /// to 70%; never past the minimum.
    /// </summary>
    public static int ZoomedOut(int percent) =>
        Math.Max(MinZoomPercent, ((percent + ZoomStepPercent - 1) / ZoomStepPercent * ZoomStepPercent) - ZoomStepPercent);

    /// <summary>Whether a zoom value is one the IDE offers: a 10% step from the minimum to the maximum, or a level of the menu.</summary>
    public static bool IsValidZoom(int percent) =>
        (percent is >= MinZoomPercent and <= MaxZoomPercent && percent % ZoomStepPercent == 0) || ZoomLevels.Contains(percent);

    /// <summary>The clock multipliers Machine › Speed lists: the current Klive IDE's.</summary>
    public static IReadOnlyList<int> ClockMultipliers { get; } = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24];

    /// <summary>Whether a clock multiplier is one the IDE offers.</summary>
    public static bool IsValidClockMultiplier(int multiplier) => ClockMultipliers.Contains(multiplier);

    /// <summary>Whether a sound level is one the IDE offers.</summary>
    public static bool IsValidSoundLevel(double level) => SoundLevels.All.Any(l => l.Level.Equals(level));
}
