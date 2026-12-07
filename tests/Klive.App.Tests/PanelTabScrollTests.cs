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

/// <summary>The panel's tab row when its tabs do not fit: it scrolls as a region's does (C4, M4).</summary>
public class PanelTabScrollTests
{
    private static App App => (App)Application.Current!;

    /// <summary>A window whose panel has more tabs than its row shows.</summary>
    private static (MainWindow Window, PanelView View) Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        for (var i = 0; i < 12; i++)
        {
            window.Panel.Add(new PanelTab($"extra{i}", $"Extra Tab {i}", [new Pane($"extraPane{i}", $"Extra Pane {i}")]));
        }

        window.Width = 1024;
        Settle(window);
        var view = window.GetControl<PanelView>("PanelView");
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

    private static Point Center(Visual control, Visual window) => In(control, window, 0.5);

    // C4
    [AvaloniaFact]
    public void The_scroll_bar_shows_while_the_mouse_is_over_the_row_and_the_wheel_scrolls_the_tabs()
    {
        var (window, view) = Open();
        var scroller = view.TabScroller;
        var bar = view.TabScrollBar;
        var farthest = scroller.Extent.Width - scroller.Viewport.Width;
        Assert.True(bar.IsVisible);
        Assert.Equal(farthest, bar.Maximum);

        window.MouseMove(Center(view.TabRow, window));
        Settle(window);
        Assert.Equal(1, bar.Opacity);
        window.MouseMove(Center(view.ViewOf(window.Panel.Selected!), window));
        Settle(window);
        Assert.Equal(0, bar.Opacity);

        ScrollTo(window, scroller, 0);
        var over = Center(scroller, window);
        window.MouseWheel(over, new Vector(0, -1));
        Assert.Equal(TabStrip.WheelStep, scroller.Offset.X);
        window.MouseWheel(over, new Vector(-100, 0));
        Assert.Equal(farthest, scroller.Offset.X);
        Assert.Equal(farthest, bar.Value);
    }

    // C4
    [AvaloniaFact]
    public void The_selected_tab_is_shown_whole()
    {
        var (window, view) = Open();
        var scroller = view.TabScroller;
        ScrollTo(window, scroller, 0);

        var last = window.Panel.Tabs[^1];
        window.Panel.Select(last);
        Settle(window);
        Assert.Equal(view.ButtonOf(last).Bounds.Right - scroller.Viewport.Width, scroller.Offset.X, precision: 3);

        window.Panel.Select(window.Panel.Tabs[0]);
        Settle(window);
        Assert.Equal(0, scroller.Offset.X);
    }

    // M4, M5
    [AvaloniaFact]
    public void A_tab_held_near_an_end_of_the_row_scrolls_it_and_drops_where_the_bar_shows()
    {
        var (window, view) = Open();
        var host = window.GetControl<LayoutHost>("Layout");
        var scroller = view.TabScroller;
        var farthest = scroller.Extent.Width - scroller.Viewport.Width;
        ScrollTo(window, scroller, 0);
        var first = window.Panel.Tabs[0];

        // Held at the row's right end, the row scrolls to its end.
        var from = In(view.ButtonOf(first), window, 0.4);
        var end = scroller.TranslatePoint(new Point(scroller.Bounds.Width - 2, scroller.Bounds.Height / 2), window)!.Value;
        window.MouseDown(from, MouseButton.Left);
        window.MouseMove(new Point(from.X + 10, from.Y), RawInputModifiers.LeftMouseButton);
        window.MouseMove(end, RawInputModifiers.LeftMouseButton);
        Assert.Same(first, host.DraggedItem);
        // The test takes the timer's steps: a headless timer may tick a few of them first.
        var steps = 0;
        while (host.AutoScroll())
        {
            steps++;
        }

        Assert.InRange(steps, 1, Math.Ceiling(farthest / TabStrip.AutoScrollStep));
        Assert.Equal(farthest, scroller.Offset.X, precision: 3);

        // In the middle of the row nothing scrolls.
        window.MouseMove(Center(scroller, window), RawInputModifiers.LeftMouseButton);
        Assert.False(host.AutoScroll());
        window.MouseMove(end, RawInputModifiers.LeftMouseButton);
        Settle(window);

        // The bar stays where the tabs show.
        var highlight = host.DropHighlight;
        Assert.True(highlight.IsVisible);
        Assert.Contains("insert", highlight.Classes);
        var shown = scroller.TranslatePoint(default, host)!.Value.X;
        Assert.InRange(highlight.Bounds.Left, shown, shown + scroller.Viewport.Width);

        window.MouseUp(end, MouseButton.Left);
        Settle(window);
        Assert.Same(first, window.Panel.Tabs[^1]);
        Assert.Null(host.DraggedItem);
    }
}
