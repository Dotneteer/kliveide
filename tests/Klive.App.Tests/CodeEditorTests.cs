using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Documents;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The fake code editor and its files (UI shell plan, step 15).</summary>
public sealed class CodeEditorTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-editor-");

    private static App App => (App)Application.Current!;

    public void Dispose() => _folder.Delete(recursive: true);

    private string File(string name, string text)
    {
        var path = Path.Combine(_folder.FullName, name);
        System.IO.File.WriteAllText(path, text);
        return path;
    }

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        window.UpdateLayout();
        return window;
    }

    private static FakeCodeEditor Editor(MainWindow window) => (FakeCodeEditor)window.Documents.ActiveDocument!.Content!;

    private static RegionView Region(MainWindow window) =>
        window.GetControl<DocumentAreaView>("DocumentAreaView").ViewOf(window.Documents.ActiveRegion);

    private static void Type(MainWindow window, string text)
    {
        foreach (var c in text)
        {
            window.KeyTextInput(c.ToString());
        }

        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static void Run(MainWindow window, string id)
    {
        Assert.True(App.Commands.Run(id));
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    // C10
    [AvaloniaFact]
    public async Task Opening_a_file_that_is_open_brings_its_tab_to_the_front()
    {
        var window = Open();
        var path = File("main.kz80.asm", "nop\n");

        var first = await window.CodeFiles.OpenAsync(path);
        window.FakeDocuments.OpenWelcome();
        var again = await window.CodeFiles.OpenAsync(path);

        Assert.Same(first, again);
        Assert.Same(first, window.Documents.ActiveDocument);
        Assert.Single(window.Documents.ActiveRegion.Documents, d => d.Name == "main.kz80.asm");
        Assert.Equal("nop\n", Editor(window).TextBox.Text);
    }

    // CE4, CE7
    [AvaloniaFact]
    public async Task Typing_edits_the_files_text_and_Undo_and_Redo_act_on_it()
    {
        var window = Open();
        await window.CodeFiles.OpenAsync(File("main.kz80.asm", "nop"));
        var editor = Editor(window);
        editor.TextBox.Focus();
        editor.TextBox.CaretIndex = 3;
        Assert.False(App.Commands[CommandIds.Undo].CanRun);

        Type(window, " ; x");

        Assert.Equal("nop ; x", editor.Buffer.Text);
        Assert.True(App.Commands[CommandIds.Undo].CanRun);
        Assert.True(Region(window).UnsavedMarkerOf(window.Documents.ActiveDocument!).IsVisible);

        Run(window, CommandIds.Undo);
        Assert.Equal("nop", editor.Buffer.Text);
        Assert.Equal("nop", editor.TextBox.Text);
        Assert.False(Region(window).UnsavedMarkerOf(window.Documents.ActiveDocument!).IsVisible);
        Assert.True(App.Commands[CommandIds.Redo].CanRun);

        Run(window, CommandIds.Redo);
        Assert.Equal("nop ; x", editor.TextBox.Text);
        Assert.Equal(7, editor.TextBox.CaretIndex);
    }

    // C4, C6
    [AvaloniaFact]
    public async Task Saving_writes_the_file_and_clears_the_unsaved_marker()
    {
        var window = Open();
        var path = File("main.kz80.asm", "nop");
        var document = await window.CodeFiles.OpenAsync(path);
        Editor(window).TextBox.Focus();
        Editor(window).TextBox.CaretIndex = 0;
        Type(window, "x");
        Assert.True(document.IsUnsaved);

        Run(window, CommandIds.Save);
        // The command writes in the background; the marker goes once the file is written.
        for (var wait = 0; document.IsUnsaved && wait < 500; wait++)
        {
            await Task.Delay(10);
            Dispatcher.UIThread.RunJobs();
        }

        window.UpdateLayout();
        Assert.Equal("xnop", await System.IO.File.ReadAllTextAsync(path));
        Assert.False(document.IsUnsaved);
        Assert.False(Region(window).UnsavedMarkerOf(document).IsVisible);

        // The Welcome document is not a file: Save has nothing to act on.
        window.FakeDocuments.OpenWelcome();
        Assert.False(App.Commands[CommandIds.Save].CanRun);
    }

    // C4
    [AvaloniaTheory]
    [InlineData(SaveChoice.Cancel, true, "nop")]
    [InlineData(SaveChoice.DontSave, false, "nop")]
    [InlineData(SaveChoice.Save, false, "xnop")]
    public async Task Closing_a_changed_file_asks_first(SaveChoice choice, bool staysOpen, string saved)
    {
        var window = Open();
        var asked = new List<string>();
        window.AskToSaveOverride = name =>
        {
            asked.Add(name);
            return Task.FromResult(choice);
        };
        var path = File("main.kz80.asm", "nop");
        var document = await window.CodeFiles.OpenAsync(path);

        // An unchanged file closes without a question.
        Assert.True(await window.Documents.ActiveRegion.RequestCloseAsync(document));
        Assert.Empty(asked);

        document = await window.CodeFiles.OpenAsync(path);
        Editor(window).TextBox.Focus();
        Editor(window).TextBox.CaretIndex = 0;
        Type(window, "x");

        var closed = await window.Documents.ActiveRegion.RequestCloseAsync(document);

        Assert.Equal(["main.kz80.asm"], asked);
        Assert.Equal(!staysOpen, closed);
        Assert.Equal(staysOpen, window.Documents.ActiveRegion.Documents.Contains(document));
        Assert.Equal(saved, await System.IO.File.ReadAllTextAsync(path));
    }

    private static FakeCodeEditor EditorOf(Document document) => (FakeCodeEditor)document.Content!;

    private static void TypeIn(MainWindow window, Document document, int caret, string text)
    {
        EditorOf(document).TextBox.Focus();
        EditorOf(document).TextBox.CaretIndex = caret;
        Type(window, text);
    }

    // C9
    [AvaloniaFact]
    public async Task A_lone_file_splits_into_a_second_view_and_an_edit_in_either_shows_in_both()
    {
        var window = Open();
        var left = await window.CodeFiles.OpenAsync(File("main.kz80.asm", "ld a,1\nret"));
        window.Documents.ActiveRegion.Close(window.Documents.ActiveRegion.Documents.First(d => d.Name == "Welcome"));
        Assert.True(window.Documents.CanSplit(left, SplitSide.Right));

        var region = window.Documents.Split(left, SplitSide.Right);
        window.UpdateLayout();
        var right = Assert.Single(region.Documents);

        Assert.Equal([left, right], window.CodeFiles.ViewsOf(left));
        Assert.NotSame(EditorOf(left).TextBox, EditorOf(right).TextBox);
        Assert.Same(EditorOf(left).Buffer, EditorOf(right).Buffer);

        TypeIn(window, right, 0, "; ");
        Assert.Equal("; ld a,1\nret", EditorOf(left).TextBox.Text);
        Assert.True(left.IsUnsaved);
        Assert.True(right.IsUnsaved);

        TypeIn(window, left, 12, "i");
        Assert.Equal("; ld a,1\nreti", EditorOf(right).TextBox.Text);
    }

    // C9, CE7
    [AvaloniaFact]
    public async Task Undo_in_either_view_undoes_the_files_last_edit_and_each_view_keeps_its_caret()
    {
        var window = Open();
        var left = await window.CodeFiles.OpenAsync(File("main.kz80.asm", "ld a,1\nret"));
        var right = Assert.Single(window.Documents.Split(left, SplitSide.Right).Documents);
        window.UpdateLayout();

        TypeIn(window, right, 10, "i");
        TypeIn(window, left, 0, "; ");
        Assert.Equal(13, EditorOf(right).TextBox.CaretIndex);
        Assert.Equal(2, EditorOf(left).TextBox.CaretIndex);

        // Undo from the right view undoes the left view's edit, the file's last one.
        EditorOf(right).TextBox.Focus();
        window.Documents.Activate(window.Documents.RegionOf(right)!);
        Run(window, CommandIds.Undo);
        Assert.Equal("ld a,1\nreti", EditorOf(left).TextBox.Text);
        Assert.Equal("ld a,1\nreti", EditorOf(right).TextBox.Text);
        Assert.Equal(0, EditorOf(left).TextBox.CaretIndex);
        Assert.Equal(0, EditorOf(right).TextBox.CaretIndex);

        Run(window, CommandIds.Undo);
        Assert.Equal("ld a,1\nret", EditorOf(left).TextBox.Text);
    }

    // C9
    [AvaloniaFact]
    public async Task Closing_one_view_keeps_the_file_open_and_only_the_last_view_asks()
    {
        var window = Open();
        var asked = 0;
        window.AskToSaveOverride = _ =>
        {
            asked++;
            return Task.FromResult(SaveChoice.Cancel);
        };
        var path = File("main.kz80.asm", "nop");
        var left = await window.CodeFiles.OpenAsync(path);
        var right = Assert.Single(window.Documents.Split(left, SplitSide.Right).Documents);
        window.UpdateLayout();
        TypeIn(window, right, 0, "x");
        Assert.True(right.IsUnsaved);

        Assert.True(await window.Documents.RegionOf(left)!.RequestCloseAsync(left));
        Assert.Equal(0, asked);
        Assert.Equal([right], window.CodeFiles.ViewsOf(right));
        Assert.Equal("xnop", EditorOf(right).TextBox.Text);

        // Opening the file again brings its view to the front.
        Assert.Same(right, await window.CodeFiles.OpenAsync(path));

        Assert.False(await window.Documents.RegionOf(right)!.RequestCloseAsync(right));
        Assert.Equal(1, asked);
    }

    // C8, C4
    [AvaloniaFact]
    public async Task Close_Others_asks_about_a_changed_file_and_stops_when_it_stays()
    {
        var window = Open();
        var asked = new List<string>();
        window.AskToSaveOverride = name =>
        {
            asked.Add(name);
            return Task.FromResult(SaveChoice.Cancel);
        };
        var file = await window.CodeFiles.OpenAsync(File("main.kz80.asm", "nop"));
        window.UpdateLayout();
        TypeIn(window, file, 0, "x");
        var memory = window.FakeDocuments.OpenMemory();
        var region = window.Documents.ActiveRegion;

        Assert.False(await region.CloseOthersAsync(memory));

        // The emulator stayed (EM1); Welcome closed; the changed file asked, stayed, and stopped the rest.
        Assert.Equal(["main.kz80.asm"], asked);
        Assert.Equal(["Emulator", "main.kz80.asm", "Memory"], region.Documents.Select(d => d.Name));
    }
}
