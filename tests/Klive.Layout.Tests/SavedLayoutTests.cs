using Xunit;

namespace Klive.Layout.Tests;

/// <summary>Saving the layout and bringing it back (UI shell plan, S1): the models' part.</summary>
public class SavedLayoutTests
{
    // A document whose state is a line of text: what it saves, and what it was given back.
    private sealed class Stateful
    {
        public Stateful(string id, bool withViews = false)
        {
            Document = Make(id);
            Views = withViews;
            if (withViews)
            {
                Document.CreateView = () => Make(id);
            }
        }

        public Document Document { get; }

        public bool Views { get; }

        public List<string> Restored { get; } = [];

        private Document Make(string id)
        {
            var document = new Document(id, id, "·");
            document.SaveState = () => $"state of {id}";
            document.RestoreState = Restored.Add;
            return document;
        }
    }

    private static Document Doc(string id) => new(id, id, "·");

    /// <summary>A saved region tree as one line, to compare two of them.</summary>
    private static string Describe(SavedRegionNode node) => node.Children is { } children
        ? $"{(node.IsRow ? "row" : "column")}:{node.Weight}({string.Join(" ", children.Select(Describe))})"
        : $"[{node.Weight}{(node.IsActiveRegion ? " active" : "")} {string.Join(",", node.Documents.Select(d => $"{d.Id}{(d.IsTemporary ? "~" : "")}{(d.Id == node.Active ? "*" : "")}{(d.State is null ? "" : "!")}"))}]";

    /// <summary>
    /// Two regions side by side, the right one split in two: a and a temporary t on the left; c on
    /// the top right; d, active in the active region, on the bottom right; their weights uneven.
    /// </summary>
    private static DocumentArea Complex(Func<string, Document> make)
    {
        var area = new DocumentArea();
        area.Open(make("a"));
        area.Open(make("t"), temporary: true);
        var c = area.Open(make("c"));
        var d = area.Open(make("d"));
        var right = area.Split(c, SplitSide.Right);
        area.Move(d, right);
        area.Split(d, SplitSide.Down);
        var row = (RegionSplit)area.Root;
        row.Children[0].Weight = 3;
        ((RegionSplit)row.Children[1]).Children[1].Weight = 2;
        area.Activate(area.RegionOf(d)!);
        return area;
    }

    // S1
    [Fact]
    public void Regions_their_sizes_documents_order_active_tabs_and_states_come_back()
    {
        var area = Complex(id => new Stateful(id).Document);
        var saved = area.Save();
        Assert.Equal("row:1([3 a!,t~*!] column:1([1 c*!] [2 active d*!]))", Describe(saved));

        var again = new Dictionary<string, Stateful>();
        var restored = new DocumentArea();
        Assert.True(restored.Restore(saved, each => (again[each.Id] = new Stateful(each.Id)).Document));

        Assert.Equal(Describe(saved), Describe(restored.Save()));
        Assert.Equal(3, restored.Regions.Count);
        Assert.Same(restored.Regions[2], restored.ActiveRegion);
        Assert.Equal("d", restored.ActiveDocument!.Id);
        Assert.All(again, entry => Assert.Equal([$"state of {entry.Key}"], entry.Value.Restored));
    }

    // S1
    [Fact]
    public void A_document_that_cannot_come_back_is_left_out_and_so_is_the_region_it_leaves_empty()
    {
        var saved = Complex(Doc).Save();
        Assert.Equal(3, Count(saved));

        // c was alone on the top right: its region goes, and the bottom right one takes the column.
        var restored = new DocumentArea();
        Assert.True(restored.Restore(saved, each => each.Id == "c" ? null : Doc(each.Id)));
        Assert.Equal(2, restored.Regions.Count);
        Assert.Equal(["d"], restored.Regions[1].Documents.Select(d => d.Id));
        Assert.Same(restored.Regions[1], restored.ActiveRegion);

        // Nothing that can come back: nothing changes.
        var empty = new DocumentArea();
        Assert.False(empty.Restore(saved, _ => null));
        Assert.Single(empty.Regions);
        Assert.Empty(empty.ActiveRegion.Documents);

        static int Count(SavedRegionNode node) => node.Children is { } children ? children.Sum(Count) : 1;
    }

