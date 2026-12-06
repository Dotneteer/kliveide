using Xunit;

namespace Klive.Layout.Tests;

public class RegionTreeTests
{
    /// <summary>An area whose active region holds <paramref name="count"/> documents.</summary>
    private static (DocumentArea Area, List<Document> Documents) Area(int count)
    {
        var area = new DocumentArea(minimumRegionSize: 100);
        var documents = Enumerable.Range(0, count).Select(i => Open(area, $"d{i}")).ToList();
        return (area, documents);
    }

    private static Document Open(DocumentArea area, string id) => area.Open(new Document(id, id, "·"));

    /// <summary>The tree's shape: regions as their documents' ids, rows in [], columns in ().</summary>
    private static string Shape(RegionNode node) => node switch
    {
        Region region => string.Join(",", region.Documents.Select(d => d.Id)),
        RegionSplit { IsRow: true } row => $"[{string.Join(" | ", row.Children.Select(Shape))}]",
        RegionSplit column => $"({string.Join(" / ", column.Children.Select(Shape))})",
        _ => "?",
    };

    private static IEnumerable<double> Widths(DocumentArea area, double width = 900) =>
        area.Arrange(width, 600).Regions.Select(r => r.Width);

    // C1, C8
    [Fact]
    public void A_split_moves_the_document_into_a_new_active_region_on_that_side()
    {
        var (area, d) = Area(4);

        area.Split(d[3], SplitSide.Right);
        area.Split(d[2], SplitSide.Left);
        area.Split(d[1], SplitSide.Down);

        Assert.Equal("[d2 | (d0 / d1) | d3]", Shape(area.Root));
        Assert.Same(d[1], area.ActiveDocument);
        Assert.Equal(4, area.Regions.Count);
        // A region keeps at least one document: its only one cannot move out.
        Assert.False(area.CanSplit(d[3], SplitSide.Up));
        Assert.Throws<InvalidOperationException>(() => area.Split(d[3], SplitSide.Up));
    }

    // C1: the plan's example, three regions in the left column and one in the right.
    [Fact]
    public void Three_regions_above_each_other_beside_one_is_allowed_and_a_fourth_is_not()
    {
        var (area, d) = Area(8);
        var right = area.Split(d[7], SplitSide.Right);
        area.Split(d[6], SplitSide.Down);
        area.Split(d[5], SplitSide.Down);
        Assert.Equal("[(d0,d1,d2,d3,d4 / d5 / d6) | d7]", Shape(area.Root));

        Assert.False(area.CanSplit(d[4], SplitSide.Up));
        Assert.False(area.CanSplit(area.RegionOf(d[6])!, SplitSide.Down));
        // A vertical line crosses one column only, so the right one may hold three too; a
        // horizontal line crosses one region of the left column and the right one.
        Assert.True(area.CanSplit(right, SplitSide.Down));
        Assert.True(area.CanSplit(right, SplitSide.Right));
        Assert.True(area.CanSplit(area.RegionOf(d[0])!, SplitSide.Left));
    }

    // C1
    [Fact]
    public void A_line_across_never_crosses_more_than_three_regions_wherever_the_splitters_are()
    {
        var (area, d) = Area(8);
        area.Split(d[7], SplitSide.Down);
        var x = Open(area, "x");
        area.Split(x, SplitSide.Right);
        area.Split(d[6], SplitSide.Right);
        Assert.Equal("([d0,d1,d2,d3,d4,d5 | d6] / [d7 | x])", Shape(area.Root));

        // Three side by side in a row, not four.
        area.Split(d[5], SplitSide.Right);
        Assert.False(area.CanSplit(area.RegionOf(d[0])!, SplitSide.Right));

        // Splitting a top region down makes three on a vertical line through it. Splitting a
        // bottom region down too would make four on some vertical line once the two rows'
        // splitters stand apart, so it is refused wherever they stand now.
        area.Split(d[4], SplitSide.Down);
        Assert.Equal("([(d0,d1,d2,d3 / d4) | d5 | d6] / [d7 | x])", Shape(area.Root));
        Assert.False(area.CanSplit(area.RegionOf(x)!, SplitSide.Down));
        Assert.False(area.CanSplit(area.RegionOf(d[7])!, SplitSide.Up));
        // A region beside the split one may still go to three above each other.
        Assert.True(area.CanSplit(area.RegionOf(d[5])!, SplitSide.Up));
    }

