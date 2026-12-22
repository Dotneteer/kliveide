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
/// <param name="LiveLabel">The item's text when it changes, as the machine's submenu's does; it wins over <paramref name="Label"/>.</param>
public sealed record SubmenuEntry(string Label, IReadOnlyList<MenuEntry> Entries, MenuLabel? LiveLabel = null) : MenuEntry
{
    /// <summary>The item's text now.</summary>
    public string Text => LiveLabel?.Text ?? Label;

    /// <summary>Whether the item opens its submenu now.</summary>
    public bool IsEnabled => LiveLabel?.IsEnabled ?? true;
}

/// <summary>
/// A submenu's text that changes while the menus live, such as Machine › ZX Spectrum 48K, which is
/// named after the machine (ZX Spectrum 128K plan, U2), and whether the submenu opens: a machine
/// without options disables it (ZX Spectrum +2A/+3 plan, U2).
/// </summary>
/// <param name="text">The text at first.</param>
public sealed class MenuLabel(string text)
{
    /// <summary>The text; the menus follow a change.</summary>
    public string Text
    {
        get;
        set
        {
            if (field != value)
            {
                field = value;
                Changed?.Invoke(this, EventArgs.Empty);
            }
        }
    } = text;

    /// <summary>Whether the submenu opens; the menus follow a change.</summary>
    public bool IsEnabled
    {
        get;
        set
        {
            if (field != value)
            {
                field = value;
                Changed?.Invoke(this, EventArgs.Empty);
            }
        }
    } = true;

    /// <summary>Raised after <see cref="Text"/> or <see cref="IsEnabled"/> changed.</summary>
    public event EventHandler? Changed;
}

/// <summary>A menu of the menu bar, such as File.</summary>
/// <param name="Label">The menu's title.</param>
/// <param name="Entries">Its entries.</param>
/// <param name="IsApplicationMenu">Whether it is the macOS application menu, which the system titles with the app's name.</param>
public sealed record TopMenu(string Label, IReadOnlyList<MenuEntry> Entries, bool IsApplicationMenu = false);
