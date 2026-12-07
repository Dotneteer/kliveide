using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Menus;
using Klive.Theming.Icons;
using Xunit;

namespace Klive.App.Tests;

/// <summary>Dragging panes and activity icons (UI shell plan, step 22): one drag per kind of target.</summary>
public class PaneDragTests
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
        for (var i = 0; i < 2; i++)
        {
            Dispatcher.UIThread.RunJobs();
            window.UpdateLayout();
        }
    }

    private static LayoutHost Host(MainWindow window) => window.GetControl<LayoutHost>("Layout");

    private static PaneGroupView Primary(MainWindow window) => window.GetControl<SideBarView>("PrimarySideBarView").Panes;

    private static PanelView Panel(MainWindow window) => window.GetControl<PanelView>("PanelView");

    private static ActivityBarView Bar(MainWindow window) => window.GetControl<ActivityBarView>("ActivityBarView");

    private static Pane PaneOf(MainWindow window, string id) => window.Arrangement.All.First(p => p.Id == id);

    private static Activity ActivityOf(MainWindow window, string id) => window.Activities.Activities.First(a => a.Id == id);

    private static Point In(Visual control, Visual window, double x, double y) =>
        control.TranslatePoint(new Point(control.Bounds.Width * x, control.Bounds.Height * y), window)!.Value;

    /// <summary>Presses <paramref name="source"/> and moves to <paramref name="to"/>, without letting go.</summary>
    private static void DragTo(MainWindow window, Visual source, Point to)
    {
        var from = In(source, window, 0.3, 0.5);
        window.MouseDown(from, MouseButton.Left);
        window.MouseMove(new Point(from.X + 10, from.Y + 10), RawInputModifiers.LeftMouseButton);
        window.MouseMove(to, RawInputModifiers.LeftMouseButton);
        Settle(window);
    }

    private static void Release(MainWindow window, Point at)
    {
        window.MouseUp(at, MouseButton.Left);
        Settle(window);
    }

    private static void Drop(MainWindow window, Visual source, Point to, bool highlighted = true, bool insert = true)
    {
        DragTo(window, source, to);
        var highlight = Host(window).DropHighlight;
        Assert.Equal(highlighted, highlight.IsVisible);
        if (highlighted)
        {
            Assert.Equal(insert, highlight.Classes.Contains("insert"));
        }

        Release(window, to);
        Assert.False(highlight.IsVisible);
        Assert.Null(Host(window).DraggedItem);
    }

    // M4: another place in the same side bar; the other side bar.
    [AvaloniaFact]
    public void A_pane_header_reorders_in_its_side_bar_and_moves_to_the_other_one()
    {
        var window = Open();
        var explorer = ActivityOf(window, "explorer");
        var project = PaneOf(window, "kliveProject");
        var openEditors = PaneOf(window, "openEditors");

        // Above Open Editors: the top of its header.
        Drop(window, Primary(window).HeaderOf(project), In(Primary(window).HeaderOf(openEditors), window, 0.5, 0.1));
        Assert.Equal([project, openEditors], explorer.Panes.Panes);
        Assert.True(project.IsExpanded);

        window.WindowLayout.SetVisible(LayoutPart.SecondarySideBar, true);
        Settle(window);
        var secondary = window.GetControl<SideBarView>("SecondarySideBarView").Panes;
        Drop(window, Primary(window).HeaderOf(openEditors), In(secondary, window, 0.5, 0.99));
        Assert.Equal(["outline", "notes", "openEditors"], secondary.Group!.Panes.Select(p => p.Id));
        Assert.Equal([project], explorer.Panes.Panes);
    }

    // M4, M7, M8: the activity bar's empty space, and an activity's icon.
    [AvaloniaFact]
    public void A_pane_header_makes_a_new_activity_or_joins_one()
    {
        var window = Open();
        var project = PaneOf(window, "kliveProject");
        Drop(window, Primary(window).HeaderOf(project), In(Bar(window), window, 0.5, 0.95), insert: false);
        var made = window.Activities.Activities[^1];
        Assert.Equal(("Klive Project", project.Icon), (made.Name, made.Icon));
        Assert.Same(made, window.Activities.Selected);
        Assert.Same(project, Primary(window).Group!.Panes.Single());
        // A pane with no icon of its own makes an activity that draws the fallback.
        var icon = Assert.IsType<KliveIcon>(((Panel)Bar(window).ButtonOf(made).Content!).Children[0]);
        Assert.Equal(KliveIcons.Fallback, icon.Drawing.Name);

        // Onto Debug's icon: it joins Debug, which is shown, and the made activity goes.
        var debug = ActivityOf(window, "debug");
        Drop(window, Primary(window).HeaderOf(project), In(Bar(window).ButtonOf(debug), window, 0.5, 0.5), insert: false);
        Assert.Same(project, debug.Panes.Panes[^1]);
        Assert.Same(debug, window.Activities.Selected);
        Assert.DoesNotContain(made, window.Activities.Activities);
    }

    // M4, M7: the panel's tab row; inside a panel tab; M6: a full tab refuses.
    [AvaloniaFact]
    public void A_pane_makes_a_new_panel_tab_or_joins_one_and_a_full_tab_refuses()
    {
        var window = Open();
        var project = PaneOf(window, "kliveProject");
        var output = window.Panel.Tabs[0];

        // Onto the tab row, before Output's tab.
        Drop(window, Primary(window).HeaderOf(project), In(Panel(window).ButtonOf(output), window, 0.1, 0.5));
        var made = window.Panel.Tabs[0];
        Assert.Equal("Klive Project", made.Name);
        Assert.Same(made, window.Panel.Selected);

        // Output's tab stands for its pane: dragged into the shown tab, it joins Klive Project.
        Drop(window, Panel(window).ButtonOf(output), In(Panel(window).ViewOf(made), window, 0.9, 0.5));
        Assert.Equal(["kliveProject", "output"], made.Panes.Select(p => p.Id));
        // Output is built in: it stays, empty, with a hint (M8).
        Assert.Contains(output, window.Panel.Tabs);
        Assert.Empty(output.Panes);
        Assert.True(Panel(window).ViewOf(output).EmptyHint.IsVisible);

        // Machine Log holds three panes: its body refuses Commands, and nothing moves.
        var log = window.Panel.Tabs.Single(t => t.Id == "machineLog");
        window.Panel.Select(log);
        Settle(window);
        var commands = window.Panel.Tabs.Single(t => t.Id == "commands");
        Drop(window, Panel(window).ButtonOf(commands), In(Panel(window).ViewOf(log), window, 0.5, 0.5), highlighted: false);
        Assert.Contains(commands, window.Panel.Tabs);
        Assert.Equal(3, log.Panes.Count);

        // A panel pane's header drags too: Events goes back to a side bar.
        var events = PaneOf(window, "events");
        Drop(window, Panel(window).ViewOf(log).HeaderOf(events), In(Primary(window), window, 0.5, 0.99));
        Assert.Same(events, Primary(window).Group!.Panes[^1]);

        // The empty Output tab takes a pane as a whole: Commands' tab dropped into its body.
        window.Panel.Select(output);
        Settle(window);
        Drop(window, Panel(window).ButtonOf(commands), In(Panel(window).ViewOf(output), window, 0.5, 0.5), insert: false);
        Assert.Equal(["commands"], output.Panes.Select(p => p.Id));
        Assert.False(Panel(window).ViewOf(output).EmptyHint.IsVisible);
        Assert.Contains(commands, window.Panel.Tabs);
    }

    // M3, M5: the main content area refuses a pane; P2: an activity's icon reorders.
    [AvaloniaFact]
    public void The_main_content_area_refuses_a_pane_and_activity_icons_reorder()
    {
        var window = Open();
        var project = PaneOf(window, "kliveProject");
        var documents = window.GetControl<DocumentAreaView>("DocumentAreaView");
        Drop(window, Primary(window).HeaderOf(project), In(documents, window, 0.5, 0.5), highlighted: false);
        Assert.Same(ActivityOf(window, "explorer"), window.Arrangement.PlaceOf(project));

        // Testing's icon, above Explorer's.
        var testing = ActivityOf(window, "testing");
        var explorer = ActivityOf(window, "explorer");
        Drop(window, Bar(window).ButtonOf(testing), In(Bar(window).ButtonOf(explorer), window, 0.5, 0.2));
        Assert.Equal(["testing", "explorer", "debug", "machineInfo", "scripting"], window.Activities.Activities.Select(a => a.Id));

        // A short move is a click: the header still collapses and expands.
        var header = Primary(window).HeaderOf(project);
        var at = In(header, window, 0.5, 0.5);
        window.MouseDown(at, MouseButton.Left);
        window.MouseMove(new Point(at.X + 2, at.Y), RawInputModifiers.LeftMouseButton);
        Release(window, new Point(at.X + 2, at.Y));
        Assert.False(project.IsExpanded);
    }

    // Panel tabs reorder along the tab row, and are not copied.
    [AvaloniaFact]
    public void A_panel_tab_dragged_along_the_tab_row_reorders_the_tabs()
    {
        var window = Open();
        var tabs = window.Panel.Tabs.ToList();
        var (output, commands, log) = (tabs[0], tabs[1], tabs[2]);

        // Output onto Commands' right half: after it, with a bar; still one Output with its pane.
        Drop(window, Panel(window).ButtonOf(output), In(Panel(window).ButtonOf(commands), window, 0.8, 0.5));
        Assert.Equal([commands, output, log], window.Panel.Tabs);
        Assert.Equal(["output"], output.Panes.Select(p => p.Id));

        // Machine Log, with three panes, onto Commands' left half: first.
        Drop(window, Panel(window).ButtonOf(log), In(Panel(window).ButtonOf(commands), window, 0.2, 0.5));
        Assert.Equal([log, commands, output], window.Panel.Tabs);

        // A tab of several panes stands for no pane: a side bar refuses it.
        Drop(window, Panel(window).ButtonOf(log), In(Primary(window), window, 0.5, 0.99), highlighted: false);
        Assert.Equal(3, log.Panes.Count);
        Assert.Equal([log, commands, output], window.Panel.Tabs);
    }
}
