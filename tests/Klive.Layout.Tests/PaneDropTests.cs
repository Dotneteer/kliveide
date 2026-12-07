using Xunit;

namespace Klive.Layout.Tests;

/// <summary>Dropping a dragged pane (UI shell plan, step 22; rule M4's pane rows, M6-M8, K2, P2).</summary>
public class PaneDropTests
{
    private sealed class Places
    {
        public Places()
        {
            Layout = new WindowLayout(1280, 700, 48);
            Bar = new ActivityBarModel(Layout);
            Explorer = new Activity("explorer", "Explorer", "Ex");
            Debug = new Activity("debug", "Debug", "Db");
            Explorer.Panes.Add(new Pane("files", "Files"));
            Explorer.Panes.Add(new Pane("open", "Open Editors", isExpanded: false));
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

        public WindowLayout Layout { get; }

        public ActivityBarModel Bar { get; }

        public Activity Explorer { get; }

        public Activity Debug { get; }

        public PaneGroup Secondary { get; }

        public PanelModel Panel { get; }

        public PanelTab Output { get; }

        public PanelTab Log { get; }

        public PaneArrangement Arrangement { get; }

        public Pane this[string id] => Arrangement.All.First(p => p.Id == id);

        public static string[] Ids(IEnumerable<Pane> panes) => [.. panes.Select(p => p.Id)];
    }

    // M4: another place in the same side bar, and the other side bar.
    [Fact]
    public void A_pane_reorders_in_its_side_bar_and_moves_to_the_other_one()
    {
        var places = new Places();
        var arrangement = places.Arrangement;
        var files = places["files"];

        Assert.True(arrangement.Drop(files, new DropInGroup(places.Explorer.Panes, 2)));
        Assert.Equal(["open", "files"], Places.Ids(places.Explorer.Panes.Panes));
        Assert.True(arrangement.Drop(files, new DropInGroup(places.Explorer.Panes, 0)));
        Assert.Equal(["files", "open"], Places.Ids(places.Explorer.Panes.Panes));

        Assert.True(arrangement.Drop(files, new DropInGroup(places.Secondary, 0)));
        Assert.Equal(["files", "outline"], Places.Ids(places.Secondary.Panes));
        Assert.Equal(["open"], Places.Ids(places.Explorer.Panes.Panes));
        Assert.Same(places.Secondary, arrangement.PlaceOf(files));

        // A lone pane has nothing to reorder; a hidden one does not move.
        Assert.False(arrangement.CanDrop(places["watch"], new DropInGroup(places.Debug.Panes, 0)));
        arrangement.Hide(places["outline"]);
        Assert.False(arrangement.CanDrop(places["outline"], new DropInGroup(places.Secondary, 0)));
        Assert.Throws<ArgumentNullException>(() => arrangement.CanDrop(files, null!));
    }

    // M4, M7, M8, P2: the activity bar's empty space and an activity's icon.
    [Fact]
    public void A_pane_makes_a_new_activity_or_joins_one_and_an_emptied_activity_goes()
    {
        var places = new Places();
        var arrangement = places.Arrangement;
        var open = places["open"];

        Assert.True(arrangement.Drop(open, new DropOnActivityBar()));
        var made = places.Bar.Activities[^1];
        Assert.Equal(("Open Editors", open.Icon), (made.Name, made.Icon));
        Assert.Equal([open], made.Panes.Panes);
        Assert.Same(made, places.Bar.Selected);
        Assert.True(places.Layout.IsVisible(LayoutPart.PrimarySideBar));

        // Its only pane cannot make it again; onto Debug's icon it joins Debug, and the made one goes.
        Assert.False(arrangement.CanDrop(open, new DropOnActivityBar()));
        Assert.False(arrangement.CanDrop(open, new DropOnActivity(made)));
        Assert.True(arrangement.Drop(open, new DropOnActivity(places.Debug)));
        Assert.Equal(["watch", "open"], Places.Ids(places.Debug.Panes.Panes));
        Assert.Equal([places.Explorer, places.Debug], places.Bar.Activities);
        Assert.Same(places.Debug, places.Bar.Selected);

        // The last pane out of Explorer leaves Explorer on the bar, empty, and a pane can come back.
        Assert.True(arrangement.Drop(places["files"], new DropOnActivity(places.Debug)));
        Assert.Equal([places.Explorer, places.Debug], places.Bar.Activities);
        Assert.Empty(places.Explorer.Panes.Panes);
        Assert.True(arrangement.IsBuiltIn(places.Explorer));
        Assert.True(arrangement.CanDrop(places["files"], new DropInGroup(places.Explorer.Panes, 0)));
        Assert.True(arrangement.Drop(places["files"], new DropOnActivity(places.Explorer)));
        Assert.Equal(["files"], Places.Ids(places.Explorer.Panes.Panes));

        // A built-in activity's lone pane can make a new activity: the built-in one stays, empty.
        Assert.True(arrangement.Drop(places["files"], new DropOnActivityBar()));
        Assert.Equal(3, places.Bar.Activities.Count);
        Assert.Empty(places.Explorer.Panes.Panes);
        Assert.False(arrangement.IsBuiltIn(places.Bar.Activities[^1]));
        arrangement.Reset();
        Assert.Equal([places.Explorer, places.Debug], places.Bar.Activities);
        Assert.Equal(["files", "open"], Places.Ids(places.Explorer.Panes.Panes));
    }

