using Avalonia.Controls;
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
    }

    /// <summary>The text the editor shows and edits.</summary>
    public TextBuffer Buffer { get; }

    /// <summary>The text box.</summary>
    public TextBox TextBox { get; }

    // An undo, a redo or another view changed the text: show it, the caret after the change.
    private void Show(TextChange change)
    {
        if (TextBox.Text == Buffer.Text)
        {
            return;
        }

        _applying = true;
        try
        {
            TextBox.Text = Buffer.Text;
            TextBox.CaretIndex = change.Start + change.Text.Length;
        }
        finally
        {
            _applying = false;
        }
    }
}
