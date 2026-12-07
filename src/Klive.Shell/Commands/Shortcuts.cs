using Avalonia.Input;

namespace Klive.Shell.Commands;

/// <summary>One shortcut of the table: on macOS and on Windows and Linux; <see langword="null"/> for none.</summary>
/// <param name="MacOS">The shortcut on macOS.</param>
/// <param name="Others">The shortcut on Windows and Linux.</param>
public sealed record Shortcut(string? MacOS, string? Others)
{
    /// <summary>The same shortcut on every platform.</summary>
    public static Shortcut Everywhere(string shortcut) => new(shortcut, shortcut);
}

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
    public static IReadOnlyDictionary<string, Shortcut> Table { get; } = new Dictionary<string, Shortcut>
    {
        [CommandIds.Settings] = new("Cmd+OemComma", null),
        [CommandIds.Quit] = new("Cmd+Q", null),
        [CommandIds.ZoomReset] = Shortcut.Everywhere("Cmd+D0"),
        [CommandIds.ZoomIn] = Shortcut.Everywhere("Cmd+OemPlus"),
        [CommandIds.ZoomOut] = Shortcut.Everywhere("Cmd+OemMinus"),
        [CommandIds.TogglePrimarySideBar] = Shortcut.Everywhere("Cmd+B"),
        [CommandIds.ToggleSecondarySideBar] = Shortcut.Everywhere("Cmd+Alt+B"),
        [CommandIds.TogglePanel] = Shortcut.Everywhere("Cmd+J"),
        [CommandIds.ToggleFullScreen] = Shortcut.Everywhere("Ctrl+Shift+F9"),
        [CommandIds.OpenFile] = Shortcut.Everywhere("Cmd+O"),
        [CommandIds.Save] = Shortcut.Everywhere("Cmd+S"),
        [CommandIds.Undo] = Shortcut.Everywhere("Cmd+Z"),
        [CommandIds.Redo] = new("Cmd+Shift+Z", "Ctrl+Y"),
        [CommandIds.MachineRun] = Shortcut.Everywhere("F5"),
        [CommandIds.MachineDebug] = Shortcut.Everywhere("Ctrl+F5"),
        [CommandIds.MachinePause] = Shortcut.Everywhere("Shift+F5"),
        [CommandIds.MachineStop] = Shortcut.Everywhere("F4"),
        [CommandIds.MachineRestart] = Shortcut.Everywhere("Shift+F4"),
        [CommandIds.StepInto] = new("F12", "F11"),
        [CommandIds.StepOver] = Shortcut.Everywhere("F10"),
        [CommandIds.StepOut] = new("Shift+F12", "Shift+F11"),
    };

    /// <summary>The table's shortcuts as gestures for one platform.</summary>
    public static IReadOnlyDictionary<string, KeyGesture> For(bool macOS) =>
        Table
            .Select(entry => (entry.Key, Text: macOS ? entry.Value.MacOS : entry.Value.Others))
            .Where(entry => entry.Text is not null)
            .ToDictionary(entry => entry.Key, entry => Parse(entry.Text!, macOS));

    /// <summary>The table's shortcuts for the platform the app runs on.</summary>
    public static IReadOnlyDictionary<string, KeyGesture> ForThisPlatform() => For(OperatingSystem.IsMacOS());

    /// <summary>Parses one shortcut of the table's form for one platform.</summary>
    public static KeyGesture Parse(string shortcut, bool macOS)
    {
        var parts = shortcut.Split('+').Select(part => part == "Cmd" ? (macOS ? "Meta" : "Ctrl") : part);
        return KeyGesture.Parse(string.Join('+', parts));
    }
}
