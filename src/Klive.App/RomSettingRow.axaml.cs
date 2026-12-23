using Avalonia.Controls;
using Avalonia.Platform.Storage;
using Klive.Shell.Machines;

namespace Klive.App;

/// <summary>
/// A row of the Settings dialog for a ROM of the user's own (ZX Spectrum clones plan, R1): its file, the
/// buttons that name and forget it, and a line about it.
/// </summary>
public partial class RomSettingRow : UserControl
{
    private string _name = "";
    private int _size;
    private string _hint = "";

    /// <summary>An empty row; <see cref="Show"/> says which ROM it is for.</summary>
    public RomSettingRow()
    {
        InitializeComponent();
        Forget.Click += (_, _) => Set(null);
        Browse.Click += async (_, _) => await BrowseAsync();
    }

    /// <summary>The full path of the ROM's file, or <see langword="null"/> for none.</summary>
    internal string? File { get; private set; }

    /// <summary>What the row's line says.</summary>
    internal string? NoteText => Note.Text;

    /// <summary>Makes it the row of the ROM <paramref name="name"/>, of <paramref name="size"/> bytes, now at <paramref name="file"/>.</summary>
    internal void Show(string name, int size, string? file, string hint)
    {
        (_name, _size, _hint) = (name, size, hint);
        Label.Text = name;
        Set(file);
    }

    /// <summary>
    /// Takes a file the user picked. One that cannot be used leaves the ROM as it was, and the row says why.
    /// </summary>
    internal bool Pick(string path)
    {
        if (RomFile.Read(path, _size).Error is { } error)
        {
            Note.Text = $"Not a {_name}: {error}";
            return false;
        }
        Set(path);
        return true;
    }

    private void Set(string? path)
    {
        File = path;
        FilePath.Text = path ?? "None";
        ToolTip.SetTip(FilePath, path);
        Forget.IsEnabled = path is not null;
        // The named file may be gone since; it stays named until the user says otherwise.
        Note.Text = RomFile.Read(path, _size).Error is { } error ? $"Cannot use it: {error}" : _hint;
    }

    private async Task BrowseAsync()
    {
        if (TopLevel.GetTopLevel(this)?.StorageProvider is not { } storage)
        {
            return;
        }
        var folder = Path.GetDirectoryName(File) is { Length: > 0 } path
            ? await storage.TryGetFolderFromPathAsync(path)
            : null;
        var files = await storage.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = $"Select the {_name} ({_size / 1024}K)",
            SuggestedStartLocation = folder,
            FileTypeFilter = [new FilePickerFileType("ROM files") { Patterns = ["*.rom", "*.bin"] }, FilePickerFileTypes.All],
        });
        if (files.Count > 0 && files[0].TryGetLocalPath() is { } file)
        {
            Pick(file);
        }
    }
}
