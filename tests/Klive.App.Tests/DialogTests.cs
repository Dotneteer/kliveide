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
            var row = dialog.GetControl<RomSettingRow>("TrdosRom");
            var (path, forget) = (row.GetControl<TextBlock>("FilePath"), row.GetControl<Button>("Forget"));
            Assert.Equal(("None", false), (path.Text, forget.IsEnabled));

            Assert.True(row.Pick(rom));
            Assert.Equal((rom, rom), (path.Text, dialog.Edited.TrdosRomFile));
            Assert.False(row.Pick(wrong));
            Assert.Equal("Not a TR-DOS ROM: wrong.rom has 8,192 bytes, not 16,384.", row.NoteText);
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

            var row = dialog.GetControl<RomSettingRow>("ScorpionRom");
            Assert.False(row.Pick(trdos));
            Assert.Equal(
                "Not a Scorpion ROM: trdos.rom has 16,384 bytes, not 65,536.", row.NoteText);
            Assert.True(row.Pick(scorpion));
            Assert.Equal((trdos, scorpion), (dialog.Edited.TrdosRomFile, dialog.Edited.ScorpionRomFile));

            row.GetControl<Button>("Forget").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            Assert.Equal((trdos, null), (dialog.Edited.TrdosRomFile, dialog.Edited.ScorpionRomFile));
            dialog.Close();
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    }

    /* ZX Spectrum clones plan, R1: a file for each Timex machine, 16K or 24K */
    [AvaloniaFact]
    public void The_settings_dialog_takes_a_ROM_for_each_Timex_machine()
    {
        var folder = Directory.CreateTempSubdirectory("klive-rom-");
        try
        {
            var (small, large) = (Path.Combine(folder.FullName, "16k.rom"), Path.Combine(folder.FullName, "24k.rom"));
            File.WriteAllBytes(small, new byte[0x4000]);
            File.WriteAllBytes(large, new byte[0x6000]);
            var dialog = new SettingsWindow(new UserSettings { Tc2068RomFile = large });
            dialog.Show();
            RomSettingRow Row(string name) => dialog.GetControl<RomSettingRow>(name);

            Assert.True(Row("Tc2048Rom").Pick(small));
            Assert.False(Row("Tc2048Rom").Pick(large));
            Assert.False(Row("Ts2068Rom").Pick(small));
            Assert.Equal("Not a TS2068 ROM: 16k.rom has 16,384 bytes, not 24,576.", Row("Ts2068Rom").NoteText);
            Assert.True(Row("Ts2068Rom").Pick(large));

            Assert.Equal(
                new UserSettings { Tc2048RomFile = small, Tc2068RomFile = large, Ts2068RomFile = large }, dialog.Edited);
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
