using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Klive.Shell.Settings;
using Klive.Theming;
using Xunit;

namespace Klive.App.Tests;

public class DialogTests
{
    [AvaloniaFact]
    public void The_settings_dialog_shows_the_settings_and_returns_the_edited_ones()
    {
        var settings = new UserSettings { Theme = Theme.Light, Accent = AccentId.DeepTeal, ZoomPercent = 120 };
        var dialog = new SettingsWindow(settings);
        dialog.Show();

        Assert.Equal(settings, dialog.Edited);
        Assert.Equal("At the top of the screen", dialog.GetControl<ComboBox>("MenuBarChoice").SelectedItem!.ToString());

        dialog.GetControl<ComboBox>("MenuBarChoice").SelectedIndex = 1;

        // The theme, the accent and the zoom are the View menu's: the dialog keeps them.
        Assert.Equal(settings with { MacMenuBar = MacMenuBar.InWindow }, dialog.Edited);
    }

    [AvaloniaFact]
    public void About_names_the_version_and_the_platform()
    {
        var about = new AboutWindow();

        Assert.StartsWith("Version 0.", about.GetControl<TextBlock>("Version").Text, StringComparison.Ordinal);
        Assert.Contains("Avalonia 12.", about.GetControl<TextBlock>("Platform").Text, StringComparison.Ordinal);
    }
}
