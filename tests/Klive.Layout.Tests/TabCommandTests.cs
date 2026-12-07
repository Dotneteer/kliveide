using Xunit;

namespace Klive.Layout.Tests;

public class TabCommandTests
{
    private static Document Doc(string id, Func<bool>? confirm = null) =>
        new(id, id, "·") { ConfirmClose = confirm is null ? null : () => Task.FromResult(confirm()) };

    // C8, C4
    [Fact]
    public async Task Close_Others_to_the_Right_and_All_ask_each_document_and_stop_when_one_stays()
    {
        var area = new DocumentArea();
        var region = area.ActiveRegion;
        var keep = true;
        var asked = new List<string>();
        var a = area.Open(Doc("a"));
        area.Open(Doc("b"));
        area.Open(Doc("c", () =>
        {
            asked.Add("c");
            return !keep;
        }));
        var d = area.Open(Doc("d"));

        Assert.False(await region.CloseToTheRightAsync(a));
        Assert.Equal(["a", "c", "d"], region.Documents.Select(x => x.Id));

        Assert.False(await region.CloseOthersAsync(d));
        Assert.Equal(["c", "d"], region.Documents.Select(x => x.Id));

        Assert.True(await region.CloseToTheRightAsync(d));
        Assert.Equal(["c", "d"], region.Documents.Select(x => x.Id));

        keep = false;
        Assert.True(await region.CloseAllAsync());
        Assert.Empty(region.Documents);
        Assert.Equal(["c", "c", "c"], asked);
        // The last region stays, empty (C7).
        Assert.Same(region, Assert.Single(area.Regions));
    }

    // C8, C7
    [Fact]
    public async Task Close_All_in_a_split_region_removes_it()
    {
        var area = new DocumentArea();
        var a = area.Open(Doc("a"));
        var b = area.Open(Doc("b"));
        var right = area.Split(b, SplitSide.Right);
        area.Open(Doc("c"));

        Assert.True(await right.CloseAllAsync());

        Assert.Single(area.Regions);
        Assert.Same(area.RegionOf(a), area.ActiveRegion);
    }

    // C8, C7
    [Fact]
    public void Moving_to_the_next_or_previous_region_takes_the_document_there_for_good()
    {
        var area = new DocumentArea();
        var a = area.Open(Doc("a"));
        var b = area.Open(Doc("b"));
        var right = area.Split(b, SplitSide.Right);
        var left = area.RegionOf(a)!;
        var temporary = area.Open(Doc("t"), temporary: true);
        Assert.Same(right, area.RegionOf(temporary));
        Assert.Same(right, area.RegionNextTo(left, +1));
        Assert.Same(left, area.RegionNextTo(right, -1));
        Assert.Null(area.RegionNextTo(left, -1));
        Assert.Null(area.RegionNextTo(right, +1));

        area.Move(temporary, left);

        Assert.Equal([a, temporary], left.Documents);
        Assert.False(temporary.IsTemporary);
        Assert.Same(left, area.ActiveRegion);
        Assert.Same(temporary, area.ActiveDocument);

        // The right region's last document leaves: the region goes and the left one stays active.
        area.Move(b, left);
        Assert.Same(left, Assert.Single(area.Regions));
        Assert.Equal([a, temporary, b], left.Documents);
        Assert.Same(left, area.ActiveRegion);
    }

    // C9, C10
    [Fact]
    public void A_view_moved_where_another_view_of_its_file_is_closes_and_that_one_comes_to_the_front()
    {
        var area = new DocumentArea();
        Document View() => new("code:main", "main", "·") { CreateView = View };
        var first = area.Open(View());
        var other = area.Open(Doc("other"));
        var right = area.Split(first, SplitSide.Right);
        var second = right.Documents[0];
        var left = area.RegionOf(first)!;
        left.Select(other);

        area.Move(second, left);

        Assert.Single(area.Regions);
        Assert.Equal([first, other], left.Documents);
        Assert.Same(first, area.ActiveDocument);
    }
}
