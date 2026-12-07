using Xunit;

namespace Klive.Layout.Tests;

/// <summary>Dropping a dragged document tab (UI shell plan, step 21; rule M4's document rows).</summary>
public class DocumentDropTests
{
    private static Document Doc(string id) => new(id, id, "·");

    // M4: its own tab row reorders.
    [Fact]
    public void Its_own_tab_row_reorders_the_tabs()
    {
        var area = new DocumentArea();
        var region = area.ActiveRegion;
        var a = area.Open(Doc("a"));
        var b = area.Open(Doc("b"));
        var c = area.Open(Doc("c"), temporary: true);

        Assert.True(area.Drop(a, new DropOnTabRow(region, 3)));
        Assert.Equal([b, c, a], region.Documents);
        Assert.True(area.Drop(a, new DropOnTabRow(region, 0)));
        Assert.Equal([a, b, c], region.Documents);
        Assert.True(area.Drop(c, new DropOnTabRow(region, 1)));
        Assert.Equal([a, c, b], region.Documents);
        Assert.True(c.IsTemporary);

        // A lone tab has nothing to reorder, and a region's own middle does nothing.
        Assert.False(area.CanDrop(a, new DropOnRegion(region)));
        region.Close(b);
        region.Close(c);
        Assert.False(area.CanDrop(a, new DropOnTabRow(region, 0)));
    }

    // M4: another region's tab row or middle moves it there; C7: an emptied region goes.
    [Fact]
    public void Another_regions_tab_row_or_middle_moves_the_document_there()
    {
        var area = new DocumentArea();
        var left = area.ActiveRegion;
        var a = area.Open(Doc("a"));
        var b = area.Open(Doc("b"), temporary: true);
        var right = area.Split(b, SplitSide.Right);
        var c = area.Open(Doc("c"));
        area.Activate(left);

        Assert.True(area.Drop(a, new DropOnTabRow(right, 1)));
        Assert.Equal([b, a, c], right.Documents);
        Assert.Same(right, area.ActiveRegion);
        Assert.Same(a, area.ActiveDocument);
        Assert.Single(area.Regions);

        var down = area.Split(c, SplitSide.Down);
        Assert.True(area.Drop(b, new DropOnRegion(down)));
        Assert.Equal([c, b], down.Documents);
        Assert.False(b.IsTemporary);
        Assert.Throws<ArgumentNullException>(() => area.CanDrop(a, null!));
    }

    // M4, C1: an edge makes a new region there, within the limit.
    [Fact]
    public void An_edge_makes_a_new_region_on_that_side_within_the_limit()
    {
        var area = new DocumentArea();
        var first = area.ActiveRegion;
        var a = area.Open(Doc("a"));
        var b = area.Open(Doc("b"));
        var c = area.Open(Doc("c"));

        // Its own region's edge is Split: the region keeps the others.
        Assert.True(area.Drop(c, new DropOnEdge(first, SplitSide.Right)));
        var second = area.RegionOf(c)!;
        Assert.Equal([first, second], area.Regions);

        // Another region's edge: a new region beside that one.
        Assert.True(area.Drop(b, new DropOnEdge(second, SplitSide.Right)));
        var third = area.RegionOf(b)!;
        Assert.Equal([first, second, third], area.Regions);

        // A fourth column would break C1, while a region above one of them does not.
        var d = area.Open(Doc("d"), temporary: false);
        Assert.Same(third, area.RegionOf(d));
        Assert.False(area.CanDrop(d, new DropOnEdge(second, SplitSide.Right)));
        Assert.True(area.CanDrop(d, new DropOnEdge(second, SplitSide.Up)));

        // A lone document leaves a region that goes, so its column does not count.
        Assert.False(area.CanDrop(a, new DropOnEdge(first, SplitSide.Left)));
        third.Close(d);
        Assert.True(area.CanDrop(b, new DropOnEdge(first, SplitSide.Left)));
        Assert.True(area.Drop(b, new DropOnEdge(first, SplitSide.Left)));
        Assert.Equal([area.RegionOf(b)!, first, second], area.Regions);
    }

    // M4, C9: a code view onto a region showing its file closes, and the shown view comes to the front.
    [Fact]
    public void A_view_dropped_where_its_file_is_shown_joins_that_view()
    {
        var area = new DocumentArea();
        var left = area.ActiveRegion;
        var first = new Document("file", "file", "¶");
        first.CreateView = () => new Document("file", "file", "¶");
        area.Open(first);
        area.Open(Doc("other"));
        area.ActiveRegion.Select(first);
        var right = area.Split(first, SplitSide.Right);
        var second = right.Active!;
        right.Select(second);

        Assert.True(area.Drop(second, new DropOnTabRow(left, 0)));
        Assert.Single(area.Regions);
        Assert.Equal(["file", "other"], left.Documents.Select(d => d.Id));
        Assert.Same(first, left.Active);
    }
}
