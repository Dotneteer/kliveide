using Avalonia.Controls;
using Klive.Shell.Machines;
using Klive.Shell.Settings;

namespace Klive.App;

/// <summary>
/// The settings outside the menus: the menu bar, on macOS only, and the user's own
/// ROMs, which Klive cannot ship (ZX Spectrum clones plan, R1). The theme, the accent and the zoom are in the View menu. It closes with
/// the edited settings on OK, or <see langword="null"/> on Cancel.
/// </summary>
public partial class SettingsWindow : Window
{
    private static readonly Choice<MacMenuBar>[] _menuBars =
        [new(MacMenuBar.Native, "At the top of the screen"), new(MacMenuBar.InWindow, "In the window")];

    private readonly UserSettings _original;

    /// <summary>For Avalonia's designer only.</summary>
    public SettingsWindow()
        : this(new UserSettings())
    {
    }

    /// <summary>A dialog showing <paramref name="settings"/>.</summary>
    public SettingsWindow(UserSettings settings)
    {
        InitializeComponent();
        _original = settings;
        Select(MenuBarChoice, _menuBars, settings.MacMenuBar);
        MenuBarRow.IsVisible = OperatingSystem.IsMacOS();
        TrdosRom.Show(
            "TR-DOS ROM", RomFile.TrdosSize, settings.TrdosRomFile,
            "Connects the Pentagon's disk drives, and the Scorpion's without its own ROM: a 16K file of your own. A new one stops the machine that uses it.");
        ScorpionRom.Show(
            "Scorpion ROM", RomFile.ScorpionSize, settings.ScorpionRomFile,
            "The Scorpion's own ROMs, TR-DOS among them: a 64K file of your own. Without it the Scorpion starts with the 128K's. A new one stops the Scorpion.");
        Tc2048Rom.Show(
            "TC2048 ROM", RomFile.Tc2048Size, settings.Tc2048RomFile,
            "The Timex Computer 2048's own ROM: a 16K file. Without it the machine starts with the 48K's. A new one stops it.");
        Tc2068Rom.Show(
            "TC2068 ROM", RomFile.Timex2068Size, settings.Tc2068RomFile,
            "The Timex Computer 2068's: a 24K file, the 16K ROM and then the 8K EXROM. Without it cartridges do not start.");
        Ts2068Rom.Show(
            "TS2068 ROM", RomFile.Timex2068Size, settings.Ts2068RomFile,
            "The Timex Sinclair 2068's: a 24K file, as the TC2068's.");
        Ok.Click += (_, _) => Close(Edited);
        Cancel.Click += (_, _) => Close(null);
    }

    /// <summary>The settings as the dialog shows them now.</summary>
    public UserSettings Edited => _original with
    {
        MacMenuBar = Selected<MacMenuBar>(MenuBarChoice),
        TrdosRomFile = TrdosRom.File,
        ScorpionRomFile = ScorpionRom.File,
        Tc2048RomFile = Tc2048Rom.File,
        Tc2068RomFile = Tc2068Rom.File,
        Ts2068RomFile = Ts2068Rom.File,
    };

    private static void Select<T>(ComboBox box, Choice<T>[] choices, T value)
    {
        box.ItemsSource = choices;
        box.SelectedItem = choices.FirstOrDefault(c => EqualityComparer<T>.Default.Equals(c.Value, value)) ?? choices[0];
    }

    private static T Selected<T>(ComboBox box) => ((Choice<T>)box.SelectedItem!).Value;

    /// <summary>One choice of a combo box: its value and its text.</summary>
    private sealed record Choice<T>(T Value, string Label)
    {
        public override string ToString() => Label;
    }
}
