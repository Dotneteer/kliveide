using Avalonia;
using Avalonia.Controls;
using Klive.Shell.Commands;

namespace Klive.Shell.Menus;

/// <summary>Turns the menu model into Avalonia's menus: the in-window bar, or macOS's native menus (UI shell plan, B3).</summary>
public static class MenuBars
{
    /// <summary>The in-window menu bar. Its items run their commands and show their shortcuts.</summary>
    public static Menu CreateInWindow(IEnumerable<TopMenu> menus)
    {
        var bar = new Menu();
        foreach (var menu in menus)
        {
            bar.Items.Add(new MenuItem { Header = menu.Label, ItemsSource = menu.Entries.Select(InWindowItem).ToList() });
        }

        return bar;
    }

    /// <summary>
    /// Fills macOS's application menu with the application menu of <paramref name="menus"/>. It
    /// must run while the application initializes: Avalonia reads the menu only then.
    /// </summary>
    public static void SetNativeApplicationMenu(IEnumerable<TopMenu> menus, Application application)
    {
        if (menus.FirstOrDefault(m => m.IsApplicationMenu) is { } menu)
        {
            NativeMenu.SetMenu(application, Native(menu.Entries));
        }
    }

    /// <summary>
    /// Shows the other menus in macOS's menu bar while <paramref name="window"/> is active. macOS
    /// shows a window's menus only while its app is the active one.
    /// </summary>
    public static void SetNativeWindowMenus(IEnumerable<TopMenu> menus, Window window)
    {
        var bar = new NativeMenu();
        foreach (var menu in menus.Where(m => !m.IsApplicationMenu))
        {
            bar.Items.Add(new NativeMenuItem { Header = menu.Label, Menu = Native(menu.Entries) });
        }

        NativeMenu.SetMenu(window, bar);
    }

    private static NativeMenu Native(IEnumerable<MenuEntry> entries)
    {
        var menu = new NativeMenu();
        foreach (var entry in entries)
        {
            menu.Items.Add(NativeItem(entry));
        }

        return menu;
    }

    private static Control InWindowItem(MenuEntry entry) => entry switch
    {
        CommandEntry { Command: var command } => InWindowCommandItem(command),
        SubmenuEntry submenu => InWindowSubmenu(submenu),
        _ => new Separator(),
    };

    private static MenuItem InWindowSubmenu(SubmenuEntry submenu)
    {
        var item = new MenuItem { Header = submenu.Text, IsEnabled = submenu.IsEnabled, ItemsSource = submenu.Entries.Select(InWindowItem).ToList() };
        if (submenu.LiveLabel is { } label)
        {
            label.Changed += (_, _) => (item.Header, item.IsEnabled) = (label.Text, label.IsEnabled);
        }

        return item;
    }

    private static NativeMenuItem NativeSubmenu(SubmenuEntry submenu)
    {
        var item = new NativeMenuItem { Header = submenu.Text, IsEnabled = submenu.IsEnabled, Menu = Native(submenu.Entries) };
        if (submenu.LiveLabel is { } label)
        {
            label.Changed += (_, _) => (item.Header, item.IsEnabled) = (label.Text, label.IsEnabled);
        }

        return item;
    }

    private static MenuItem InWindowCommandItem(Command command)
    {
        var item = new MenuItem { Header = command.Name, Command = command, InputGesture = command.Shortcut };
        // Menus live as long as the app, so the handlers never need removing.
        command.NameChanged += (_, _) => item.Header = command.Name;
        if (command.IsToggle)
        {
            item.ToggleType = MenuItemToggleType.CheckBox;
            item.IsChecked = command.IsChecked;
            command.CheckedChanged += (_, _) => item.IsChecked = command.IsChecked;
        }

        return item;
    }

    private static NativeMenuItem NativeCommandItem(Command command)
    {
        var item = new NativeMenuItem { Header = command.Name, Command = command, Gesture = command.Shortcut };
        command.NameChanged += (_, _) => item.Header = command.Name;
        if (command.IsToggle)
        {
            item.ToggleType = MenuItemToggleType.CheckBox;
            item.IsChecked = command.IsChecked;
            command.CheckedChanged += (_, _) => item.IsChecked = command.IsChecked;
        }

        return item;
    }

    private static NativeMenuItemBase NativeItem(MenuEntry entry)
    {
        switch (entry)
        {
            case CommandEntry { Command: var command }:
                return NativeCommandItem(command);
            case SubmenuEntry submenu:
                return NativeSubmenu(submenu);
            default:
                return new NativeMenuItemSeparator();
        }
    }
}