    // C7
    [Fact]
    public void A_region_whose_last_document_closes_disappears_and_its_neighbors_take_its_space()
    {
        var (area, d) = Area(4);
        area.Split(d[2], SplitSide.Right);
        area.Split(d[3], SplitSide.Right);
        Assert.Equal("[d0,d1 | d3 | d2]", Shape(area.Root));
        Assert.Equal([225.0, 225, 450], Widths(area));

        area.RegionOf(d[3])!.Close(d[3]);

        Assert.Equal("[d0,d1 | d2]", Shape(area.Root));
        Assert.Equal([300.0, 600], Widths(area));
        // The region active before the closed one is active again.
        Assert.Same(area.RegionOf(d[2]), area.ActiveRegion);
    }

    // C7
    [Fact]
    public void A_split_left_with_one_child_gives_way_to_it_and_the_last_region_stays()
    {
        var (area, d) = Area(4);
        area.Split(d[3], SplitSide.Right);
        var x = Open(area, "x");
        area.Split(x, SplitSide.Down);
        var y = Open(area, "y");
        area.Split(y, SplitSide.Right);
        Assert.Equal("[d0,d1,d2 | (d3 / [x | y])]", Shape(area.Root));

        // The column is left with a row, which joins the row around it.
        area.RegionOf(d[3])!.Close(d[3]);
        Assert.Equal("[d0,d1,d2 | x | y]", Shape(area.Root));
        Assert.Equal([450.0, 225, 225], Widths(area));

        foreach (var document in new[] { x, y, d[0], d[1], d[2] })
        {
            area.RegionOf(document)!.Close(document);
        }

        Assert.IsType<Region>(area.Root);
        Assert.Single(area.Regions);
        Assert.Same(area.Regions[0], area.ActiveRegion);
        Assert.Empty(area.ActiveRegion.Documents);
    }

    // C1, L6
    [Fact]
    public void Regions_take_whole_pixels_and_an_edge_moves_down_to_the_minimum()
    {
        var (area, d) = Area(3);
        area.Split(d[2], SplitSide.Right);
        area.Open(d[1]);
        area.Split(d[1], SplitSide.Down);
        Assert.Equal("[(d0 / d1) | d2]", Shape(area.Root));

        var (regions, edges) = area.Arrange(901, 600);
        Assert.Equal([450.0, 450, 451], regions.Select(r => r.Width));
        Assert.Equal([300.0, 300, 600], regions.Select(r => r.Height));
        var between = edges.Single(e => !e.IsHorizontal);
        Assert.Equal(450, between.Left);

        area.MoveEdge(between.Split, between.Index, 100);
        Assert.Equal([550.0, 550, 351], Widths(area, 901));

        area.MoveEdge(between.Split, between.Index, 1000);
        Assert.Equal([801.0, 801, 100], Widths(area, 901));
    }

    // C9, C10
    [Fact]
    public void A_document_with_a_second_view_splits_into_it_and_any_other_moves()
    {
        var area = new DocumentArea();
        var views = 0;
        Document View() => new("code:main", "main", "·") { CreateView = () => { views++; return View(); } };
        var editor = area.Open(View());
        var left = area.ActiveRegion;

        Assert.True(area.CanSplit(editor, SplitSide.Right));
        var right = area.Split(editor, SplitSide.Right);

        Assert.Equal(1, views);
        Assert.Same(editor, Assert.Single(left.Documents));
        var second = Assert.Single(right.Documents);
        Assert.NotSame(editor, second);
        Assert.Equal(editor.Id, second.Id);
        Assert.Same(right, area.ActiveRegion);

        // A document without a second view moves, so it is never shown twice.
        var welcome = area.Open(new Document("welcome", "Welcome", "·"));
        var third = area.Split(welcome, SplitSide.Down);
        Assert.DoesNotContain(welcome, right.Documents);
        Assert.Same(welcome, Assert.Single(third.Documents));
        Assert.False(area.CanSplit(welcome, SplitSide.Right));
    }
}
