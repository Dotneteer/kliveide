using Avalonia.Input;

namespace Klive.Shell.Commands;

/// <summary>
/// The one table of keyboard shortcuts. They are placeholders, mostly the current Klive IDE's,
/// until the keyboard shortcuts plan replaces the table.
/// </summary>
public static class Shortcuts
{
    /// <summary>
    /// The shortcuts by command id. <c>Cmd</c> stands for the platform's command key: Command on
    /// macOS, Ctrl elsewhere. <c>Ctrl</c> is the Control key everywhere.
    /// </summary>
    public static IReadOnlyDictionary<string, string> Table { get; } = new Dictionary<string, string>
    {
        [CommandIds.ToggleFullScreen] = "Ctrl+Shift+F9",
    };

    /// <summary>The table's shortcuts as gestures for one platform.</summary>
    public static IReadOnlyDictionary<string, KeyGesture> For(bool macOS) =>
        Table.ToDictionary(entry => entry.Key, entry => Parse(entry.Value, macOS));

    /// <summary>The table's shortcuts for the platform the app runs on.</summary>
    public static IReadOnlyDictionary<string, KeyGesture> ForThisPlatform() => For(OperatingSystem.IsMacOS());

    /// <summary>Parses one shortcut of the table's form for one platform.</summary>
    public static KeyGesture Parse(string shortcut, bool macOS)
    {
        var parts = shortcut.Split('+').Select(part => part == "Cmd" ? (macOS ? "Meta" : "Ctrl") : part);
        return KeyGesture.Parse(string.Join('+', parts));
    }
}
