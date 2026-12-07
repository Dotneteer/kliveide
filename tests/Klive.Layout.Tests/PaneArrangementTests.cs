using Xunit;

namespace Klive.Layout.Tests;

public class PaneArrangementTests
{
    private sealed class Places
    {
        public Places()
        {
            Bar = new ActivityBarModel(new WindowLayout(1280, 700, 48));
            Explorer = new Activity("explorer", "Explorer", "Ex");
            Debug = new Activity("debug", "Debug", "Db");
            Explorer.Panes.Add(new Pane("files", "Files"));
            Explorer.Panes.Add(new Pane("open", "Open", isExpanded: false));
            Debug.Panes.Add(new Pane("watch", "Watch"));
            Bar.Add(Explorer);
            Bar.Add(Debug);
            Secondary = new PaneGroup();
            Secondary.Add(new Pane("outline", "Outline"));
            Panel = new PanelModel();
            Output = new PanelTab("output", null, [new Pane("output", "Output")]);
            Log = new PanelTab("log", "Log", [new Pane("events", "Events"), new Pane("ports", "Ports")]);
            Panel.Add(Output);
            Panel.Add(Log);
            Arrangement = new PaneArrangement(Bar, Secondary, Panel);
        }

        public ActivityBarModel Bar { get; }

        public Activity Explorer { get; }

        public Activity Debug { get; }

        public PaneGroup Secondary { get; }

        public PanelModel Panel { get; }

        public PanelTab Output { get; }

        public PanelTab Log { get; }

        public PaneArrangement Arrangement { get; }

        public Pane this[string id] => Arrangement.All.First(p => p.Id == id);

        /// <summary>P6: every pane shown is in exactly one place; the hidden ones in none.</summary>
        public void AssertEachPaneInOnePlace()
        {
            foreach (var pane in Arrangement.All)
            {
                var places =
                    Bar.Activities.Count(a => a.Panes.Panes.Contains(pane))
                    + (Secondary.Panes.Contains(pane) ? 1 : 0)
                    + Panel.Tabs.Count(t => t.Panes.Contains(pane));
                Assert.Equal(Arrangement.IsHidden(pane) ? 0 : 1, places);
            }
        }

        /// <summary>Where every pane is, by ids, to compare with the built-in arrangement.</summary>
        public string Snapshot() => string.Join(" | ",
        [
            .. Bar.Activities.Select(a => $"{a.Id}: {string.Join(",", a.Panes.Panes.Select(p => $"{p.Id}{(p.IsExpanded ? "" : "-")}"))}"),
            $"secondary: {string.Join(",", Secondary.Panes.Select(p => p.Id))}",
            .. Panel.Tabs.Select(t => $"{t.Id}: {string.Join(",", t.Panes.Select(p => p.Id))}"),
        ]);
    }

    // P5
    [Fact]
    public void All_lists_every_built_in_pane_in_order_with_where_it_starts()
    {
        var places = new Places();

        Assert.Equal(["files", "open", "watch", "outline", "output", "events", "ports"], places.Arrangement.All.Select(p => p.Id));
        Assert.Equal("Explorer", places.Arrangement.HomeNameOf(places["open"]));
        Assert.Equal("Secondary Side Bar", places.Arrangement.HomeNameOf(places["outline"]));
        Assert.Equal("Panel", places.Arrangement.HomeNameOf(places["ports"]));
        Assert.Same(places.Log, places.Arrangement.PlaceOf(places["ports"]));
        Assert.Same(places.Secondary, places.Arrangement.PlaceOf(places["outline"]));
        Assert.Same(places.Explorer, places.Arrangement.PlaceOf(places["files"]));
    }

    // P5, P6
    [Fact]
    public void Hiding_takes_a_pane_out_and_showing_puts_it_back_in_its_place()
    {
        var places = new Places();
        var changes = 0;
        places.Arrangement.Changed += (_, _) => changes++;

        places.Arrangement.Hide(places["files"]);
        Assert.True(places.Arrangement.IsHidden(places["files"]));
        Assert.Equal(["open"], places.Explorer.Panes.Panes.Select(p => p.Id));
        places.AssertEachPaneInOnePlace();

        places.Arrangement.Hide(places["events"]);
        places.Arrangement.Hide(places["outline"]);
        places.AssertEachPaneInOnePlace();
        Assert.Empty(places.Secondary.Panes);

        places.Arrangement.Show(places["files"]);
        places.Arrangement.Toggle(places["events"]);
        places.Arrangement.Show(places["outline"]);

        Assert.Equal(["files", "open"], places.Explorer.Panes.Panes.Select(p => p.Id));
        Assert.Equal(["events", "ports"], places.Log.Panes.Select(p => p.Id));
        Assert.Equal(["outline"], places.Secondary.Panes.Select(p => p.Id));
        places.AssertEachPaneInOnePlace();
        Assert.Equal(6, changes);

        // Showing a shown pane and hiding a hidden one change nothing.
        places.Arrangement.Show(places["files"]);
        places.Arrangement.Hide(places["ports"]);
        places.Arrangement.Hide(places["ports"]);
        Assert.Equal(7, changes);
    }

    // M8
    [Fact]
    public void Hiding_the_last_pane_keeps_a_built_in_activity_or_tab_empty_and_showing_fills_it_again()
    {
        var places = new Places();
        places.Bar.Click(places.Debug);

        places.Arrangement.Hide(places["watch"]);
        places.Arrangement.Hide(places["output"]);

        // Debug and Output stay, empty and shown.
        Assert.Equal([places.Explorer, places.Debug], places.Bar.Activities);
        Assert.Same(places.Debug, places.Bar.Selected);
        Assert.Empty(places.Debug.Panes.Panes);
        Assert.Equal([places.Output, places.Log], places.Panel.Tabs);
        Assert.Same(places.Output, places.Panel.Selected);
        Assert.Empty(places.Output.Panes);
        places.AssertEachPaneInOnePlace();

        places.Arrangement.Show(places["output"]);
        places.Arrangement.Show(places["watch"]);

        Assert.Equal([places.Explorer, places.Debug], places.Bar.Activities);
        Assert.Equal(["watch"], places.Debug.Panes.Panes.Select(p => p.Id));
        Assert.Equal([places.Output, places.Log], places.Panel.Tabs);
        Assert.Equal(["output"], places.Output.Panes.Select(p => p.Id));
        places.AssertEachPaneInOnePlace();
    }

    // P5, P6
    [Fact]
    public void Reset_restores_the_built_in_arrangement_and_shows_the_hidden_panes()
    {
        var places = new Places();
        var builtIn = places.Snapshot();
        places.Panel.Select(places.Log);

        foreach (var id in new[] { "files", "watch", "outline", "output", "ports" })
        {
            places.Arrangement.Hide(places[id]);
            places.AssertEachPaneInOnePlace();
        }

        places["open"].IsExpanded = true;
        places.Arrangement.Show(places["files"]);
        Assert.NotEqual(builtIn, places.Snapshot());

        places.Arrangement.Reset();

        Assert.Equal(builtIn, places.Snapshot());
        Assert.All(places.Arrangement.All, pane => Assert.False(places.Arrangement.IsHidden(pane)));
        Assert.Same(places.Log, places.Panel.Selected);
        places.AssertEachPaneInOnePlace();
    }
}
