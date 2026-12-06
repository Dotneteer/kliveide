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
        var dialog = new SettingsWindow(settings, showMenuBar: true);
        dialog.Show();

        Assert.Equal(settings, dialog.Edited);
        Assert.Equal("Deep Teal", dialog.GetControl<ComboBox>("AccentChoice").SelectedItem!.ToString());
        Assert.Equal("120%", dialog.GetControl<ComboBox>("ZoomChoice").SelectedItem!.ToString());

        dialog.GetControl<ComboBox>("ThemeChoice").SelectedIndex = 0;
        dialog.GetControl<ComboBox>("ZoomChoice").SelectedIndex = 0;
        dialog.GetControl<ComboBox>("MenuBarChoice").SelectedIndex = 1;

        Assert.Equal(
            settings with { Theme = Theme.Dark, ZoomPercent = 50, MacMenuBar = MacMenuBar.InWindow },
            dialog.Edited);
    }

    [AvaloniaFact]
    public void The_menu_bar_setting_shows_only_where_it_applies()
    {
        var dialog = new SettingsWindow(new UserSettings(), showMenuBar: false);

        Assert.False(dialog.GetControl<ComboBox>("MenuBarChoice").IsVisible);
        Assert.Equal(26, dialog.GetControl<ComboBox>("ZoomChoice").ItemCount);
    }

    [AvaloniaFact]
    public void About_names_the_version_and_the_platform()
    {
        var about = new AboutWindow();

        Assert.StartsWith("Version 0.", about.GetControl<TextBlock>("Version").Text, StringComparison.Ordinal);
        Assert.Contains("Avalonia 12.", about.GetControl<TextBlock>("Platform").Text, StringComparison.Ordinal);
    }
}
