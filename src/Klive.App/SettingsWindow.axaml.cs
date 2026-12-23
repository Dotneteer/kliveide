using Avalonia.Controls;
using Avalonia.Platform.Storage;
using Klive.Shell.Machines;
using Klive.Shell.Settings;

namespace Klive.App;

/// <summary>
/// The settings outside the menus: the menu bar, on macOS only, and the user's TR-DOS and Scorpion
/// ROMs (ZX Spectrum clones plan, R1). The theme, the accent and the zoom are in the View menu. It closes with
/// the edited settings on OK, or <see langword="null"/> on Cancel.
/// </summary>
public partial class SettingsWindow : Window
{
    private static readonly Choice<MacMenuBar>[] _menuBars =
        [new(MacMenuBar.Native, "At the top of the screen"), new(MacMenuBar.InWindow, "In the window")];

    private readonly UserSettings _original;
    private readonly RomSetting _trdosRom;
    private readonly RomSetting _scorpionRom;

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
        _trdosRom = new RomSetting(
            "TR-DOS ROM", RomFile.TrdosSize,
            "Connects the Pentagon's disk drives, and the Scorpion's without its own ROM: a 16K file of your own. A new one stops the machine that uses it.",
            TrdosRomPath, TrdosRomForget, TrdosRomNote);
        _trdosRom.Set(settings.TrdosRomFile);
        TrdosRomBrowse.Click += async (_, _) => await BrowseRomAsync(_trdosRom);
        _scorpionRom = new RomSetting(
            "Scorpion ROM", RomFile.ScorpionSize,
            "The Scorpion's own ROMs, TR-DOS among them: a 64K file of your own. Without it the Scorpion starts with the 128K's. A new one stops the Scorpion.",
            ScorpionRomPath, ScorpionRomForget, ScorpionRomNote);
        _scorpionRom.Set(settings.ScorpionRomFile);
        ScorpionRomBrowse.Click += async (_, _) => await BrowseRomAsync(_scorpionRom);
        Ok.Click += (_, _) => Close(Edited);
        Cancel.Click += (_, _) => Close(null);
    }

    /// <summary>The settings as the dialog shows them now.</summary>
    public UserSettings Edited => _original with
    {
        MacMenuBar = Selected<MacMenuBar>(MenuBarChoice),
        TrdosRomFile = _trdosRom.File,
        ScorpionRomFile = _scorpionRom.File,
    };

    /// <summary>
    /// Takes a file the user picked as the TR-DOS ROM. One that cannot be used leaves the ROM as it was,
    /// and the dialog says why.
    /// </summary>
    internal bool PickTrdosRom(string path) => _trdosRom.Pick(path);

    /// <summary>Takes a file the user picked as the Scorpion ROM, as <see cref="PickTrdosRom"/> does.</summary>
    internal bool PickScorpionRom(string path) => _scorpionRom.Pick(path);

    private async Task BrowseRomAsync(RomSetting rom)
    {
        var folder = Path.GetDirectoryName(rom.File) is { Length: > 0 } path
            ? await StorageProvider.TryGetFolderFromPathAsync(path)
            : null;
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = $"Select the {rom.Name} ({rom.Size / 1024}K)",
            SuggestedStartLocation = folder,
            FileTypeFilter = [new FilePickerFileType("ROM files") { Patterns = ["*.rom", "*.bin"] }, FilePickerFileTypes.All],
        });
        if (files.Count > 0 && files[0].TryGetLocalPath() is { } file)
        {
            rom.Pick(file);
        }
    }

    private static void Select<T>(ComboBox box, Choice<T>[] choices, T value)
    {
        box.ItemsSource = choices;
        box.SelectedItem = choices.FirstOrDefault(c => EqualityComparer<T>.Default.Equals(c.Value, value)) ?? choices[0];
    }

    private static T Selected<T>(ComboBox box) => ((Choice<T>)box.SelectedItem!).Value;

    /* A ROM of the user's own: its file, and the row that shows it */
    private sealed class RomSetting
    {
        private readonly string _hint;
        private readonly TextBlock _path;
        private readonly Button _forget;
        private readonly TextBlock _note;

        public RomSetting(string name, int size, string hint, TextBlock path, Button forget, TextBlock note)
        {
            (Name, Size, _hint, _path, _forget, _note) = (name, size, hint, path, forget, note);
            _forget.Click += (_, _) => Set(null);
        }

        public string Name { get; }

        public int Size { get; }

        public string? File { get; private set; }

        public bool Pick(string path)
        {
            if (RomFile.Read(path, Size).Error is { } error)
            {
                _note.Text = $"Not a {Name}: {error}";
                return false;
            }
            Set(path);
            return true;
        }

        public void Set(string? path)
        {
            File = path;
            _path.Text = path ?? "None";
            ToolTip.SetTip(_path, path);
            _forget.IsEnabled = path is not null;
            // The named file may be gone since; it stays named until the user says otherwise.
            _note.Text = RomFile.Read(path, Size).Error is { } error ? $"Cannot use it: {error}" : _hint;
        }
    }

    /// <summary>One choice of a combo box: its value and its text.</summary>
    private sealed record Choice<T>(T Value, string Label)
    {
        public override string ToString() => Label;
    }
}
