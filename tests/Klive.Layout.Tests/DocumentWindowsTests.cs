using Xunit;

namespace Klive.Layout.Tests;

/// <summary>Pop-out windows (UI shell plan, W1-W3, C8's Pop Out, C10).</summary>
public class DocumentWindowsTests
{
    private static Document Doc(string id) => new(id, id, "·");

    private static (DocumentWindows Windows, Document A, Document B) TwoOpen()
    {
        var windows = new DocumentWindows(new DocumentArea());
        var a = windows.Main.Open(Doc("a"));
        var b = windows.Main.Open(Doc("b"));
        return (windows, a, b);
    }

    // W1
    [Fact]
    public void Pop_Out_moves_a_document_into_a_new_window_and_Move_to_Main_Window_brings_it_back()
    {
        var (windows, a, b) = TwoOpen();
        var popped = new List<DocumentArea>();
        var closed = new List<DocumentArea>();
        windows.PoppedOut += (_, area) => popped.Add(area);
        windows.Closed += (_, area) => closed.Add(area);

        var area = windows.PopOut(b)!;
        Assert.Equal([area], popped);
        Assert.Equal([area], windows.PopOuts);
        Assert.Equal([a], windows.Main.ActiveRegion.Documents);
        Assert.Equal([b], area.ActiveRegion.Documents);
        Assert.Same(area, windows.ActiveArea);
        Assert.Same(b, windows.ActiveDocument);
        Assert.Same(windows, area.Windows);
        Assert.Same(area, windows.AreaOf(b));
        Assert.True(windows.CanMoveToMain(b));
        Assert.False(windows.CanMoveToMain(a));

        // W3: the last document leaving the window closes it.
        windows.MoveToMain(b);
        Assert.Equal([area], closed);
        Assert.Empty(windows.PopOuts);
        Assert.Equal([a, b], windows.Main.ActiveRegion.Documents);
        Assert.Same(windows.Main, windows.ActiveArea);
        Assert.Same(b, windows.ActiveDocument);
    }

    // W1, C7
    [Fact]
    public void A_region_emptied_by_Pop_Out_disappears_and_a_document_alone_in_its_window_does_not_pop_out_again()
    {
        var (windows, a, b) = TwoOpen();
        windows.Main.Split(b, SplitSide.Right);
        Assert.Equal(2, windows.Main.Regions.Count);

        var area = windows.PopOut(b)!;
        Assert.Single(windows.Main.Regions);
        Assert.False(windows.CanPopOut(b));
        Assert.Null(windows.PopOut(b));

        // With a second document there, either can pop out into a window of its own.
        var c = area.Open(Doc("c"));
        Assert.True(windows.CanPopOut(c));
        Assert.NotNull(windows.PopOut(c));
        Assert.Equal(2, windows.PopOuts.Count);
        Assert.Same(a, windows.Main.ActiveDocument);
    }

    // W2
    [Fact]
    public void At_most_sixteen_pop_out_windows_are_open_at_once()
    {
        var windows = new DocumentWindows(new DocumentArea());
        for (var i = 0; i < DocumentWindows.MaximumPopOuts; i++)
        {
            Assert.NotNull(windows.PopOut(windows.Main.Open(Doc($"d{i}"))));
        }

        var last = windows.Main.Open(Doc("last"));
        Assert.False(windows.CanPopOut(last));
        Assert.Null(windows.PopOut(last));

        // One closing makes room again.
        windows.PopOuts[0].ActiveRegion.Close(windows.PopOuts[0].ActiveDocument!);
        Assert.Equal(DocumentWindows.MaximumPopOuts - 1, windows.PopOuts.Count);
        Assert.True(windows.CanPopOut(last));
    }

    private static Document Emulator() => new("emulator", "Emulator", "·") { CanClose = false };

    // EM2, EM3
    [Fact]
    public void The_emulator_pops_out_alone_and_goes_back_to_its_place_when_its_window_closes()
    {
        var windows = new DocumentWindows(new DocumentArea());
        var emulator = windows.Main.Open(Emulator());
        var a = windows.Main.Open(Doc("a"));
        var region = windows.Main.ActiveRegion;
        var events = new List<string>();
        windows.PoppedOutAlone += (_, d) => events.Add($"out {d.Id}");
        windows.AloneClosed += (_, d) => events.Add($"closed {d.Id} {windows.AreaOf(d) is null}");

        Assert.True(windows.CanPopOut(emulator));
        Assert.Null(windows.PopOut(emulator));
        Assert.Same(emulator, windows.Alone);
        Assert.Empty(windows.PopOuts);
        Assert.Equal(1, windows.PopOutCount);
        Assert.Null(windows.AreaOf(emulator));
        Assert.Equal([a], region.Documents);
        Assert.False(windows.CanPopOut(emulator));

        windows.Main.Open(Doc("b"));
        windows.PutBack();
        Assert.Null(windows.Alone);
        // Its place in the region it came from: the first tab. Its window let go of it first.
        Assert.Equal(["emulator", "a", "b"], region.Documents.Select(d => d.Id));
        Assert.Same(emulator, windows.Main.ActiveDocument);
        Assert.Equal(["out emulator", "closed emulator True"], events);
    }

    // EM2, C7
    [Fact]
    public void The_emulator_goes_back_into_the_active_region_when_its_own_is_gone()
    {
        var windows = new DocumentWindows(new DocumentArea());
        var emulator = windows.Main.Open(Emulator());
        var a = windows.Main.Open(Doc("a"));
        windows.Main.Split(a, SplitSide.Right);
        var right = windows.Main.ActiveRegion;

        // Alone in its region, the emulator leaves; the region goes.
        windows.PopOut(emulator);
        Assert.Equal([right], windows.Main.Regions);
        var b = windows.Main.Open(Doc("b"));

        windows.PutBack();
        Assert.Equal([a, b, emulator], right.Documents);
        Assert.Same(right, windows.Main.ActiveRegion);
    }

