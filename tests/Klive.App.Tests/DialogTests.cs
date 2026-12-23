using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Interactivity;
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

    /* ZX Spectrum clones plan, R1 */
    [AvaloniaFact]
    public void The_settings_dialog_takes_a_16K_TR_DOS_ROM_and_forgets_it()
    {
        var folder = Directory.CreateTempSubdirectory("klive-rom-");
        try
        {
            var (rom, wrong) = (Path.Combine(folder.FullName, "trdos.rom"), Path.Combine(folder.FullName, "wrong.rom"));
            File.WriteAllBytes(rom, new byte[0x4000]);
            File.WriteAllBytes(wrong, new byte[0x2000]);
            var dialog = new SettingsWindow(new UserSettings());
            dialog.Show();
            var (path, note) = (dialog.GetControl<TextBlock>("TrdosRomPath"), dialog.GetControl<TextBlock>("TrdosRomNote"));
            var forget = dialog.GetControl<Button>("TrdosRomForget");
            Assert.Equal(("None", false), (path.Text, forget.IsEnabled));

            Assert.True(dialog.PickTrdosRom(rom));
            Assert.Equal((rom, rom), (path.Text, dialog.Edited.TrdosRomFile));
            Assert.False(dialog.PickTrdosRom(wrong));
            Assert.Equal("Not a TR-DOS ROM: wrong.rom has 8,192 bytes, not 16,384.", note.Text);
            Assert.Equal(rom, dialog.Edited.TrdosRomFile);

            forget.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            Assert.Null(dialog.Edited.TrdosRomFile);
            Assert.False(forget.IsEnabled);
            dialog.Close();
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    }

    /* ZX Spectrum clones plan, R1 */
    [AvaloniaFact]
    public void The_settings_dialog_takes_a_64K_Scorpion_ROM_beside_the_TR_DOS_ROM()
    {
        var folder = Directory.CreateTempSubdirectory("klive-rom-");
        try
        {
            var (trdos, scorpion) = (Path.Combine(folder.FullName, "trdos.rom"), Path.Combine(folder.FullName, "scorpion.rom"));
            File.WriteAllBytes(trdos, new byte[0x4000]);
            File.WriteAllBytes(scorpion, new byte[0x10000]);
            var dialog = new SettingsWindow(new UserSettings { TrdosRomFile = trdos });
            dialog.Show();

            Assert.False(dialog.PickScorpionRom(trdos));
            Assert.Equal(
                "Not a Scorpion ROM: trdos.rom has 16,384 bytes, not 65,536.", dialog.GetControl<TextBlock>("ScorpionRomNote").Text);
            Assert.True(dialog.PickScorpionRom(scorpion));
            Assert.Equal((trdos, scorpion), (dialog.Edited.TrdosRomFile, dialog.Edited.ScorpionRomFile));

            dialog.GetControl<Button>("ScorpionRomForget").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            Assert.Equal((trdos, null), (dialog.Edited.TrdosRomFile, dialog.Edited.ScorpionRomFile));
            dialog.Close();
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    }

    [AvaloniaFact]
    public void About_names_the_version_and_the_platform()
    {
        var about = new AboutWindow();

        Assert.StartsWith("Version 0.", about.GetControl<TextBlock>("Version").Text, StringComparison.Ordinal);
        Assert.Contains("Avalonia 12.", about.GetControl<TextBlock>("Platform").Text, StringComparison.Ordinal);
    }
}
