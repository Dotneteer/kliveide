using Klive.Layout;
using Klive.Shell.Commands;
using Klive.Shell.Icons;

namespace Klive.Shell.Documents;

/// <summary>What to do with unsaved changes of a file that closes.</summary>
public enum SaveChoice
{
    /// <summary>Save the file, then close it.</summary>
    Save,

    /// <summary>Close it and lose the changes.</summary>
    DontSave,

    /// <summary>Keep it open.</summary>
    Cancel,
}

/// <summary>A file open in the fake code editor: its path and its text (CE4).</summary>
public sealed record CodeFile(string Path, TextBuffer Buffer)
{
    /// <summary>One save at a time: a second Save waits for the first to finish writing.</summary>
    internal SemaphoreSlim Saving { get; } = new(1, 1);
}

/// <summary>
/// Opens files in the fake code editor (UI shell plan, step 15), and saves, undoes and redoes
/// them. A file's text and undo history are in its <see cref="TextBuffer"/> (CE4, CE7); its
/// document shows the unsaved marker while the text differs from the file, and asks
/// <paramref name="askToSave"/> before it closes with unsaved changes.
/// </summary>
/// <param name="area">The area the files open in.</param>
/// <param name="askToSave">Asks what to do with the unsaved changes of the file named.</param>
public sealed class CodeFiles(DocumentArea area, Func<string, Task<SaveChoice>> askToSave)
{
    private readonly Dictionary<Document, CodeFile> _files = [];

    /// <summary>Raised when a file's text, unsaved state or undo history changed.</summary>
    public event EventHandler? Changed;

    /// <summary>
    /// Opens the file at <paramref name="path"/>: a file already open comes to the front (C10);
    /// any other is read and opens in the active region (C6).
    /// </summary>
    public async Task<Document> OpenAsync(string path, bool temporary = false)
    {
        var fullPath = Path.GetFullPath(path);
        var id = IdPrefix + fullPath;
        if (area.AllRegions.SelectMany(r => r.Documents).FirstOrDefault(d => d.Id == id) is { } open)
        {
            return area.Open(open, temporary);
        }

        var text = await File.ReadAllTextAsync(fullPath).ConfigureAwait(true);
        var file = new CodeFile(fullPath, new TextBuffer(text));
        file.Buffer.StateChanged += (_, _) => Changed?.Invoke(this, EventArgs.Empty);

        // Closed documents are forgotten: opening the file again reads it again.
        foreach (var closed in _files.Keys.Where(d => !IsOpen(d)).ToList())
        {
            _files.Remove(closed);
        }

        return area.Open(CreateView(file), temporary);
    }

    /// <summary>The prefix of a code file's document id; the file's full path follows it.</summary>
    public const string IdPrefix = "code:";

    /// <summary>
    /// Makes the document of <paramref name="id"/> for a layout coming back (S1), without opening
    /// it: the file is read now. <see langword="null"/> when the id is not a code file's, or the
    /// file cannot be read, such as one that is gone.
    /// </summary>
    public Document? Restore(string id)
    {
        ArgumentNullException.ThrowIfNull(id);
        if (!id.StartsWith(IdPrefix, StringComparison.Ordinal) || id[IdPrefix.Length..] is not { Length: > 0 } path
            || !Path.IsPathFullyQualified(path))
        {
            return null;
        }

        string text;
        try
        {
            text = File.ReadAllText(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            return null;
        }

        var file = new CodeFile(Path.GetFullPath(path), new TextBuffer(text));
        file.Buffer.StateChanged += (_, _) => Changed?.Invoke(this, EventArgs.Empty);
        return CreateView(file);
    }

    /// <summary>The open views of <paramref name="document"/>'s file, itself included (C9).</summary>
    public IReadOnlyList<Document> ViewsOf(Document document) =>
        FileOf(document) is { } file ? [.. _files.Where(e => e.Value == file && IsOpen(e.Key)).Select(e => e.Key)] : [];

    /// <summary>
    /// A document showing <paramref name="file"/> in an editor of its own: its own caret and
    /// scroll position over the file's text and undo history (C9, CE7). A split makes another.
    /// </summary>
    private Document CreateView(CodeFile file)
    {
        Document? document = null;
        var editor = new FakeCodeEditor(file.Buffer);
        document = new Document(
            IdPrefix + file.Path, Path.GetFileName(file.Path), IconIds.CodeFile, editor,
            [new PaneCommand("Save", IconIds.Save, new Command($"fake.save.{file.Path}", "Save", () => _ = SaveAsync(document!)))])
        {
            IsUnsaved = file.Buffer.IsUnsaved,
            StatusItems = [editor.Position],
        };
        document.ConfirmClose = () => ConfirmCloseAsync(document);
        document.CreateView = () => CreateView(file);
        document.SaveState = editor.SaveState;
        document.RestoreState = editor.RestoreState;
        file.Buffer.StateChanged += (_, _) => document.IsUnsaved = file.Buffer.IsUnsaved;
        _files[document] = file;
        return document;
    }

    /// <summary>The file <paramref name="document"/> shows, if it shows one.</summary>
    public CodeFile? FileOf(Document? document) =>
        document is not null && _files.TryGetValue(document, out var file) ? file : null;

    /// <summary>Writes <paramref name="document"/>'s text to its file and clears its unsaved marker.</summary>
    /// <returns>Whether it was a file and was written.</returns>
    public async Task<bool> SaveAsync(Document document)
    {
        if (FileOf(document) is not { } file)
        {
            return false;
        }

        await file.Saving.WaitAsync().ConfigureAwait(true);
        try
        {
            // An edit made while the file was being written leaves the text unsaved.
            var text = file.Buffer.Text;
            await File.WriteAllTextAsync(file.Path, text).ConfigureAwait(true);
            if (file.Buffer.Text == text)
            {
                file.Buffer.MarkSaved();
            }

            return true;
        }
        finally
        {
            file.Saving.Release();
        }
    }

    /// <summary>Undoes the last edit of <paramref name="document"/>'s file (CE7).</summary>
    public bool Undo(Document? document) => FileOf(document)?.Buffer.Undo() ?? false;

    /// <summary>Redoes the last undone edit of <paramref name="document"/>'s file (CE7).</summary>
    public bool Redo(Document? document) => FileOf(document)?.Buffer.Redo() ?? false;

    private async Task<bool> ConfirmCloseAsync(Document document)
    {
        // Only the file's last view asks (C9): closing another view loses nothing.
        if (FileOf(document) is not { Buffer.IsUnsaved: true } || ViewsOf(document).Count > 1)
        {
            return true;
        }

        return await askToSave(document.Name).ConfigureAwait(true) switch
        {
            SaveChoice.Save => await SaveAsync(document).ConfigureAwait(true),
            SaveChoice.DontSave => true,
            _ => false,
        };
    }

    private bool IsOpen(Document document) => area.AllRegions.Any(r => r.Documents.Contains(document));
}