    // S1, C1
    [Fact]
    public void A_saved_layout_that_breaks_C1_or_an_area_already_holding_documents_changes_nothing()
    {
        var tooWide = new SavedRegionNode
        {
            IsRow = true,
            Children = [.. Enumerable.Range(0, DocumentArea.MaximumAcross + 1).Select(i => new SavedRegionNode { Documents = [new() { Id = $"d{i}" }] })],
        };
        var area = new DocumentArea();
        Assert.False(area.Restore(tooWide, each => Doc(each.Id)));
        Assert.Single(area.Regions);
        Assert.Empty(area.ActiveRegion.Documents);

        var a = area.Open(Doc("a"));
        Assert.False(area.Restore(Complex(Doc).Save(), each => Doc(each.Id)));
        Assert.Equal([a], area.ActiveRegion.Documents);
    }

    // S1, W1, C9, EM3
    [Fact]
    public void Pop_out_windows_come_back_and_a_document_saved_twice_comes_back_as_a_second_view()
    {
        var windows = new DocumentWindows(new DocumentArea());
        var emulator = windows.Main.Open(new Document("emulator", "Emulator", "▣") { CanClose = false });
        var file = new Stateful("file", withViews: true);
        windows.Main.Open(file.Document);
        windows.Main.Open(Doc("a"));
        var b = windows.Main.Open(Doc("b"));
        var c = windows.Main.Open(Doc("c"));
        windows.PopOut(b);
        var second = windows.PopOut(c)!;
        var view = file.Document.CreateView!();
        second.ActiveRegion.Open(view, temporary: false);
        windows.Activate(windows.Main);
        var places = new Dictionary<DocumentArea, SavedWindow>();
        places[windows.PopOuts[0]] = new() { X = 10, Y = 20, Width = 300, Height = 200 };
        places[windows.PopOuts[1]] = new() { X = 30, Y = 40, Width = 500, Height = 400, IsMaximized = true };
        var saved = windows.Save(area => places[area], null);
        Assert.Null(saved.EmulatorWindow);

        var restored = new DocumentWindows(new DocumentArea());
        var again = new Stateful("file", withViews: true);
        var popped = new List<DocumentArea>();
        var placed = new List<SavedWindow?>();
        restored.PoppedOut += (_, area) => popped.Add(area);
        Assert.True(restored.Restore(
            saved,
            id => id switch
            {
                "emulator" => new Document("emulator", "Emulator", "▣") { CanClose = false },
                "file" => again.Document,
                _ => Doc(id),
            },
            (_, place) => placed.Add(place)));

        Assert.Equal(["emulator", "file", "a"], restored.Main.ActiveRegion.Documents.Select(d => d.Id));
        Assert.Equal(popped, restored.PopOuts);
        Assert.Equal(["b", "c,file"], restored.PopOuts.Select(p => string.Join(",", p.ActiveRegion.Documents.Select(d => d.Id))));
        Assert.NotSame(again.Document, restored.PopOuts[1].ActiveRegion.Documents[1]);
        Assert.Equal(["state of file", "state of file"], again.Restored);
        Assert.Equal([places[windows.PopOuts[0]], places[windows.PopOuts[1]]], placed);
        Assert.Same(restored.Main, restored.ActiveArea);

        // With the emulator alone in its window, its place is saved too.
        windows.PopOut(emulator);
        Assert.NotNull(windows.Save(area => places[area], new SavedWindow { X = 5 }).EmulatorWindow);
    }

    // EM3, C9
    [Fact]
    public void A_document_that_cannot_be_closed_or_a_second_view_of_one_with_none_goes_into_no_pop_out_window()
    {
        var saved = new SavedDocuments
        {
            Main = new() { Documents = [new() { Id = "a" }, new() { Id = "b" }] },
            PopOuts =
            [
                new() { Root = new() { Documents = [new() { Id = "emulator" }] } },
                new() { Root = new() { Documents = [new() { Id = "a" }, new() { Id = "c" }] } },
            ],
        };
        var windows = new DocumentWindows(new DocumentArea());

        Assert.True(windows.Restore(saved, id => id == "emulator" ? new Document(id, id, "▣") { CanClose = false } : Doc(id)));

        Assert.Equal(["c"], windows.PopOuts.Single().ActiveRegion.Documents.Select(d => d.Id));
    }

