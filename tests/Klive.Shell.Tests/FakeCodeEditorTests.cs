using Klive.Shell.Documents;
using Xunit;

namespace Klive.Shell.Tests;

public class FakeCodeEditorTests
{
    // C9: an edit in another view moves this view's caret only as far as the text moves.
    [Theory]
    [InlineData(2, 5, 0, "abc", 2)]
    [InlineData(5, 5, 0, "abc", 5)]
    [InlineData(8, 5, 0, "abc", 11)]
    [InlineData(8, 2, 3, "", 5)]
    [InlineData(3, 2, 3, "x", 3)]
    [InlineData(4, 2, 3, "xy", 4)]
    [InlineData(5, 2, 3, "xy", 4)]
    public void A_caret_keeps_its_place_in_the_text_when_another_view_edits(
        int caret, int start, int length, string text, int expected) =>
        Assert.Equal(expected, FakeCodeEditor.CaretAfter(caret, new TextChange(start, length, text)));
}
