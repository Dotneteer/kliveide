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

/// <summary>Splitting the main content area into regions (UI shell plan, step 16).</summary>
public class RegionSplitTests
{
    private static App App => (App)Application.Current!;

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        window.UpdateLayout();
        return window;
    }

    private static DocumentAreaView AreaView(MainWindow window) => window.GetControl<DocumentAreaView>("DocumentAreaView");

    private static RegionView ViewOf(MainWindow window, Document document) =>
        AreaView(window).ViewOf(window.Documents.RegionOf(document)!);

    private static Point Center(Control control, Visual window) =>
        control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;

    private static void Settle(MainWindow window)
    {
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    /// <summary>Right-clicks <paramref name="document"/>'s tab and gives the items of its menu.</summary>
    private static List<MenuItem> TabMenu(MainWindow window, Document document)
    {
        var tab = ViewOf(window, document).TabOf(document);
        var point = Center(tab, window);
        window.MouseDown(point, MouseButton.Right);
        window.MouseUp(point, MouseButton.Right);
        Dispatcher.UIThread.RunJobs();
        var menu = tab.ContextMenu!;
        Assert.True(menu.IsOpen);
        var items = menu.Items.OfType<MenuItem>().ToList();
        menu.Close();
        return items;
    }

    private static void Choose(MainWindow window, List<MenuItem> items, string header)
    {
        var item = items.Single(i => (string?)i.Header == header);
        Assert.True(item.IsEnabled);
        item.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        Settle(window);
    }

    // C8
    [AvaloniaFact]
    public void A_tabs_menu_splits_only_when_the_region_keeps_another_document()
    {
        var window = Open();
        var welcome = window.Documents.ActiveDocument!;

        var items = TabMenu(window, welcome);
        Assert.Equal(["Split Left", "Split Right", "Split Up", "Split Down"], items.Select(i => (string?)i.Header));
        Assert.All(items, item => Assert.False(item.IsEnabled));

        window.FakeDocuments.OpenMemory();
        Settle(window);
        Assert.All(TabMenu(window, welcome), item => Assert.True(item.IsEnabled));
    }

    // C1, C6, C8
    [AvaloniaFact]
    public void Split_Right_moves_the_document_into_a_new_active_region_beside_it()
    {
        var window = Open();
        var welcome = window.Documents.ActiveDocument!;
        var memory = window.FakeDocuments.OpenMemory();
        Settle(window);

        Choose(window, TabMenu(window, memory), "Split Right");

        var left = ViewOf(window, welcome);
        var right = ViewOf(window, memory);
        Assert.NotSame(left, right);
        Assert.Equal(left.Bounds.Right, right.Bounds.Left, precision: 0);
        Assert.Equal(left.Bounds.Top, right.Bounds.Top);
        Assert.Contains("active", right.Classes);
        Assert.DoesNotContain("active", left.Classes);
        // The content moved with its document.
        Assert.Same(memory.Content, right.Body.Content);
        Assert.Same(welcome.Content, left.Body.Content);
        Assert.Single(AreaView(window).Splitters);
    }

    // C6
    [AvaloniaFact]
    public void A_click_in_a_region_makes_it_active()
    {
        var window = Open();
        var welcome = window.Documents.ActiveDocument!;
        var memory = window.FakeDocuments.OpenMemory();
        window.Documents.Split(memory, SplitSide.Down);
        Settle(window);
        Assert.Same(window.Documents.RegionOf(memory), window.Documents.ActiveRegion);

        var point = Center(ViewOf(window, welcome).Body, window);
        window.MouseDown(point, MouseButton.Left);
        window.MouseUp(point, MouseButton.Left);
        Settle(window);

        Assert.Same(window.Documents.RegionOf(welcome), window.Documents.ActiveRegion);
        Assert.Contains("active", ViewOf(window, welcome).Classes);
    }

    // C7
    [AvaloniaFact]
    public void Closing_a_regions_last_document_removes_it_and_its_neighbor_takes_the_space()
    {
        var window = Open();
        var welcome = window.Documents.ActiveDocument!;
        var memory = window.FakeDocuments.OpenMemory();
        window.Documents.Split(memory, SplitSide.Right);
        Settle(window);
        var region = ViewOf(window, memory);
        var width = AreaView(window).Bounds.Width;

        var close = region.CloseButtonOf(memory);
        var point = Center(close, window);
        window.MouseDown(point, MouseButton.Left);
        window.MouseUp(point, MouseButton.Left);
        Settle(window);

        Assert.Single(window.Documents.Regions);
        Assert.Null(region.Parent);
        Assert.Equal(width, ViewOf(window, welcome).Bounds.Width);
        Assert.Empty(AreaView(window).Splitters);
    }

    // C1, L4
    [AvaloniaFact]
    public void Dragging_the_splitter_between_regions_resizes_them()
    {
        var window = Open();
        var welcome = window.Documents.ActiveDocument!;
        var memory = window.FakeDocuments.OpenMemory();
        window.Documents.Split(memory, SplitSide.Right);
        Settle(window);
        var before = ViewOf(window, welcome).Bounds.Width;
        var splitter = AreaView(window).Splitters[0];

        var start = Center(splitter, window);
        window.MouseDown(start, MouseButton.Left);
        window.MouseMove(start + new Point(-80, 0));
        window.MouseUp(start + new Point(-80, 0), MouseButton.Left);
        Settle(window);

        Assert.Equal(before - 80, ViewOf(window, welcome).Bounds.Width);
        Assert.Equal(ViewOf(window, welcome).Bounds.Right, ViewOf(window, memory).Bounds.Left);
    }
}
