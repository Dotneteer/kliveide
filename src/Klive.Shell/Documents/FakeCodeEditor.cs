using Avalonia.Controls;
using Klive.Layout;
using Klive.Theming;

namespace Klive.Shell.Documents;

/// <summary>
/// The fake code editor (UI shell plan, step 15): a plain text box over a <see cref="TextBuffer"/>,
/// which owns the text and the undo history (CE4, CE7). A line above the box says the real
/// editor comes later. The text box's own undo is off: Undo and Redo act on the buffer.
/// </summary>
public sealed class FakeCodeEditor : DockPanel
{
    private bool _applying;

    /// <summary>Creates an editor showing <paramref name="buffer"/>.</summary>
    public FakeCodeEditor(TextBuffer buffer)
    {
        Buffer = buffer ?? throw new ArgumentNullException(nameof(buffer));
        var note = new TextBlock
        {
            Classes = { "placeholder", "editorNote" },
            Text = "A plain text box stands in for the code editor: the real one (Monaco) comes later.",
        };
        SetDock(note, Avalonia.Controls.Dock.Top);
        TextBox = new TextBox
        {
            Classes = { "codeEditor" },
            Text = buffer.Text,
            AcceptsReturn = true,
            AcceptsTab = true,
            IsUndoEnabled = false,
            FontFamily = KliveFonts.DefaultMonospace.Family,
        };
        Children.Add(note);
        Children.Add(TextBox);

        TextBox.TextChanged += (_, _) =>
        {
            if (!_applying)
            {
                Buffer.SetText(TextBox.Text ?? "", TextBox.CaretIndex);
            }
        };
        buffer.TextChanged += (_, change) => Show(change);
        TextBox.PropertyChanged += (_, e) =>
        {
            if (e.Property == TextBox.CaretIndexProperty || e.Property == TextBox.TextProperty)
            {
                ShowPosition();
            }
        };
        ShowPosition();
    }

    /// <summary>The id of the status bar item with the caret's line and column (B2).</summary>
    public const string PositionItemId = "editor.position";

    /// <summary>The text the editor shows and edits.</summary>
    public TextBuffer Buffer { get; }

    /// <summary>The text box.</summary>
    public TextBox TextBox { get; }

    /// <summary>The status bar item with the caret's line and column, such as "Ln 3, Col 7" (B2).</summary>
    public StatusBarItem Position { get; } = new(PositionItemId, "Line and Column");

    /// <summary>The line and column of <paramref name="caret"/> in <paramref name="text"/>, both from 1.</summary>
    public static (int Line, int Column) LineAndColumn(string text, int caret)
    {
        ArgumentNullException.ThrowIfNull(text);
        caret = Math.Clamp(caret, 0, text.Length);
        var line = 1;
        var lineStart = 0;
        for (var i = 0; i < caret; i++)
        {
            if (text[i] == '\n')
            {
                line++;
                lineStart = i + 1;
            }
        }

        return (line, caret - lineStart + 1);
    }

    /// <summary>
    /// Where a caret goes when <paramref name="change"/> happens elsewhere (C9): it stays before
    /// the change, moves with the text after it, and goes to the change's end from inside it.
    /// </summary>
    public static int CaretAfter(int caret, TextChange change)
    {
        ArgumentNullException.ThrowIfNull(change);
        return caret <= change.Start ? caret
            : caret >= change.Start + change.Length ? caret + change.Text.Length - change.Length
            : change.Start + change.Text.Length;
    }

    /// <summary>What the layout keeps of the editor when the IDE closes (S1): where the caret is.</summary>
    public string SaveState() => TextBox.CaretIndex.ToString(System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>Puts the caret back where <see cref="SaveState"/> found it, within the text; anything else is ignored.</summary>
    public void RestoreState(string state)
    {
        if (int.TryParse(state, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var caret))
        {
            TextBox.CaretIndex = Math.Min(caret, TextBox.Text?.Length ?? 0);
        }
    }

    private void ShowPosition()
    {
        var (line, column) = LineAndColumn(TextBox.Text ?? "", TextBox.CaretIndex);
        Position.Text = $"Ln {line}, Col {column}";
    }

    // An undo, a redo or another view changed the text. The view with the focus, where the undo
    // or redo was asked for, puts its caret after the change; any other keeps its own (C9).
    private void Show(TextChange change)
    {
        if (TextBox.Text == Buffer.Text)
        {
            return;
        }

        _applying = true;
        try
        {
            var caret = TextBox.IsFocused ? change.Start + change.Text.Length : CaretAfter(TextBox.CaretIndex, change);
            TextBox.Text = Buffer.Text;
            TextBox.CaretIndex = caret;
        }
        finally
        {
            _applying = false;
        }
    }
}