    // S1, L2-L9
    [Fact]
    public void The_side_bars_and_the_panel_come_back_with_their_sizes_places_and_visibility()
    {
        var layout = new WindowLayout(1600, 900, 48);
        layout.SetVisible(LayoutPart.SecondarySideBar, true);
        layout.Drag(LayoutPart.PrimarySideBar, 300);
        layout.Drag(LayoutPart.Panel, 250);
        layout.PanelPosition = PanelPosition.Above;
        layout.PrimarySide = Side.Right;
        layout.MaximizePanel();
        var saved = layout.Save();

        var restored = new WindowLayout(1280, 700, 48);
        restored.Restore(saved);
        restored.Resize(1600, 900);

        Assert.Equal(saved, restored.Save());
        Assert.Equal(layout.Columns, restored.Columns);
        Assert.Equal(layout.Rows, restored.Rows);
    }

    // S1, P5, M4, M8
    [Fact]
    public void Panes_activities_and_panel_tabs_come_back_where_they_were_and_a_broken_arrangement_changes_nothing()
    {
        var (arrangement, explorer) = Arrangement();
        var bar = arrangement.Activities;
        var files = arrangement.All.Single(p => p.Id == "files");
        var watch = arrangement.All.Single(p => p.Id == "watch");
        arrangement.Drop(watch, new DropOnActivityBar());
        arrangement.Drop(files, new DropOnPanelTabRow(0));
        explorer.Panes.ToggleExpanded(explorer.Panes.Panes[0]);
        arrangement.Hide(arrangement.All.Single(p => p.Id == "ports"));
        bar.Click(explorer);
        var saved = arrangement.Save();

        var (restored, _) = Arrangement();
        Assert.True(restored.Restore(saved));
        Assert.Equal(Describe(saved), Describe(restored.Save()));
        Assert.True(restored.IsHidden(restored.All.Single(p => p.Id == "ports")));
        Assert.Equal("explorer", restored.Activities.Selected!.Id);
        Assert.Equal("files.moved", restored.Panel.Selected!.Id);

        // A pane named twice, or one the IDE does not have: nothing changes.
        var (unchanged, _) = Arrangement();
        var before = Describe(unchanged.Save());
        Assert.False(unchanged.Restore(saved with { SecondaryPanes = [new() { Id = "files" }] }));
        Assert.False(unchanged.Restore(saved with { SecondaryPanes = [new() { Id = "gone" }] }));
        Assert.Equal(before, Describe(unchanged.Save()));

        static string Describe(SavedPanes panes) => string.Join(" | ",
        [
            .. panes.Activities.Select(a => $"{a.Id}/{a.Name}: {Panes(a.Panes)}"),
            $"selected {panes.SelectedActivity}",
            $"secondary: {Panes(panes.SecondaryPanes)}",
            .. panes.PanelTabs.Select(t => $"{t.Id}/{t.Name}: {Panes(t.Panes)}"),
            $"selected {panes.SelectedPanelTab}",
        ]);

        static string Panes(IEnumerable<SavedPane> panes) =>
            string.Join(",", panes.Select(p => $"{p.Id}{(p.IsExpanded ? "" : "-")}@{p.Weight}"));
    }

    private static (PaneArrangement Arrangement, Activity Explorer) Arrangement()
    {
        var bar = new ActivityBarModel(new WindowLayout(1280, 700, 48));
        var explorer = new Activity("explorer", "Explorer", "Ex");
        var debug = new Activity("debug", "Debug", "Db");
        explorer.Panes.Add(new Pane("files", "Files"));
        explorer.Panes.Add(new Pane("open", "Open"));
        debug.Panes.Add(new Pane("watch", "Watch"));
        debug.Panes.Add(new Pane("stack", "Stack"));
        bar.Add(explorer);
        bar.Add(debug);
        var secondary = new PaneGroup();
        secondary.Add(new Pane("outline", "Outline"));
        var panel = new PanelModel();
        panel.Add(new PanelTab("output", null, [new Pane("output", "Output")]));
        panel.Add(new PanelTab("log", "Log", [new Pane("events", "Events"), new Pane("ports", "Ports")]));
        return (new PaneArrangement(bar, secondary, panel), explorer);
    }
}
