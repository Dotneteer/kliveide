using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.LogicalTree;
using Klive.Layout.Views;
using Klive.Shell.Icons;
using Klive.Shell.Menus;
using Klive.Theming.Icons;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The shell draws its icons from the icon set (icons plan, step 4).</summary>
public class IconViewTests
{
    private static App App => (App)Application.Current!;

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        window.FakeDocuments.OpenMemory();
        window.UpdateLayout();
        return window;
    }

    [AvaloniaFact]
    public void The_layouts_views_draw_icons_of_the_set()
    {
        Assert.Equal(IconIds.Close, LayoutIcons.Close);
        Assert.Equal(IconIds.Unsaved, LayoutIcons.Unsaved);
        Assert.Equal(IconIds.PaneExpanded, LayoutIcons.Expanded);
        Assert.Equal(IconIds.PaneCollapsed, LayoutIcons.Collapsed);
        Assert.Equal(IconIds.DocumentList, LayoutIcons.DocumentList);
        Assert.IsType<KliveIcon>(LayoutIcons.Factory(IconIds.Refresh));
    }

    [AvaloniaFact]
    public void Every_icon_the_main_window_shows_is_one_of_the_set()
    {
        var window = Open();
        var icons = window.GetLogicalDescendants().OfType<KliveIcon>().ToList();

        Assert.NotEmpty(icons);
        // Only a pane-made activity may have no icon of its own; the main window has none yet.
        Assert.All(icons, icon => Assert.True(KliveIcons.Find(icon.Icon) != null, $"\"{icon.Icon}\" is not an icon of the set."));
        Assert.Contains(icons, icon => icon.Icon == IconIds.Explorer);
        Assert.Contains(icons, icon => icon.Icon == IconIds.Memory);
        Assert.Contains(icons, icon => icon.Icon == IconIds.Refresh);
        window.Close();
    }

    [AvaloniaFact]
    public void No_button_shows_a_symbol_as_text()
    {
        var window = Open();

        // The stand-in symbols (▶, ↻, ×, …) are gone: a button's content is never a short text.
        foreach (var button in window.GetLogicalDescendants().OfType<Button>())
        {
            Assert.False(button.Content is string { Length: <= 2 }, $"A button shows \"{button.Content}\".");
        }

        window.Close();
    }

    [AvaloniaFact]
    public void The_toolbar_shows_the_machine_commands_icons()
    {
        var window = Open();
        var icons = window.MachineControls.Children.OfType<Button>()
            .Select(b => Assert.IsType<KliveIcon>(b.Content).Icon)
            .ToList();

        Assert.Equal(
            [IconIds.Run, IconIds.RunDebug, IconIds.Pause, IconIds.Stop, IconIds.Restart,
             IconIds.StepInto, IconIds.StepOver, IconIds.StepOut],
            icons);
        window.Close();
    }
}