    // C3, EM9, W2
    [Fact]
    public void Opening_the_popped_out_emulator_brings_its_window_to_the_front_and_its_window_counts_toward_the_limit()
    {
        var windows = new DocumentWindows(new DocumentArea());
        var emulator = windows.Main.Open(Emulator());
        windows.PopOut(emulator);
        var fronted = new List<Document>();
        windows.AloneBroughtToFront += (_, d) => fronted.Add(d);

        Assert.Same(emulator, windows.Main.Open(emulator));
        Assert.Equal([emulator], fronted);
        Assert.Null(windows.AreaOf(emulator));

        for (var i = 0; i < DocumentWindows.MaximumPopOuts - 1; i++)
        {
            Assert.NotNull(windows.PopOut(windows.Main.Open(Doc($"d{i}"))));
        }

        Assert.False(windows.CanPopOut(windows.Main.Open(Doc("last"))));
    }

    // W3
    [Fact]
    public async Task Closing_a_pop_out_window_closes_its_documents_asking_first()
    {
        var (windows, _, b) = TwoOpen();
        var area = windows.PopOut(b)!;
        var c = area.Open(Doc("c"));
        var keep = true;
        c.ConfirmClose = () => Task.FromResult(!keep);

        // An answer that keeps a document open keeps the window open.
        Assert.False(await windows.CloseAsync(area));
        Assert.Equal([c], area.ActiveRegion.Documents);
        Assert.Equal([area], windows.PopOuts);

        keep = false;
        Assert.True(await windows.CloseAsync(area));
        Assert.Empty(windows.PopOuts);
        Assert.Null(windows.AreaOf(c));
    }

    // C10
    [Fact]
    public void Opening_a_document_open_in_another_window_brings_that_window_to_the_front()
    {
        var (windows, _, b) = TwoOpen();
        var area = windows.PopOut(b)!;
        windows.Activate(windows.Main);
        var fronted = new List<DocumentArea>();
        windows.BroughtToFront += (_, shown) => fronted.Add(shown);

        Assert.Same(b, windows.Main.Open(Doc("b")));
        Assert.Equal([area], fronted);
        Assert.Same(area, windows.ActiveArea);
        Assert.DoesNotContain(windows.Main.Regions, r => r.Documents.Any(d => d.Id == "b"));
        Assert.Contains(b, windows.Main.AllRegions.SelectMany(r => r.Documents));
    }

    // M4, W1
    [Fact]
    public void A_document_dropped_into_another_window_moves_there_and_its_pop_out_window_goes_when_emptied()
    {
        var (windows, a, b) = TwoOpen();
        var area = windows.PopOut(b)!;
        var c = windows.Main.Open(Doc("c"));
        var fronted = new List<DocumentArea>();
        windows.BroughtToFront += (_, shown) => fronted.Add(shown);

        // Onto the pop-out window's tab row, before b.
        var row = new DropOnTabRow(area.ActiveRegion, 0);
        Assert.True(windows.CanDrop(c, area, row));
        Assert.True(windows.Drop(c, area, row));
        Assert.Equal([c, b], area.ActiveRegion.Documents);
        Assert.Same(c, area.ActiveDocument);
        Assert.Same(area, windows.ActiveArea);
        Assert.Equal([area], fronted);
        Assert.Equal([a], windows.Main.ActiveRegion.Documents);

        // Onto an edge of the main window's region: a new region there.
        var edge = new DropOnEdge(windows.Main.ActiveRegion, SplitSide.Right);
        Assert.True(windows.Drop(c, windows.Main, edge));
        Assert.Equal(2, windows.Main.Regions.Count);
        Assert.Equal([c], windows.Main.Regions[1].Documents);
        Assert.Same(windows.Main.Regions[1], windows.Main.ActiveRegion);

        // The pop-out window's last document leaving closes it.
        Assert.True(windows.Drop(b, windows.Main, new DropOnRegion(windows.Main.Regions[0])));
        Assert.Empty(windows.PopOuts);
        Assert.Equal([a, b], windows.Main.Regions[0].Documents);
    }

    // C1, EM3, M5
    [Fact]
    public void A_drop_into_another_window_keeps_the_region_limit_and_the_emulator_stays_out_of_pop_out_windows()
    {
        var (windows, _, b) = TwoOpen();
        var emulator = windows.Main.Open(new Document("emulator", "Emulator", "·") { CanClose = false });
        var area = windows.PopOut(b)!;
        var target = area.ActiveRegion;
        Assert.False(windows.CanDrop(emulator, area, new DropOnRegion(target)));

        // Three regions across the pop-out window: no fourth.
        for (var i = 0; i < 2; i++)
        {
            Assert.True(windows.Drop(windows.Main.Open(Doc($"x{i}")), area, new DropOnEdge(area.Regions[^1], SplitSide.Right)));
        }

        var last = windows.Main.Open(Doc("last"));
        Assert.False(windows.CanDrop(last, area, new DropOnEdge(area.Regions[^1], SplitSide.Right)));
        Assert.False(windows.Drop(last, area, new DropOnEdge(area.Regions[^1], SplitSide.Right)));
        Assert.True(windows.CanDrop(last, area, new DropOnEdge(area.Regions[^1], SplitSide.Down)));
        Assert.Equal(3, area.Regions.Count);
        Assert.Same(windows.Main, windows.AreaOf(last));
    }
}
