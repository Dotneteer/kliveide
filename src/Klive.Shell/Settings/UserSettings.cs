using System.Text.Json;
using Klive.Layout;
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
        && Json(Layout, SettingsJsonContext.Default.SavedShell) == Json(other.Layout, SettingsJsonContext.Default.SavedShell)
        && Json(Documents, SettingsJsonContext.Default.SavedDocuments) == Json(other.Documents, SettingsJsonContext.Default.SavedDocuments);

    private static string? Json<T>(T? value, System.Text.Json.Serialization.Metadata.JsonTypeInfo<T> type)
        where T : class => value is null ? null : JsonSerializer.Serialize(value, type);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(Theme, Accent, ZoomPercent, MacMenuBar, HiddenStatusBarItems.Count);

    /// <summary>The zoom of View › Zoom › Actual Size.</summary>
    public const int ActualSizePercent = 100;

    /// <summary>The zoom levels View › Zoom lists, every one valid (<see cref="IsValidZoom"/>).</summary>
    public static IReadOnlyList<int> ZoomLevels { get; } = [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 200, 250, 300];

    /// <summary>The zoom one step in from <paramref name="percent"/>, never past the maximum.</summary>
    public static int ZoomedIn(int percent) => Math.Min(MaxZoomPercent, percent + ZoomStepPercent);

    /// <summary>The zoom one step out from <paramref name="percent"/>, never past the minimum.</summary>
    public static int ZoomedOut(int percent) => Math.Max(MinZoomPercent, percent - ZoomStepPercent);

    /// <summary>Whether a zoom value is one the IDE offers.</summary>
    public static bool IsValidZoom(int percent) =>
        percent is >= MinZoomPercent and <= MaxZoomPercent && percent % ZoomStepPercent == 0;
}
