using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.LogicalTree;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Fakes;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The main content area's region and its fake documents (UI shell plan, step 14).</summary>
public class DocumentViewTests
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

    private static RegionView Region(MainWindow window) =>
        window.GetControl<DocumentAreaView>("DocumentAreaView").ViewOf(window.Documents.ActiveRegion);

    private static Button TreeRow(MainWindow window, string name) =>
        window.GetLogicalDescendants().OfType<Button>().Single(b => b.Classes.Contains("treeItem") && (string?)b.Content == name);

    private static Point Center(Control control, Visual window) =>
        control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;

    private static void Click(MainWindow window, Control control, int times = 1)
    {
        var point = Center(control, window);
        for (var i = 0; i < times; i++)
        {
            window.MouseDown(point, MouseButton.Left);
            window.MouseUp(point, MouseButton.Left);
        }

        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static IEnumerable<string?> Tips(IEnumerable<Button> buttons) => buttons.Select(b => (string?)ToolTip.GetTip(b));

    // C4, C6
    [AvaloniaFact]
    public void The_Welcome_document_opens_in_the_active_region_with_its_icon_name_and_close_button()
    {
        var window = Open();
        var welcome = window.Documents.ActiveDocument!;

        Assert.Equal("Welcome", welcome.Name);
        Assert.Contains("active", Region(window).Classes);
        var tab = Region(window).TabOf(welcome);
        Assert.Contains("selected", tab.Classes);
        Assert.DoesNotContain("temporary", tab.Classes);
        Assert.True(Region(window).CloseButtonOf(welcome).IsEffectivelyVisible);
        Assert.False(Region(window).UnsavedMarkerOf(welcome).IsVisible);
        Assert.Same(welcome.Content, Region(window).Body.Content);
    }

    // C5
    [AvaloniaFact]
    public void A_click_in_the_project_tree_opens_a_temporary_tab_and_the_next_click_replaces_it()
    {
        var window = Open();

        Click(window, TreeRow(window, "main.kz80.asm"));
        var main = window.Documents.ActiveDocument!;
        Assert.Equal("main.kz80.asm", main.Name);
        Assert.Contains("temporary", Region(window).TabOf(main).Classes);

        Click(window, TreeRow(window, "screen.kz80.asm"));

        Assert.Equal(["Emulator", "Welcome", "screen.kz80.asm"], window.Documents.ActiveRegion.Documents.Select(d => d.Name));
        Assert.Contains("temporary", Region(window).TabOf(window.Documents.ActiveDocument!).Classes);
    }

    // C5
    [AvaloniaFact]
    public void Double_clicking_a_file_or_its_tab_makes_the_tab_permanent()
    {
        var window = Open();

        Click(window, TreeRow(window, "main.kz80.asm"), times: 2);
        var main = window.Documents.ActiveDocument!;
        Assert.False(main.IsTemporary);
        Assert.DoesNotContain("temporary", Region(window).TabOf(main).Classes);

        Click(window, TreeRow(window, "build.ksx"));
        var build = window.Documents.ActiveDocument!;
        Assert.True(build.IsTemporary);
        Click(window, Region(window).TabOf(build), times: 2);
        Assert.False(build.IsTemporary);
    }

    // C4, C5, K4
    [AvaloniaFact]
    public void The_tab_row_shows_the_active_documents_commands_and_a_change_shows_the_unsaved_marker()
    {
        var window = Open();
        Click(window, TreeRow(window, "main.kz80.asm"));
        var main = window.Documents.ActiveDocument!;
        Assert.Equal(["Make a Change", "Save"], Tips(Region(window).TabRowCommandButtons));

        Click(window, Region(window).TabRowCommandButtons[0]);

        Assert.True(Region(window).UnsavedMarkerOf(main).IsEffectivelyVisible);
        Assert.DoesNotContain("temporary", Region(window).TabOf(main).Classes);

        Click(window, Region(window).TabRowCommandButtons[1]);
        Assert.False(Region(window).UnsavedMarkerOf(main).IsVisible);

        Click(window, Region(window).CloseButtonOf(main));
        Assert.Equal(["Emulator", "Welcome"], window.Documents.ActiveRegion.Documents.Select(d => d.Name));
        Assert.Empty(Region(window).TabRowCommandButtons);
    }

    // C10, K4
    [AvaloniaFact]
    public void Z80_CPUs_commands_open_the_viewers_and_an_open_viewer_comes_to_the_front()
    {
        var window = Open();
        var z80 = window.Arrangement.All.First(p => p.Id == "z80Cpu");
        var showMemory = z80.Commands.First(c => c.Name == "Show Memory").Command;
        var showDisassembly = z80.Commands.First(c => c.Name == "Show Disassembly").Command;

        showMemory.Execute(null);
        showDisassembly.Execute(null);
        window.UpdateLayout();
        Assert.Equal(["Emulator", "Welcome", "Memory", "Disassembly"], window.Documents.ActiveRegion.Documents.Select(d => d.Name));
        Assert.Equal(["Refresh"], Tips(Region(window).TabRowCommandButtons));

        showMemory.Execute(null);
        window.UpdateLayout();

        Assert.Equal(4, window.Documents.ActiveRegion.Documents.Count);
        Assert.Equal("Memory", window.Documents.ActiveDocument!.Name);
        Assert.Equal(["Refresh", "Go to Address"], Tips(Region(window).TabRowCommandButtons));
    }

    // C4
    [AvaloniaFact]
    public void Tabs_that_do_not_fit_scroll_and_the_list_shows_every_document()
    {
        var window = Open();
        var documents = window.FakeDocuments;
        documents.OpenMemory();
        documents.OpenDisassembly();
        foreach (var name in FakeDocuments.Files)
        {
            documents.OpenFile(name, temporary: false);
        }

        window.Width = 1024;
        Dispatcher.UIThread.RunJobs();
        window.WindowLayout.SetVisible(LayoutPart.SecondarySideBar, true);
        window.UpdateLayout();
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();

        var scroller = Region(window).TabScroller;
        Assert.True(scroller.Extent.Width > scroller.Viewport.Width);
        // The active tab, the last one, is scrolled into view.
        Assert.True(scroller.Offset.X > 0);

        Click(window, Region(window).DocumentListButton);
        var items = Region(window).ListItems();
        Assert.Equal(["Emulator", "Welcome", "Memory", "Disassembly", .. FakeDocuments.Files], items.Select(i => (string?)i.Header));
        Assert.True(items[^1].IsChecked);

        items[1].RaiseEvent(new Avalonia.Interactivity.RoutedEventArgs(MenuItem.ClickEvent));
        window.UpdateLayout();
        Assert.Equal("Welcome", window.Documents.ActiveDocument!.Name);
    }
}
