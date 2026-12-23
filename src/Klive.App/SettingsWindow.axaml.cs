using Avalonia.Controls;
using Avalonia.Platform.Storage;
using Klive.Shell.Machines;
using Klive.Shell.Settings;

namespace Klive.App;

/// <summary>
/// The settings outside the menus: the menu bar, on macOS only, and the user's TR-DOS ROM (ZX Spectrum
/// clones plan, R1). The theme, the accent and the zoom are in the View menu. It closes with
/// the edited settings on OK, or <see langword="null"/> on Cancel.
/// </summary>
public partial class SettingsWindow : Window
{
    private static readonly Choice<MacMenuBar>[] _menuBars =
        [new(MacMenuBar.Native, "At the top of the screen"), new(MacMenuBar.InWindow, "In the window")];

    private const string TrdosRomHint = "Connects the Pentagon's disk drives: a 16K file of your own. A new one stops the Pentagon.";

    private readonly UserSettings _original;
    private string? _trdosRomFile;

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
        SetTrdosRom(settings.TrdosRomFile);
        TrdosRomBrowse.Click += async (_, _) => await BrowseTrdosRomAsync();
        TrdosRomForget.Click += (_, _) => SetTrdosRom(null);
        Ok.Click += (_, _) => Close(Edited);
        Cancel.Click += (_, _) => Close(null);
    }

    /// <summary>The settings as the dialog shows them now.</summary>
    public UserSettings Edited => _original with
    {
        MacMenuBar = Selected<MacMenuBar>(MenuBarChoice),
        TrdosRomFile = _trdosRomFile,
    };

    /// <summary>
    /// Takes a file the user picked as the TR-DOS ROM. One that cannot be used leaves the ROM as it was,
    /// and the dialog says why.
    /// </summary>
    internal bool PickTrdosRom(string path)
    {
        if (RomFile.Read(path, RomFile.TrdosSize).Error is { } error)
        {
            TrdosRomNote.Text = $"Not a TR-DOS ROM: {error}";
            return false;
        }
        SetTrdosRom(path);
        return true;
    }

    private void SetTrdosRom(string? path)
    {
        _trdosRomFile = path;
        TrdosRomPath.Text = path ?? "None";
        ToolTip.SetTip(TrdosRomPath, path);
        TrdosRomForget.IsEnabled = path is not null;
        // The named file may be gone since; it stays named until the user says otherwise.
        TrdosRomNote.Text = RomFile.Read(path, RomFile.TrdosSize).Error is { } error ? $"Cannot use it: {error}" : TrdosRomHint;
    }

    private async Task BrowseTrdosRomAsync()
    {
        var folder = Path.GetDirectoryName(_trdosRomFile) is { Length: > 0 } path
            ? await StorageProvider.TryGetFolderFromPathAsync(path)
            : null;
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = "Select the TR-DOS ROM (16K)",
            SuggestedStartLocation = folder,
            FileTypeFilter = [new FilePickerFileType("ROM files") { Patterns = ["*.rom", "*.bin"] }, FilePickerFileTypes.All],
        });
        if (files.Count > 0 && files[0].TryGetLocalPath() is { } file)
        {
            PickTrdosRom(file);
        }
    }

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
