using Klive.Shell.Documents;
using Xunit;

namespace Klive.Shell.Tests;

public class TextBufferTests
{
    private static void Type(TextBuffer buffer, int at, string text)
    {
        for (var i = 0; i < text.Length; i++)
        {
            buffer.Replace(at + i, 0, text[i].ToString());
        }
    }

    // CE4
    [Fact]
    public void Edits_change_the_text_and_report_each_change()
    {
        var buffer = new TextBuffer("ld a,1");
        var changes = new List<TextChange>();
        buffer.TextChanged += (_, change) => changes.Add(change);

        buffer.Replace(5, 1, "2");
        buffer.Replace(0, 0, "  ");
        buffer.Replace(0, 2, "");

        Assert.Equal("ld a,2", buffer.Text);
        Assert.Equal([new TextChange(5, 1, "2"), new TextChange(0, 0, "  "), new TextChange(0, 2, "")], changes);
        Assert.Throws<ArgumentOutOfRangeException>(() => buffer.Replace(5, 2, ""));
    }

    // CE7
    [Fact]
    public void Typing_is_one_undo_step_until_a_new_line_or_a_jump_elsewhere()
    {
        var buffer = new TextBuffer();
        Type(buffer, 0, "ld a,1");
        Type(buffer, 6, "\n");
        Type(buffer, 7, "ret");
        Type(buffer, 0, "; ");

        Assert.Equal("; ld a,1\nret", buffer.Text);
        Assert.True(buffer.Undo());
        Assert.Equal("ld a,1\nret", buffer.Text);
        Assert.True(buffer.Undo());
        Assert.Equal("ld a,1\n", buffer.Text);
        Assert.True(buffer.Undo());
        Assert.Equal("ld a,1", buffer.Text);
        Assert.True(buffer.Undo());
        Assert.Equal("", buffer.Text);
        Assert.False(buffer.Undo());
    }

    // CE7
    [Fact]
    public void Deleting_backwards_or_forwards_is_one_step_and_a_paste_is_its_own()
    {
        var buffer = new TextBuffer("ld a,123");
        buffer.Replace(7, 1, "");
        buffer.Replace(6, 1, "");
        buffer.Replace(5, 1, "");
        Assert.Equal("ld a,", buffer.Text);
        buffer.Replace(0, 1, "");
        buffer.Replace(0, 1, "");
        Assert.Equal(" a,", buffer.Text);
        buffer.Replace(3, 0, "0x");
        buffer.Replace(5, 0, "1");

        buffer.Undo();
        Assert.Equal(" a,0x", buffer.Text);
        buffer.Undo();
        Assert.Equal(" a,", buffer.Text);
        buffer.Undo();
        Assert.Equal("ld a,", buffer.Text);
        buffer.Undo();
        Assert.Equal("ld a,123", buffer.Text);
    }

    // CE7
    [Fact]
    public void Redo_reapplies_undone_steps_until_a_new_edit()
    {
        var buffer = new TextBuffer();
        Type(buffer, 0, "nop");
        Type(buffer, 3, "\n");
        buffer.Undo();
        buffer.Undo();
        Assert.True(buffer.CanRedo);

        Assert.True(buffer.Redo());
        Assert.Equal("nop", buffer.Text);
        Assert.True(buffer.Redo());
        Assert.Equal("nop\n", buffer.Text);
        Assert.False(buffer.Redo());

        buffer.Undo();
        Type(buffer, 3, "x");
        Assert.False(buffer.CanRedo);
        // Typing after an undo starts a new step.
        buffer.Undo();
        Assert.Equal("nop", buffer.Text);
    }

    // C4, CE7
    [Fact]
    public void The_unsaved_state_follows_the_history_back_to_the_saved_text()
    {
        var buffer = new TextBuffer("nop");
        Assert.False(buffer.IsUnsaved);

        Type(buffer, 3, "x");
        Assert.True(buffer.IsUnsaved);
        buffer.MarkSaved();
        Assert.False(buffer.IsUnsaved);

        // Typing after a save is a step of its own, so undo gets back to the saved text.
        Type(buffer, 4, "y");
        Assert.True(buffer.IsUnsaved);
        buffer.Undo();
        Assert.False(buffer.IsUnsaved);
        Assert.Equal("nopx", buffer.Text);
        buffer.Undo();
        Assert.True(buffer.IsUnsaved);
        buffer.Redo();
        Assert.False(buffer.IsUnsaved);

        // Once the saved text cannot be reached again, the text stays unsaved.
        buffer.Undo();
        Type(buffer, 3, "z");
        Assert.True(buffer.IsUnsaved);
        buffer.Undo();
        Assert.True(buffer.IsUnsaved);
    }

    // CE4
    [Theory]
    [InlineData("ab", "aab", 1, 0, 0, "a")]
    [InlineData("a", "aa", 2, 1, 0, "a")]
    [InlineData("abc", "ac", 1, 1, 1, "")]
    [InlineData("abc", "aXc", 2, 1, 1, "X")]
    [InlineData("abc", "abcabc", -1, 3, 0, "abc")]
    public void A_text_box_s_whole_text_becomes_the_edit_that_ends_at_its_caret(
        string before, string after, int caret, int start, int length, string text)
    {
        var buffer = new TextBuffer(before);
        TextChange? change = null;
        buffer.TextChanged += (_, c) => change = c;

        buffer.SetText(after, caret);

        Assert.Equal(after, buffer.Text);
        Assert.Equal(new TextChange(start, length, text), change);
    }
}
