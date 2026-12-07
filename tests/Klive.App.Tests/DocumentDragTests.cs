using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>Dragging document tabs (UI shell plan, step 21).</summary>
public class DocumentDragTests
{
    private static App App => (App)Application.Current!;

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        Settle(window);
        return window;
    }

    private static void Settle(MainWindow window)
    {
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static DocumentAreaView AreaView(MainWindow window) => window.GetControl<DocumentAreaView>("DocumentAreaView");

    private static Point Center(Visual control, Visual window) =>
        control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;

    private static Point In(Visual control, Visual window, double x, double y) =>
        control.TranslatePoint(new Point(control.Bounds.Width * x, control.Bounds.Height * y), window)!.Value;

    /// <summary>Presses <paramref name="document"/>'s tab and moves to <paramref name="to"/>, without letting go.</summary>
    private static void DragTo(MainWindow window, Document document, Point to)
    {
        var view = AreaView(window).ViewOf(window.Documents.RegionOf(document)!);
        var from = Center(view.TabOf(document), window);
        window.MouseDown(from, MouseButton.Left);
        window.MouseMove(new Point(from.X + 10, from.Y), RawInputModifiers.LeftMouseButton);
        window.MouseMove(to, RawInputModifiers.LeftMouseButton);
        Settle(window);
    }

    private static void Release(MainWindow window, Point at)
    {
        window.MouseUp(at, MouseButton.Left);
        Settle(window);
    }

    // M4, M5
    [AvaloniaFact]
    public void Dragging_a_tab_along_its_row_reorders_the_tabs()
    {
        var window = Open();
        var region = window.Documents.ActiveRegion;
        var view = AreaView(window).ViewOf(region);
        var memory = window.FakeDocuments.OpenMemory();
        Settle(window);
        var emulator = window.Emulator.Document;
        var welcome = region.Documents[1];

        // Onto the left half of the emulator's tab: before it.
        var to = In(view.TabOf(emulator), window, 0.25, 0.5);
        DragTo(window, memory, to);
        var highlight = AreaView(window).DropHighlight;
        Assert.True(highlight.IsVisible);
        Assert.Contains("insert", highlight.Classes);
        Assert.Same(memory, AreaView(window).DraggedDocument);
        Release(window, to);

        Assert.Equal([memory, emulator, welcome], region.Documents);
        Assert.False(highlight.IsVisible);
        Assert.Null(AreaView(window).DraggedDocument);
    }

    // M4, M5, C7
    [AvaloniaFact]
    public void Dragging_a_tab_onto_another_region_moves_it_and_onto_an_edge_makes_a_region()
    {
        var window = Open();
        var first = window.Documents.ActiveRegion;
        var memory = window.FakeDocuments.OpenMemory();
        var disassembly = window.FakeDocuments.OpenDisassembly();
        Settle(window);

        // The right edge of its own region: a new region on the right (Split Right).
        var firstView = AreaView(window).ViewOf(first);
        var edge = In(firstView.Body, window, 0.95, 0.5);
        DragTo(window, disassembly, edge);
        Assert.True(AreaView(window).DropHighlight.IsVisible);
        Assert.DoesNotContain("insert", AreaView(window).DropHighlight.Classes);
        Assert.Equal(firstView.Body.Bounds.Width / 2, AreaView(window).DropHighlight.Bounds.Width, precision: 0);
        Release(window, edge);
        var second = window.Documents.RegionOf(disassembly)!;
        Assert.NotSame(first, second);
        Assert.Equal([first, second], window.Documents.Regions);

        // The middle of the other region: Memory moves there and shows.
        var middle = Center(AreaView(window).ViewOf(second).Body, window);
        DragTo(window, memory, middle);
        Assert.True(AreaView(window).DropHighlight.IsVisible);
        Release(window, middle);
        Assert.Equal([disassembly, memory], second.Documents);
        Assert.Same(memory.Content, AreaView(window).ViewOf(second).Body.Content);
        Assert.Same(second, window.Documents.ActiveRegion);
    }

    // M5
    [AvaloniaFact]
    public void A_target_that_refuses_the_tab_shows_no_highlight_and_a_short_move_is_a_click()
    {
        var window = Open();
        var region = window.Documents.ActiveRegion;
        var welcome = window.Documents.ActiveDocument!;
        var before = region.Documents.ToList();

        // Its own region's middle refuses it.
        var middle = Center(AreaView(window).ViewOf(region).Body, window);
        DragTo(window, welcome, middle);
        Assert.Same(welcome, AreaView(window).DraggedDocument);
        Assert.False(AreaView(window).DropHighlight.IsVisible);
        Release(window, middle);
        Assert.Equal(before, region.Documents);
        Assert.Single(window.Documents.Regions);

        // A press that moves less than the threshold is a click: the tab is selected.
        var tab = AreaView(window).ViewOf(region).TabOf(window.Emulator.Document);
        var at = Center(tab, window);
        window.MouseDown(at, MouseButton.Left);
        window.MouseMove(new Point(at.X + 2, at.Y), RawInputModifiers.LeftMouseButton);
        Assert.Null(AreaView(window).DraggedDocument);
        Release(window, new Point(at.X + 2, at.Y));
        Assert.Same(window.Emulator.Document, region.Active);
        Assert.Equal(before, region.Documents);
    }
}
