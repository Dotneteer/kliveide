using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.LogicalTree;
using Avalonia.Media;
using Klive.Layout.Views;
using Klive.Shell.Icons;
using Klive.Shell.Menus;
using Klive.Theming;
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
             IconIds.StepInto, IconIds.StepOver, IconIds.StepOut,
             IconIds.Keyboard, IconIds.FastLoad, IconIds.RewindTape],
            icons);
        window.Close();
    }

    [AvaloniaFact]
    public void Toolbar_icons_are_a_size_up_from_the_others()
    {
        // Icons plan, I15: Icon.Md in ControlMd buttons, on a 45-pixel toolbar.
        var window = Open();
        window.UpdateLayout();
        var button = window.MachineControls.Children.OfType<Button>().First();
        var icon = Assert.IsType<KliveIcon>(button.Content);

        Assert.Equal(20, icon.EffectiveSize);
        Assert.Equal(new Size(30, 30), button.Bounds.Size);
        Assert.Equal(45, window.GetControl<Border>("Toolbar").Bounds.Height);
        window.Close();
    }

    [AvaloniaFact]
    public void Toolbar_icons_are_coloured_by_what_they_do_and_grey_when_disabled()
    {
        // The machine is stopped: Run and Debug can run, the rest cannot.
        var window = Open();
        var buttons = window.MachineControls.Children.OfType<Button>().ToList();

        Assert.Equal(["run", "debug", "debug", "stop", "run", "debug", "debug", "debug", "plain", "plain", "plain"],
            buttons.Select(b => b.Classes.Single(c => c is "run" or "debug" or "stop" or "plain")));
        Assert.Equal(Colour(window, TokenKeys.ToolbarIconRun), IconColour(buttons[0]));
        Assert.Equal(Colour(window, TokenKeys.ToolbarIconDebug), IconColour(buttons[1]));
        Assert.All(buttons.Skip(2).Take(6), b => Assert.Equal(Colour(window, TokenKeys.TextDisabled), IconColour(b)));
        // The keyboard and Fast Load are the text's colour; Rewind needs a tape.
        Assert.Equal(Colour(window, TokenKeys.TextPrimary), IconColour(buttons[8]));
        Assert.Equal(Colour(window, TokenKeys.TextPrimary), IconColour(buttons[9]));
        Assert.Equal(Colour(window, TokenKeys.TextDisabled), IconColour(buttons[10]));
        window.Close();

        static Color IconColour(Button button) =>
            ((ISolidColorBrush)Assert.IsType<KliveIcon>(button.Content).Foreground!).Color;

        static Color Colour(MainWindow window, string key) =>
            window.TryFindResource(key, window.ActualThemeVariant, out var value) ? ((ISolidColorBrush)value!).Color : default;
    }
}
