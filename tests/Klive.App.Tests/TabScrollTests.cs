using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Layout.Views;
using Klive.Shell.Fakes;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>A tab row whose tabs do not fit: showing the active tab whole, and dragging along it (C4, M4).</summary>
public class TabScrollTests
{
    private static App App => (App)Application.Current!;

    /// <summary>A window whose one region has more tabs than its row shows.</summary>
    private static (MainWindow Window, RegionView View) Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        window.FakeDocuments.OpenMemory();
        window.FakeDocuments.OpenDisassembly();
        foreach (var name in FakeDocuments.Files)
        {
            window.FakeDocuments.OpenFile(name, temporary: false);
        }

        window.Width = 1024;
        Settle(window);
        var view = window.GetControl<DocumentAreaView>("DocumentAreaView").ViewOf(window.Documents.ActiveRegion);
        Assert.True(view.TabScroller.Extent.Width > view.TabScroller.Viewport.Width, "The tabs fit");
        return (window, view);
    }

    private static void Settle(MainWindow window)
    {
        for (var i = 0; i < 2; i++)
        {
            Dispatcher.UIThread.RunJobs();
            window.UpdateLayout();
        }
    }

    private static void ScrollTo(MainWindow window, ScrollViewer scroller, double x)
    {
        scroller.Offset = new Vector(x, 0);
        Settle(window);
        // Headless hit testing uses the last frame drawn.
        window.CaptureRenderedFrame()?.Dispose();
    }

    private static Point In(Visual control, Visual window, double x) =>
        control.TranslatePoint(new Point(control.Bounds.Width * x, control.Bounds.Height / 2), window)!.Value;

    private static Point Center(Visual control, Visual window) =>
        control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;

    private static void Click(MainWindow window, Point at)
    {
        window.MouseDown(at, MouseButton.Left);
        window.MouseUp(at, MouseButton.Left);
        Settle(window);
    }

    // C4
    [AvaloniaFact]
    public void A_tab_cut_at_either_end_is_shown_whole_when_it_becomes_active()
    {
        var (window, view) = Open();
        var scroller = view.TabScroller;
        var documents = window.Documents.ActiveRegion.Documents;

        // Cut at the left: it comes to the left end.
        var left = view.TabOf(documents[2]);
        ScrollTo(window, scroller, left.Bounds.Center.X);
        Click(window, In(left, window, 0.6));
        Assert.Same(documents[2], window.Documents.ActiveDocument);
        Assert.Equal(left.Bounds.Left, scroller.Offset.X);

        // Cut at the right: it comes to the right end.
        var right = view.TabOf(documents[4]);
        ScrollTo(window, scroller, right.Bounds.Center.X - scroller.Viewport.Width);
        Click(window, In(right, window, 0.25));
        Assert.Same(documents[4], window.Documents.ActiveDocument);
        Assert.Equal(right.Bounds.Right - scroller.Viewport.Width, scroller.Offset.X, precision: 3);

        // Out of sight, chosen from the document list: shown whole too.
        var first = view.TabOf(documents[0]);
        view.ListItems()[0].RaiseEvent(new Avalonia.Interactivity.RoutedEventArgs(MenuItem.ClickEvent));
        Settle(window);
        Assert.Equal(0, scroller.Offset.X);
        Assert.True(first.Bounds.Right <= scroller.Viewport.Width);
    }

    // M4, M5
    [AvaloniaFact]
    public void A_tab_held_near_an_end_of_its_row_scrolls_it_and_drops_where_the_bar_shows()
    {
        var (window, view) = Open();
        var area = window.GetControl<DocumentAreaView>("DocumentAreaView");
        var scroller = view.TabScroller;
        var region = window.Documents.ActiveRegion;
        var last = region.Documents[^1];
        var farthest = scroller.Extent.Width - scroller.Viewport.Width;
        ScrollTo(window, scroller, farthest);

        // Held at the row's left end, the row scrolls to its start.
        var from = In(view.TabOf(last), window, 0.4);
        var end = scroller.TranslatePoint(new Point(2, scroller.Bounds.Height / 2), window)!.Value;
        window.MouseDown(from, MouseButton.Left);
        window.MouseMove(new Point(from.X - 10, from.Y), RawInputModifiers.LeftMouseButton);
        window.MouseMove(end, RawInputModifiers.LeftMouseButton);
        Assert.Same(last, area.DraggedDocument);
        // The test takes the timer's steps: a headless timer ticks only now and then, when it does
        // at all, so it may take a step or two of them first.
        var steps = 0;
        while (area.AutoScroll())
        {
            steps++;
        }

        Assert.InRange(steps, 1, Math.Ceiling(farthest / DocumentAreaView.AutoScrollStep));
        Assert.Equal(0, scroller.Offset.X);

        // In the middle of the row nothing scrolls.
        window.MouseMove(Center(scroller, window), RawInputModifiers.LeftMouseButton);
        Assert.False(area.AutoScroll());
        window.MouseMove(end, RawInputModifiers.LeftMouseButton);
        Settle(window);

        // The bar stays where the tabs show, before the first tab.
        var highlight = area.DropHighlight;
        Assert.True(highlight.IsVisible);
        Assert.Contains("insert", highlight.Classes);
        var shown = scroller.TranslatePoint(default, area)!.Value.X;
        Assert.InRange(highlight.Bounds.Left, shown, shown + scroller.Viewport.Width);

        window.MouseUp(end, MouseButton.Left);
        Settle(window);
        Assert.Same(last, region.Documents[0]);
        Assert.Null(area.DraggedDocument);
        Assert.Equal(0, scroller.Offset.X);
    }

    // C4
    [AvaloniaFact]
    public void The_scroll_bar_is_there_only_while_the_tabs_do_not_fit_and_shows_while_the_mouse_is_over_the_row()
    {
        var (window, view) = Open();
        var scroller = view.TabScroller;
        var bar = view.TabScrollBar;
        Assert.True(bar.IsVisible);
        Assert.Equal(scroller.Extent.Width - scroller.Viewport.Width, bar.Maximum);
        Assert.Equal(scroller.Viewport.Width, bar.ViewportSize);

        // Shown while the mouse is over the row.
        Assert.Equal(0, bar.Opacity);
        window.MouseMove(Center(view.TabRow, window));
        Settle(window);
        Assert.Equal(1, bar.Opacity);
        window.MouseMove(Center(view.Body, window));
        Settle(window);
        Assert.Equal(0, bar.Opacity);

        // The bar and the tabs follow each other.
        bar.Value = 100;
        Assert.Equal(100, scroller.Offset.X);
        ScrollTo(window, scroller, 40);
        Assert.Equal(40, bar.Value);

        // Once the tabs fit, there is no bar.
        window.Width = 4000;
        Settle(window);
        Assert.False(bar.IsVisible);
    }

    // C4
    [AvaloniaFact]
    public void The_mouse_wheel_scrolls_the_tabs_sideways()
    {
        var (window, view) = Open();
        var scroller = view.TabScroller;
        var farthest = scroller.Extent.Width - scroller.Viewport.Width;
        var over = Center(scroller, window);
        ScrollTo(window, scroller, 0);

        // A wheel turned toward the user scrolls right, one either way.
        window.MouseWheel(over, new Vector(0, -1));
        Assert.Equal(RegionView.WheelStep, scroller.Offset.X);
        window.MouseWheel(over, new Vector(0, 1));
        Assert.Equal(0, scroller.Offset.X);

        // A sideways swipe scrolls too, and the row stops at its ends.
        window.MouseWheel(over, new Vector(-100, 1));
        Assert.Equal(farthest, scroller.Offset.X);
        window.MouseWheel(over, new Vector(0, 100));
        Assert.Equal(0, scroller.Offset.X);
    }
}
