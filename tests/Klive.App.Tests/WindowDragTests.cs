using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>Dragging tabs between the main window and a pop-out window (UI shell plan, step 24).</summary>
public class WindowDragTests
{
    private static App App => (App)Application.Current!;

    /// <summary>The main window with Memory popped out, its window placed beside the main one.</summary>
    private static (MainWindow Window, PopOutWindow PopOut, Document Memory) Open(bool beside = true)
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Position = new PixelPoint(0, 0);
        window.Show();
        var memory = window.FakeDocuments.OpenMemory();
        Settle(window);
        RegionView.TabMenuItems(window.Documents, memory).OfType<MenuItem>().Single(i => (string?)i.Header == "Pop Out")
            .RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        var popOut = App.PopOutWindows.Single(w => w.Windows == window.DocumentWindows);
        if (beside)
        {
            popOut.Position = new PixelPoint((int)window.Width + 100, 0);
        }

        Settle(window);
        Settle(popOut);
        return (window, popOut, memory);
    }

    private static void Settle(Window window)
    {
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static Point Center(Visual control, Visual window) =>
        control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;

    // A point of the other window in this window's coordinates, as a captured pointer reports it.
    private static Point Across(Window from, Window to, Point point) =>
        from.PointToClient(to.PointToScreen(point));

    private static RegionView ViewOf(DocumentAreaView view, DocumentArea area) => view.ViewOf(area.ActiveRegion);

    // M4, W1
    [AvaloniaFact]
    public void A_tab_dragged_from_the_main_window_onto_a_pop_out_windows_tab_row_moves_there()
    {
        var (window, popOut, memory) = Open();
        var welcome = window.Documents.ActiveDocument!;
        var from = Center(ViewOf(window.DocumentAreaView, window.Documents).TabOf(welcome), window);
        var onRow = Center(ViewOf(popOut.DocumentAreaView, popOut.Area).TabOf(memory), popOut);
        // The left half of Memory's tab: before it.
        onRow = onRow.WithX(onRow.X - 10);
        var to = Across(window, popOut, onRow);
        Assert.True(to.X > window.Bounds.Width, "The pop-out window overlaps the main window");

        window.MouseDown(from, MouseButton.Left);
        window.MouseMove(new Point(from.X + 10, from.Y), RawInputModifiers.LeftMouseButton);
        window.MouseMove(to, RawInputModifiers.LeftMouseButton);
        Settle(window);
        Settle(popOut);

        // The highlight shows in the pop-out window, not in the main one (M5).
        Assert.True(popOut.DocumentAreaView.DropHighlight.IsVisible);
        Assert.Contains("insert", popOut.DocumentAreaView.DropHighlight.Classes);
        Assert.False(window.DocumentAreaView.DropHighlight.IsVisible);

        window.MouseUp(to, MouseButton.Left);
        Settle(window);
        Settle(popOut);
        Assert.False(popOut.DocumentAreaView.DropHighlight.IsVisible);
        Assert.Equal([welcome, memory], popOut.Area.ActiveRegion.Documents);
        Assert.Same(welcome, popOut.Area.ActiveDocument);
        Assert.DoesNotContain(welcome, window.Documents.ActiveRegion.Documents);
        Assert.Same(App.ActiveWindow, popOut);
        Assert.Equal("Welcome", popOut.Title);
    }

    // M4, W1, W3
    [AvaloniaFact]
    public void A_tab_dragged_from_a_pop_out_window_into_the_main_window_moves_back_and_the_emptied_window_closes()
    {
        var (window, popOut, memory) = Open();
        var mainRegion = window.DocumentAreaView.ViewOf(window.Documents.ActiveRegion);
        var from = Center(ViewOf(popOut.DocumentAreaView, popOut.Area).TabOf(memory), popOut);
        // The middle of the main window's region: at the end of its tabs.
        var to = Across(popOut, window, Center(mainRegion.Body, window));
        Assert.True(to.X < 0, "The pop-out window overlaps the main window");

        popOut.MouseDown(from, MouseButton.Left);
        popOut.MouseMove(new Point(from.X + 10, from.Y), RawInputModifiers.LeftMouseButton);
        popOut.MouseMove(to, RawInputModifiers.LeftMouseButton);
        Settle(popOut);
        Settle(window);
        Assert.True(window.DocumentAreaView.DropHighlight.IsVisible);
        Assert.DoesNotContain("insert", window.DocumentAreaView.DropHighlight.Classes);

        popOut.MouseUp(to, MouseButton.Left);
        Settle(window);
        Assert.Same(memory, window.Documents.ActiveRegion.Documents[^1]);
        Assert.Same(memory, window.Documents.ActiveDocument);
        Assert.False(popOut.IsVisible);
        Assert.DoesNotContain(popOut, App.PopOutWindows);
        Assert.Same(window, App.ActiveWindow);
    }

    // M4, W1
    [AvaloniaFact]
    public void Where_a_pop_out_window_lies_over_the_main_window_a_tab_lands_in_the_pop_out_window()
    {
        var (window, popOut, memory) = Open(beside: false);
        popOut.Position = new PixelPoint(100, 100);
        Settle(popOut);
        var welcome = window.Documents.ActiveDocument!;
        var from = Center(ViewOf(window.DocumentAreaView, window.Documents).TabOf(welcome), window);
        var to = Across(window, popOut, Center(ViewOf(popOut.DocumentAreaView, popOut.Area).Body, popOut));
        Assert.True(new Rect(window.DocumentAreaView.Bounds.Size).Contains(window.TranslatePoint(to, window.DocumentAreaView)!.Value), "Not over the main window");

        window.MouseDown(from, MouseButton.Left);
        window.MouseMove(new Point(from.X + 10, from.Y), RawInputModifiers.LeftMouseButton);
        window.MouseMove(to, RawInputModifiers.LeftMouseButton);
        window.MouseUp(to, MouseButton.Left);
        Settle(window);
        Settle(popOut);
        Assert.Equal([memory, welcome], popOut.Area.ActiveRegion.Documents);
        popOut.Close();
        Settle(window);
    }
}