    // M4, M7, M8: the panel's tab row and inside a panel tab.
    [Fact]
    public void A_pane_makes_a_new_panel_tab_or_joins_one_and_an_emptied_made_tab_goes()
    {
        var places = new Places();
        var arrangement = places.Arrangement;
        var watch = places["watch"];

        Assert.True(arrangement.Drop(watch, new DropOnPanelTabRow(1)));
        var made = places.Panel.Tabs[1];
        Assert.Equal("Watch", made.Name);
        Assert.Same(made, places.Panel.Selected);
        Assert.Contains(places.Debug, places.Bar.Activities);
        Assert.Empty(places.Debug.Panes.Panes);

        // Into Log, between its panes; then reordered within it.
        Assert.True(arrangement.Drop(watch, new DropInPanelTab(places.Log, 1)));
        Assert.Equal(["events", "watch", "ports"], Places.Ids(places.Log.Panes));
        Assert.DoesNotContain(made, places.Panel.Tabs);
        Assert.True(arrangement.Drop(watch, new DropInPanelTab(places.Log, 3)));
        Assert.Equal(["events", "ports", "watch"], Places.Ids(places.Log.Panes));

        // Output's only pane joins Log? Log is full (M6). A side bar pane joins Output instead.
        Assert.False(arrangement.CanDrop(places["output"], new DropInPanelTab(places.Log, 0)));
        // Output is built in, so its lone pane can make a new tab, leaving Output empty.
        Assert.True(arrangement.CanDrop(places["output"], new DropOnPanelTabRow(0)));
        Assert.True(arrangement.Drop(places["files"], new DropInPanelTab(places.Output, 0)));
        Assert.Equal(["files", "output"], Places.Ids(places.Output.Panes));
        Assert.Equal("Output", places.Output.Name);
        Assert.Empty(places.Output.TabRowCommands);

        // Both panes out of Output: the built-in tab stays, empty, and takes a pane back (M8).
        Assert.True(arrangement.Drop(places["files"], new DropOnActivity(places.Explorer)));
        Assert.True(arrangement.Drop(places["output"], new DropOnPanelTabRow(0)));
        Assert.Contains(places.Output, places.Panel.Tabs);
        Assert.Empty(places.Output.Panes);
        Assert.True(arrangement.IsBuiltIn(places.Output));
        Assert.True(arrangement.Drop(places["output"], new DropInPanelTab(places.Output, 0)));
        Assert.Equal(["output"], Places.Ids(places.Output.Panes));
        Assert.Equal(["output", "log"], places.Panel.Tabs.Select(t => t.Id));
    }

    // M6: a full activity or side bar refuses a pane.
    [Fact]
    public void A_full_activity_or_side_bar_refuses_a_pane()
    {
        var places = new Places();
        var arrangement = places.Arrangement;
        for (var i = places.Secondary.Panes.Count; i < PaneGroup.MaxPanes; i++)
        {
            places.Secondary.Add(new Pane($"extra{i}", $"Extra {i}"));
        }

        Assert.False(arrangement.CanDrop(places["files"], new DropInGroup(places.Secondary, 0)));
        Assert.False(arrangement.Drop(places["files"], new DropInGroup(places.Secondary, 0)));
        Assert.Equal(["files", "open"], Places.Ids(places.Explorer.Panes.Panes));

        // A secondary pane fills Debug the same way, until Debug is full too.
        var extras = places.Secondary.Panes.Skip(1).Take(PaneGroup.MaxPanes - 1).ToList();
        foreach (var extra in extras)
        {
            Assert.True(arrangement.Drop(extra, new DropOnActivity(places.Debug)));
        }

        Assert.True(places.Debug.Panes.IsFull);
        Assert.False(arrangement.CanDrop(places["outline"], new DropOnActivity(places.Debug)));
        Assert.False(arrangement.CanDrop(places["files"], new DropInGroup(places.Debug.Panes, 0)));
    }

    // K2: commands travel with the pane; P2: activities reorder.
    [Fact]
    public void Commands_travel_with_the_pane_and_activities_and_panel_tabs_reorder()
    {
        var places = new Places();
        var command = new PaneCommand("Clear", "×", new NoCommand());
        var pane = new Pane("withCommands", "With Commands", commands: [command]);
        places.Explorer.Panes.Add(pane);
        Assert.True(places.Arrangement.Drop(pane, new DropOnPanelTabRow(0)));
        Assert.Equal([command], places.Panel.Tabs[0].TabRowCommands);

        Assert.True(places.Bar.Reorder(places.Debug, 0));
        Assert.Equal([places.Debug, places.Explorer], places.Bar.Activities);
        Assert.True(places.Bar.Reorder(places.Debug, 2));
        Assert.Equal([places.Explorer, places.Debug], places.Bar.Activities);
        Assert.False(places.Bar.Reorder(new Activity("other", "Other", "Ot"), 0));

        // Panel tabs reorder the same way.
        var tab = places.Panel.Tabs[0];
        Assert.True(places.Panel.Reorder(tab, places.Panel.Tabs.Count));
        Assert.Same(tab, places.Panel.Tabs[^1]);
        Assert.False(places.Panel.Reorder(new PanelTab("other", "Other", [new Pane("o", "O")]), 0));
    }

    private sealed class NoCommand : System.Windows.Input.ICommand
    {
        public event EventHandler? CanExecuteChanged { add { } remove { } }

        public bool CanExecute(object? parameter) => true;

        public void Execute(object? parameter)
        {
        }
    }
}
