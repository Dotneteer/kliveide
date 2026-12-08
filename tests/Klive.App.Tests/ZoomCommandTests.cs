using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Headless.XUnit;
using Klive.Shell.Commands;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Klive.Theming;
using Xunit;

namespace Klive.App.Tests;

public class ZoomCommandTests
{
    private static App App => (App)Application.Current!;

    private static void Isolated(Action test)
    {
        var settings = App.Settings;
        var store = App.Store;
        var menuBar = App.MenuBar;
        try
        {
            test();
        }
        finally
        {
            App.Store = store;
            App.MenuBar = menuBar;
            App.Apply(settings);
        }
    }

    [AvaloniaFact]
    public void Zoom_In_Out_and_Actual_Size_step_by_ten_percent_and_stop_at_the_ends() => Isolated(() =>
    {
        var zoomIn = App.Commands[CommandIds.ZoomIn];
        var zoomOut = App.Commands[CommandIds.ZoomOut];
        var reset = App.Commands[CommandIds.ZoomReset];
        Assert.False(reset.CanRun);

        Assert.True(zoomIn.Run());
        Assert.Equal(110, App.Settings.ZoomPercent);
        Assert.Equal(1.1, KliveTheme.CurrentZoom(App.Resources), precision: 9);
        Assert.True(reset.CanRun);

        App.Zoom(300);
        Assert.False(zoomIn.CanRun);
        Assert.False(zoomIn.Run());
        Assert.Equal(300, App.Settings.ZoomPercent);

        App.Zoom(50);
        Assert.False(zoomOut.CanRun);
        Assert.True(zoomIn.CanRun);

        Assert.True(reset.Run());
        Assert.Equal(100, App.Settings.ZoomPercent);
        Assert.Equal(1, KliveTheme.CurrentZoom(App.Resources));
    });

    [AvaloniaFact]
    public void A_change_of_can_run_reaches_the_menus() => Isolated(() =>
    {
        var notified = 0;
        App.Commands[CommandIds.ZoomIn].CanExecuteChanged += (_, _) => notified++;

        App.Zoom(300);

        Assert.True(notified > 0);
    });

    [AvaloniaFact]
    public void The_zoom_is_saved() => Isolated(() =>
    {
        var folder = Directory.CreateTempSubdirectory("klive-zoom-");
        try
        {
            var file = Path.Combine(folder.FullName, SettingsStore.FileName);
            App.Store = new SettingsStore(file);

            App.Commands.Run(CommandIds.ZoomIn);
            App.Commands.Run(CommandIds.ZoomIn);

            Assert.Equal(120, new SettingsStore(file).Load().Settings.ZoomPercent);
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    });

    [AvaloniaFact]
    public void The_frame_text_and_a_popup_grow_with_the_zoom() => Isolated(() =>
    {
        App.MenuBar = MenuBarKind.InWindow;
        var window = App.CreateMainWindow();
        var popupText = new TextBlock { Text = "A popup" };
        var popup = new Popup { Child = popupText, PlacementTarget = window };
        ((Panel)window.GetControl<Panel>("Middle")).Children.Add(popup);
        window.Show();
        popup.Open();
        var file = window.MenuBar!.Items.OfType<MenuItem>().First();
        Assert.Equal(13, window.FontSize);
        Assert.Equal(13, popupText.FontSize);
        Assert.Equal(13, file.FontSize);

        App.Zoom(150);
        window.UpdateLayout();

        Assert.Equal(19.5, window.FontSize);
        Assert.Equal(19.5, file.FontSize);
        Assert.Equal(19.5, popupText.FontSize);
        // 67.5, rounded by the layout to whole pixels.
        Assert.Equal(68, window.GetControl<Border>("Toolbar").Bounds.Height);
        Assert.Equal(16.5, Tip(window));
        Assert.Equal(1024, window.MinWidth);
    });

    [AvaloniaFact]
    public void View_Zoom_lists_the_zoom_levels_and_checks_the_current_one() => Isolated(() =>
    {
        Assert.All(UserSettings.ZoomLevels, percent => Assert.True(UserSettings.IsValidZoom(percent)));
        var levels = UserSettings.ZoomLevels.Select(percent => App.Commands[CommandIds.ZoomLevel(percent)]).ToList();
        Assert.Equal(UserSettings.ZoomLevels.Select(percent => $"{percent}%"), levels.Select(c => c.Name));
        Assert.Equal([CommandIds.ZoomLevel(100)], levels.Where(c => c.IsChecked).Select(c => c.Id));

        Assert.Equal([50, 60, 75, 90, 100, 110, 150, 175, 200], UserSettings.ZoomLevels);

        App.Commands.Run(CommandIds.ZoomLevel(175));

        Assert.Equal(175, App.Settings.ZoomPercent);
        Assert.Equal(1.75, KliveTheme.CurrentZoom(App.Resources), precision: 9);
        Assert.Equal([CommandIds.ZoomLevel(175)], levels.Where(c => c.IsChecked).Select(c => c.Id));

        // A zoom stepped to between the levels checks none; from 175% the next step is 180%.
        App.Commands.Run(CommandIds.ZoomIn);

        Assert.Equal(180, App.Settings.ZoomPercent);
        Assert.DoesNotContain(levels, c => c.IsChecked);
    });

    private static double Tip(Window window)
    {
        var tip = new ToolTip { Content = "tip" };
        ((Panel)window.GetControl<Panel>("Middle")).Children.Add(tip);
        tip.ApplyStyling();
        return tip.FontSize;
    }
}
