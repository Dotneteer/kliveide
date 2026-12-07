using Avalonia.Controls;
using Avalonia.Layout;
using Klive.Layout;
using Klive.Shell.Commands;
using Klive.Shell.Icons;

namespace Klive.Shell.Fakes;

/// <summary>
/// Fake documents for the UI shell plan (step 14): a Welcome document, a memory and a
/// disassembly viewer, and fake project files, each a line of text saying what it will show.
/// Each document is made once, so opening it again brings its tab to the front (C10). The real
/// documents replace them in later plans.
/// </summary>
public sealed class FakeDocuments(DocumentArea area)
{
    private readonly Dictionary<string, Document> _documents = [];

    /// <summary>The fake project's files, which the fake project tree lists.</summary>
    public static IReadOnlyList<string> Files { get; } = ["main.kz80.asm", "screen.kz80.asm", "build.ksx"];

    /// <summary>The area the documents open in.</summary>
    public DocumentArea Area { get; } = area;

    /// <summary>Opens the Welcome document.</summary>
    public Document OpenWelcome() => Area.Open(Welcome());

    /// <summary>Opens the fake memory viewer.</summary>
    public Document OpenMemory() => Area.Open(Memory());

    /// <summary>Opens the fake disassembly viewer.</summary>
    public Document OpenDisassembly() => Area.Open(Disassembly());

    /// <summary>
    /// Opens a fake project file: temporary for a single click (C5). Its commands make a change,
    /// which shows the unsaved marker and makes the tab permanent, and save it.
    /// </summary>
    public Document OpenFile(string name, bool temporary) => Area.Open(File(name), temporary);

    /// <summary>
    /// The fake document of <paramref name="id"/>, for a layout coming back (S1), without opening
    /// it; <see langword="null"/> for an id that is not a fake document's.
    /// </summary>
    public Document? Restore(string id) => id switch
    {
        "welcome" => Welcome(),
        "memory" => Memory(),
        "disassembly" => Disassembly(),
        _ when id.StartsWith(FilePrefix, StringComparison.Ordinal) && Files.Contains(id[FilePrefix.Length..]) =>
            File(id[FilePrefix.Length..]),
        _ => null,
    };

    private const string FilePrefix = "file:";

    private Document Welcome() => Get("welcome", () => new Document(
        "welcome", "Welcome", IconIds.Welcome, Placeholder("Welcome: the start page comes here, with recent projects and the first steps.")));

    private Document Memory() => Get("memory", () => new Document(
        "memory", "Memory", IconIds.Memory,
        Placeholder("Memory: the memory viewer will show the machine's memory here, as addresses, bytes and characters."),
        [Command("Refresh", IconIds.Refresh), Command("Go to Address", IconIds.GoTo)]));

    private Document Disassembly() => Get("disassembly", () => new Document(
        "disassembly", "Disassembly", IconIds.Disassembly,
        Placeholder("Disassembly: the disassembly viewer will show the Z80 instructions around the program counter here."),
        [Command("Refresh", IconIds.Refresh)]));

    private Document File(string name) =>
        Get(FilePrefix + name, () =>
        {
            Document? file = null;
            file = new Document(
                FilePrefix + name, name, IconIds.CodeFile,
                Placeholder($"{name}: the code editor will show this file here."),
                [
                    Command("Make a Change", IconIds.Edit, () => file!.IsUnsaved = true),
                    Command("Save", IconIds.Save, () => file!.IsUnsaved = false),
                ]);
            return file;
        });

    /// <summary>
    /// The fake project tree: a row for each file. A click opens the file in a temporary tab, a
    /// double click in a permanent one (C5).
    /// </summary>
    public Control ProjectTree()
    {
        var tree = new StackPanel { Classes = { "fakeTree" } };
        foreach (var name in Files)
        {
            var row = new Button { Content = name, Classes = { "treeItem" }, HorizontalAlignment = HorizontalAlignment.Stretch };
            row.Click += (_, _) => OpenFile(name, temporary: true);
            row.DoubleTapped += (_, _) => OpenFile(name, temporary: false);
            tree.Children.Add(row);
        }

        return tree;
    }

    private Document Get(string id, Func<Document> create)
    {
        if (!_documents.TryGetValue(id, out var document))
        {
            document = create();
            _documents[id] = document;
        }

        return document;
    }

    private static TextBlock Placeholder(string text) => new()
    {
        Classes = { "placeholder" },
        Text = text,
        TextWrapping = Avalonia.Media.TextWrapping.Wrap,
        VerticalAlignment = VerticalAlignment.Top,
    };

    private static PaneCommand Command(string name, string icon, Action? run = null) =>
        new(name, icon, new Command($"fake.{name}", name, run ?? (() => { })));
}
