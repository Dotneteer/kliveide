using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Interactivity;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

public class MenuBarTests
{
    private static MainWindow WindowWith(MenuBarKind kind)
    {
        var app = (App)Application.Current!;
        var before = app.MenuBar;
        try
        {
            app.MenuBar = kind;
            var window = app.CreateMainWindow();
            window.Show();
            return window;
        }
        finally
        {
            app.MenuBar = before;
        }
    }

    private static MenuItem Item(ItemsControl parent, string header) =>
        parent.Items.OfType<MenuItem>().Single(i => (string?)i.Header == header);

    [AvaloniaFact]
    public void The_in_window_bar_sits_above_the_toolbar_with_the_menus_that_have_items()
    {
        var window = WindowWith(MenuBarKind.InWindow);
        var bar = window.MenuBar!;

        Assert.Equal(["File", "View", "Machine", "Help"], bar.Items.OfType<MenuItem>().Select(i => (string?)i.Header));
        Assert.Equal(0, bar.Bounds.Top);
        Assert.Equal(bar.Bounds.Bottom, window.GetControl<Border>("Toolbar").Bounds.Top);
        Assert.Null(NativeMenu.GetMenu(window));
    }

    [AvaloniaFact]
    public void An_in_window_item_runs_its_command_and_shows_its_shortcut()
    {
        var window = WindowWith(MenuBarKind.InWindow);
        var view = Item(window.MenuBar!, "View");
        view.Open();
        var fullScreen = Item(view, "Toggle Full Screen");

        Assert.Equal(((App)Application.Current!).Commands["view.toggleFullScreen"].Shortcut, fullScreen.InputGesture);
        Assert.True(fullScreen.IsEffectivelyEnabled);
        fullScreen.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));

        Assert.Equal(WindowState.FullScreen, window.WindowState);
    }

    [AvaloniaFact]
    public void With_native_menus_the_window_has_no_bar_and_gives_macOS_its_menus()
    {
        var window = WindowWith(MenuBarKind.MacOSNative);

        Assert.Null(window.MenuBar);
        var menus = NativeMenu.GetMenu(window)!.Items.OfType<NativeMenuItem>().ToList();
        Assert.Equal(["File", "Edit", "View", "Machine", "Help"], menus.Select(m => m.Header));
        Assert.Equal(["Open File..."], menus[0].Menu!.Items.OfType<NativeMenuItem>().Select(i => i.Header));
        Assert.Equal(["Undo", "Redo"], menus[1].Menu!.Items.OfType<NativeMenuItem>().Select(i => i.Header));
        Assert.Equal(
            ["Machine Type", "Run Machine", "Pause", "Stop", "Restart", "Speed", "Sound", "Tape", "Floppy Disks", "Cartridge", "ZX Spectrum 48K"],
            menus[3].Menu!.Items.OfType<NativeMenuItem>().Where(i => i is not NativeMenuItemSeparator).Select(i => i.Header));
        Assert.Equal(["Klive IDE Home Page"], menus[4].Menu!.Items.OfType<NativeMenuItem>().Select(i => i.Header));
    }
}
