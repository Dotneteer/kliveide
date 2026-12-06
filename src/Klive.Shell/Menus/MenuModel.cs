using Klive.Shell.Commands;

namespace Klive.Shell.Menus;

/// <summary>Which menu bar the menus are for (UI shell plan, B3).</summary>
public enum MenuBarKind
{
    /// <summary>The macOS menu bar at the top of the screen, with the application menu first.</summary>
    MacOSNative,

    /// <summary>A menu bar inside the main window: Windows, Linux, and macOS when the setting asks for it.</summary>
    InWindow,
}

/// <summary>An entry of a menu.</summary>
public abstract record MenuEntry;

/// <summary>A menu item that runs a command; the command gives its name and shortcut.</summary>
/// <param name="Command">The command.</param>
public sealed record CommandEntry(Command Command) : MenuEntry;

/// <summary>A line between groups of items.</summary>
public sealed record SeparatorEntry : MenuEntry;

/// <summary>An item that opens a submenu, such as View › Zoom.</summary>
/// <param name="Label">The item's text.</param>
/// <param name="Entries">The submenu's entries.</param>
public sealed record SubmenuEntry(string Label, IReadOnlyList<MenuEntry> Entries) : MenuEntry;

/// <summary>A menu of the menu bar, such as File.</summary>
/// <param name="Label">The menu's title.</param>
/// <param name="Entries">Its entries.</param>
/// <param name="IsApplicationMenu">Whether it is the macOS application menu, which the system titles with the app's name.</param>
public sealed record TopMenu(string Label, IReadOnlyList<MenuEntry> Entries, bool IsApplicationMenu = false);
