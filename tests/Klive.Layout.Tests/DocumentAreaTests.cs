using Xunit;

namespace Klive.Layout.Tests;

public class DocumentAreaTests
{
    private static Document Doc(string id) => new(id, id, "·");

    // C6
    [Fact]
    public void Opening_goes_into_the_active_region_and_an_open_document_comes_to_the_front_in_its_own()
    {
        var area = new DocumentArea();
        var first = area.ActiveRegion;
        var a = area.Open(Doc("a"));
        var moved = area.Open(Doc("moved"));
        var second = area.Split(moved, SplitSide.Right);
        Assert.Same(second, area.ActiveRegion);

        var b = area.Open(Doc("b"));
        area.Activate(first);
        var c = area.Open(Doc("c"));

        Assert.Equal([a, c], first.Documents);
        Assert.Equal([moved, b], second.Documents);
        Assert.Same(c, area.ActiveDocument);

        // C10: a document of the same id is not opened twice; its region becomes active.
        area.Activate(second);
        var again = area.Open(Doc("a"));
        Assert.Same(a, again);
        Assert.Same(first, area.ActiveRegion);
        Assert.Equal([a, c], first.Documents);
        Assert.Same(a, area.ActiveDocument);
    }

    // C5
    [Fact]
    public void A_single_click_opening_replaces_the_temporary_tab_in_its_place()
    {
        var area = new DocumentArea();
        var region = area.ActiveRegion;
        var welcome = area.Open(Doc("welcome"));
        var a = area.Open(Doc("a"), temporary: true);
        var other = area.Open(Doc("other"));
        Assert.True(a.IsTemporary);

        var b = area.Open(Doc("b"), temporary: true);

        Assert.Equal([welcome, b, other], region.Documents);
        Assert.True(b.IsTemporary);
        Assert.Same(b, region.Active);
        Assert.False(welcome.IsTemporary);
    }

    // C5
    [Fact]
    public void Editing_double_clicking_or_opening_for_good_makes_a_temporary_tab_permanent()
    {
        var area = new DocumentArea();
        var region = area.ActiveRegion;

        var edited = area.Open(Doc("edited"), temporary: true);
        edited.IsUnsaved = true;
        Assert.False(edited.IsTemporary);

        var doubleClicked = area.Open(Doc("doubleClicked"), temporary: true);
        region.MakePermanent(doubleClicked);
        Assert.False(doubleClicked.IsTemporary);

        var reopened = area.Open(Doc("reopened"), temporary: true);
        area.Open(reopened);
        Assert.False(reopened.IsTemporary);

        // A permanent tab stays permanent when it is clicked open again.
        area.Open(reopened, temporary: true);
        Assert.False(reopened.IsTemporary);

        // None of them was a temporary tab to replace.
        area.Open(Doc("next"), temporary: true);
        Assert.Equal(["edited", "doubleClicked", "reopened", "next"], region.Documents.Select(d => d.Id));
    }

    // C4
    [Fact]
    public void Closing_the_active_document_activates_the_one_active_before_it()
    {
        var area = new DocumentArea();
        var region = area.ActiveRegion;
        var a = area.Open(Doc("a"));
        var b = area.Open(Doc("b"));
        var c = area.Open(Doc("c"));
        region.Select(a);

        region.Close(a);
        Assert.Same(c, region.Active);

        region.Close(b);
        Assert.Same(c, region.Active);

        region.Close(c);
        Assert.Null(region.Active);
        Assert.Empty(region.Documents);
        Assert.Single(area.Regions);
    }

    // C4
    [Fact]
    public void A_change_of_a_document_reaches_its_region()
    {
        var area = new DocumentArea();
        var a = area.Open(Doc("a"));
        var changes = 0;
        area.ActiveRegion.Changed += (_, _) => changes++;

        a.IsUnsaved = true;
        a.IsUnsaved = true;
        a.IsUnsaved = false;

        Assert.Equal(2, changes);
    }

    // C4
    [Fact]
    public async Task Closing_from_the_tab_asks_the_document_first()
    {
        var area = new DocumentArea();
        var region = area.ActiveRegion;
        var answer = false;
        var a = area.Open(Doc("a"));
        a.ConfirmClose = () => Task.FromResult(answer);
        var b = area.Open(Doc("b"));

        Assert.False(await region.RequestCloseAsync(a));
        Assert.Equal([a, b], region.Documents);

        answer = true;
        Assert.True(await region.RequestCloseAsync(a));
        Assert.True(await region.RequestCloseAsync(b));
        Assert.False(await region.RequestCloseAsync(b));
        Assert.Empty(region.Documents);
    }
}
