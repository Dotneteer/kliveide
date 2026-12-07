namespace Klive.Shell.Documents;

/// <summary>
/// A file's text as the IDE owns it (UI shell plan, CE4, CE7): the text, whether it differs from
/// what was saved, and the undo history. Every view of the file edits through it, so undo undoes
/// the file's last edit whichever view made it.
/// </summary>
public sealed class TextBuffer
{
    private readonly List<Edit> _undo = [];
    private readonly List<Edit> _redo = [];
    private bool _canMerge;

    // The undo history's depth when the file was last saved; null when no depth matches it.
    private int? _savedDepth = 0;

    /// <summary>Creates a buffer holding <paramref name="text"/>, as saved.</summary>
    public TextBuffer(string text = "") => Text = text ?? throw new ArgumentNullException(nameof(text));

    /// <summary>Raised after the text changed, by an edit, an undo or a redo.</summary>
    public event EventHandler<TextChange>? TextChanged;

    /// <summary>Raised when <see cref="IsUnsaved"/>, <see cref="CanUndo"/> or <see cref="CanRedo"/> may have changed.</summary>
    public event EventHandler? StateChanged;

    /// <summary>The text.</summary>
    public string Text { get; private set; }

    /// <summary>Whether the text differs from what was last saved: undoing back to it clears this.</summary>
    public bool IsUnsaved => _savedDepth != _undo.Count;

    /// <summary>Whether there is an edit to undo.</summary>
    public bool CanUndo => _undo.Count > 0;

    /// <summary>Whether there is an undone edit to redo.</summary>
    public bool CanRedo => _redo.Count > 0;

    /// <summary>
    /// Replaces <paramref name="length"/> characters at <paramref name="start"/> with
    /// <paramref name="text"/>. Typing joins the previous undo step while it goes on where the
    /// last character went, and so does deleting backwards or forwards; a new line, a paste, a
    /// jump elsewhere or an undo starts a new step.
    /// </summary>
    public void Replace(int start, int length, string text)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(start);
        ArgumentOutOfRangeException.ThrowIfNegative(length);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(start + length, Text.Length);
        ArgumentNullException.ThrowIfNull(text);
        if (length == 0 && text.Length == 0)
        {
            return;
        }

        var edit = new Edit(start, Text.Substring(start, length), text);
        if (_redo.Count > 0 && _savedDepth > _undo.Count)
        {
            // The saved text was undone and is about to become unreachable.
            _savedDepth = null;
        }

        _redo.Clear();
        if (_canMerge && _undo.Count > 0 && _savedDepth != _undo.Count && _undo[^1].TryMerge(edit) is { } merged)
        {
            _undo[^1] = merged;
        }
        else
        {
            _undo.Add(edit);
        }

        _canMerge = Edit.IsTyping(edit);
        Apply(start, length, text);
    }

    /// <summary>Undoes the last undo step.</summary>
    public bool Undo()
    {
        if (!CanUndo)
        {
            return false;
        }

        var edit = _undo[^1];
        _undo.RemoveAt(_undo.Count - 1);
        _redo.Add(edit);
        _canMerge = false;
        Apply(edit.Start, edit.Inserted.Length, edit.Removed);
        return true;
    }

    /// <summary>Redoes the last undone step.</summary>
    public bool Redo()
    {
        if (!CanRedo)
        {
            return false;
        }

        var edit = _redo[^1];
        _redo.RemoveAt(_redo.Count - 1);
        _undo.Add(edit);
        _canMerge = false;
        Apply(edit.Start, edit.Removed.Length, edit.Inserted);
        return true;
    }

    /// <summary>Records that the text now is what the file holds.</summary>
    public void MarkSaved()
    {
        _savedDepth = _undo.Count;
        _canMerge = false;
        StateChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Turns a view's whole new text into an edit: the part that differs between the common start
    /// and the common end, ending at <paramref name="caret"/> (the caret after the edit) when it is
    /// given. A text box reports only its whole text.
    /// </summary>
    public void SetText(string text, int caret = -1)
    {
        ArgumentNullException.ThrowIfNull(text);
        if (text == Text)
        {
            return;
        }

        // The edit ends at the caret when it is known: typing "a" before "a" is an insert there.
        // Without it, the edit starts after the longest common start.
        var max = Math.Min(text.Length, Text.Length);
        var prefix = 0;
        var suffix = 0;
        if (caret >= 0)
        {
            suffix = CommonEnd(text, Math.Min(max, Math.Max(0, text.Length - caret)));
            prefix = CommonStart(text, max - suffix);
        }
        else
        {
            prefix = CommonStart(text, max);
            suffix = CommonEnd(text, max - prefix);
        }

        Replace(prefix, Text.Length - prefix - suffix, text.Substring(prefix, text.Length - prefix - suffix));
    }

    private int CommonStart(string text, int limit)
    {
        var count = 0;
        while (count < limit && text[count] == Text[count])
        {
            count++;
        }

        return count;
    }

    private int CommonEnd(string text, int limit)
    {
        var count = 0;
        while (count < limit && text[^(count + 1)] == Text[^(count + 1)])
        {
            count++;
        }

        return count;
    }

    private void Apply(int start, int length, string text)
    {
        Text = string.Concat(Text.AsSpan(0, start), text, Text.AsSpan(start + length));
        TextChanged?.Invoke(this, new TextChange(start, length, text));
        StateChanged?.Invoke(this, EventArgs.Empty);
    }

    private sealed record Edit(int Start, string Removed, string Inserted)
    {
        /// <summary>A step typing can go on from: one character typed, or one deleted, not a new line.</summary>
        public static bool IsTyping(Edit edit) =>
            (edit.Removed.Length == 0 && edit.Inserted.Length == 1 && edit.Inserted != "\n" && edit.Inserted != "\r")
            || (edit.Inserted.Length == 0 && edit.Removed.Length == 1);

        /// <summary>This step and <paramref name="next"/> as one, when the next goes on where this one ended.</summary>
        public Edit? TryMerge(Edit next)
        {
            if (!IsTyping(next))
            {
                return null;
            }

            if (Removed.Length == 0 && next.Removed.Length == 0 && next.Start == Start + Inserted.Length)
            {
                return this with { Inserted = Inserted + next.Inserted };
            }

            if (Inserted.Length == 0 && next.Inserted.Length == 0)
            {
                if (next.Start + next.Removed.Length == Start)
                {
                    // Backspace: the deleted text grows to the left.
                    return new Edit(next.Start, next.Removed + Removed, "");
                }

                if (next.Start == Start)
                {
                    // Delete: it grows to the right.
                    return this with { Removed = Removed + next.Removed };
                }
            }

            return null;
        }
    }
}

/// <summary>A change of a <see cref="TextBuffer"/>'s text: <paramref name="Length"/> characters at <paramref name="Start"/> replaced by <paramref name="Text"/>.</summary>
public sealed record TextChange(int Start, int Length, string Text);
