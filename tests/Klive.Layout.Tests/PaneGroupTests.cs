using Xunit;

namespace Klive.Layout.Tests;

public class PaneGroupTests
{
    private static Pane Pane(string id, bool expanded = true) => new(id, id, isExpanded: expanded);

    // P1, M6
    [Fact]
    public void A_group_holds_at_most_eight_panes_and_each_once()
    {
        var group = new PaneGroup();
        for (var i = 0; i < PaneGroup.MaxPanes; i++)
        {
            Assert.True(group.Add(Pane($"pane{i}")));
        }

        Assert.True(group.IsFull);
        Assert.False(group.Add(Pane("ninth")));
        Assert.Equal(8, group.Panes.Count);

        Assert.True(group.Remove(group.Panes[0]));
        var again = group.Panes[0];
        Assert.False(group.Add(again));
        Assert.True(group.Add(Pane("eighth")));
    }

    // P1
    [Fact]
    public void Collapsed_panes_show_only_their_header_and_the_expanded_ones_share_the_rest()
    {
        var group = new PaneGroup();
        var a = Pane("a");
        var b = Pane("b", expanded: false);
        var c = Pane("c");
        group.Add(a);
        group.Add(b);
        group.Add(c);

        var slots = group.Arrange(500, 20);

        Assert.Equal([new PaneSlot(a, 0, 220), new PaneSlot(b, 240, 0), new PaneSlot(c, 260, 220)], slots);
    }

    [Fact]
    public void The_bodies_fill_the_height_in_whole_pixels()
    {
        var group = new PaneGroup();
        foreach (var id in new[] { "a", "b", "c" })
        {
            group.Add(Pane(id));
        }

        var slots = group.Arrange(301, 20);

        Assert.All(slots, s => Assert.Equal(Math.Round(s.BodyHeight), s.BodyHeight));
        Assert.Equal(301 - 60, slots.Sum(s => s.BodyHeight));
        Assert.Equal(301, slots[^1].Top + 20 + slots[^1].BodyHeight);
    }

    // P1
    [Fact]
    public void Collapsing_and_expanding_a_pane_tells_the_views()
    {
        var group = new PaneGroup();
        var a = Pane("a");
        group.Add(a);
        var changes = 0;
        group.Changed += (_, _) => changes++;

        group.ToggleExpanded(a);
        Assert.False(a.IsExpanded);
        group.ToggleExpanded(a);

        Assert.True(a.IsExpanded);
        Assert.Equal(2, changes);
        Assert.Throws<ArgumentException>(() => group.SetExpanded(Pane("other"), true));
    }

    // P1, L4
    [Fact]
    public void A_splitter_sits_only_between_two_expanded_neighbors()
    {
        var group = new PaneGroup();
        var a = Pane("a");
        var b = Pane("b");
        var c = Pane("c", expanded: false);
        group.Add(a);
        group.Add(b);
        group.Add(c);

        Assert.True(group.HasSplitterBelow(a));
        Assert.False(group.HasSplitterBelow(b));
        Assert.False(group.HasSplitterBelow(c));
    }

    // P1, L6: panes stop at their minimum instead of hiding.
    [Fact]
    public void Moving_a_splitter_trades_height_between_its_neighbors_down_to_their_minimum()
    {
        var group = new PaneGroup(minimumBodyHeight: 50);
        var a = Pane("a");
        var b = Pane("b");
        var c = Pane("c");
        group.Add(a);
        group.Add(b);
        group.Add(c);
        var slots = group.Arrange(360, 20);

        group.MoveSplitterBelow(a, 40, slots);
        slots = group.Arrange(360, 20);
        Assert.Equal([140, 60, 100], slots.Select(s => s.BodyHeight));

        group.MoveSplitterBelow(a, 500, slots);
        slots = group.Arrange(360, 20);
        Assert.Equal([150, 50, 100], slots.Select(s => s.BodyHeight));

        group.MoveSplitterBelow(b, -500, slots);
        Assert.Equal([150, 50, 100], group.Arrange(360, 20).Select(s => s.BodyHeight));
        Assert.Throws<ArgumentException>(() => group.MoveSplitterBelow(c, 10, slots));
    }
}

public class ActivityBarModelTests
{
    private static (ActivityBarModel Bar, Activity First, Activity Second) Bar()
    {
        var bar = new ActivityBarModel(new WindowLayout(1280, 700, 48));
        var first = new Activity("first", "First", "F");
        var second = new Activity("second", "Second", "S");
        bar.Add(first);
        bar.Add(second);
        return (bar, first, second);
    }

    // P2
    [Fact]
    public void The_first_activity_is_selected_and_clicking_another_selects_it()
    {
        var (bar, first, second) = Bar();
        Assert.Same(first, bar.Selected);

        bar.Click(second);

        Assert.Same(second, bar.Selected);
        Assert.True(bar.Layout.IsVisible(LayoutPart.PrimarySideBar));
        Assert.Throws<ArgumentException>(() => bar.Add(new Activity("first", "Again", "A")));
    }

    // L8
    [Fact]
    public void Clicking_the_shown_activity_hides_the_side_bar_and_clicking_again_shows_it()
    {
        var (bar, first, second) = Bar();

        bar.Click(first);
        Assert.False(bar.Layout.IsVisible(LayoutPart.PrimarySideBar));

        bar.Click(first);
        Assert.True(bar.Layout.IsVisible(LayoutPart.PrimarySideBar));

        bar.Layout.SetVisible(LayoutPart.PrimarySideBar, false);
        bar.Click(second);
        Assert.True(bar.Layout.IsVisible(LayoutPart.PrimarySideBar));
        Assert.Same(second, bar.Selected);
    }

    // P2
    [Fact]
    public void A_badge_change_tells_the_views()
    {
        var activity = new Activity("debug", "Debug", "D");
        var changes = 0;
        activity.Changed += (_, _) => changes++;

        activity.Badge = 3;
        activity.Badge = 3;
        activity.Badge = null;

        Assert.Equal(2, changes);
    }
}
