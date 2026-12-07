using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.LogicalTree;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Icons;
using Klive.Shell.Menus;
using Klive.Theming.Icons;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The activity bar and the side bars' panes (UI shell plan, step 11).</summary>
public class SideBarViewTests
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

    private static Point Center(Control control, Visual window) =>
        control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;

    private static void Click(MainWindow window, Control control)
    {
        var point = Center(control, window);
        window.MouseMove(point);
        window.MouseDown(point, MouseButton.Left);
        window.MouseUp(point, MouseButton.Left);
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static SideBarView Primary(MainWindow window) => window.GetControl<SideBarView>("PrimarySideBarView");

    private static ActivityBarView Bar(MainWindow window) => window.GetControl<ActivityBarView>("ActivityBarView");

    private static Activity Activity(MainWindow window, string id) => window.Activities.Activities.First(a => a.Id == id);

    private static Pane Pane(Activity activity, string id) => activity.Panes.Panes.First(p => p.Id == id);

    [AvaloniaFact]
    public void The_activity_bar_shows_the_current_Klive_IDEs_activities_with_the_first_selected()
    {
        var window = Open();

        Assert.Equal(
            ["Explorer", "Debug", "Machine Info", "Scripting", "Testing"],
            window.Activities.Activities.Select(a => a.Name));
        Assert.Contains("selected", Bar(window).ButtonOf(Activity(window, "explorer")).Classes);
        Assert.Same(Activity(window, "explorer").Panes, Primary(window).Panes.Group);
    }

    // P2
    [AvaloniaFact]
    public void Selecting_an_activity_swaps_the_side_bars_panes()
    {
        var window = Open();
        var debug = Activity(window, "debug");

        Click(window, Bar(window).ButtonOf(debug));

        Assert.Same(debug, window.Activities.Selected);
        Assert.Same(debug.Panes, Primary(window).Panes.Group);
        var breakpoints = Primary(window).Panes.HeaderOf(Pane(debug, "breakpoints"));
        Assert.True(breakpoints.IsVisible);
        Assert.True(breakpoints.Bounds.Height > 0);
        Assert.Contains("selected", Bar(window).ButtonOf(debug).Classes);
        Assert.DoesNotContain("selected", Bar(window).ButtonOf(Activity(window, "explorer")).Classes);
    }

    // P2: a pane's content lives in the model and comes back with its activity.
    [AvaloniaFact]
    public void Switching_back_to_an_activity_shows_its_panes_content_again()
    {
        var window = Open();
        var explorer = Activity(window, "explorer");
        var project = Pane(explorer, "kliveProject");
        var content = (Control)project.Content!;

        Click(window, Bar(window).ButtonOf(Activity(window, "debug")));
        Click(window, Bar(window).ButtonOf(explorer));
        Click(window, Bar(window).ButtonOf(Activity(window, "testing")));
        Click(window, Bar(window).ButtonOf(explorer));

        Assert.Same(explorer.Panes, Primary(window).Panes.Group);
        Assert.Same(content, ((ContentControl)Primary(window).Panes.BodyOf(project)).Content);
        Assert.True(content.IsEffectivelyVisible);
        Assert.True(content.Bounds.Height > 0);
    }

    // L8
    [AvaloniaFact]
    public void Clicking_the_shown_activitys_icon_hides_the_side_bar()
    {
        var window = Open();
        var explorer = Activity(window, "explorer");

        Click(window, Bar(window).ButtonOf(explorer));
        Assert.False(Primary(window).IsVisible);
        Assert.DoesNotContain("selected", Bar(window).ButtonOf(explorer).Classes);

        Click(window, Bar(window).ButtonOf(explorer));
        Assert.True(Primary(window).IsVisible);
    }

    // P2
    [AvaloniaFact]
    public void A_badge_shows_on_its_activity_and_follows_it()
    {
        var window = Open();
        var debug = Activity(window, "debug");
        var badge = Bar(window).BadgeOf(debug);
        Assert.True(badge.IsVisible);
        Assert.Equal("2", ((TextBlock)badge.Child!).Text);
        Assert.False(Bar(window).BadgeOf(Activity(window, "explorer")).IsVisible);

        var add = Pane(debug, "breakpoints").Commands.First(c => c.Name == "Add Breakpoint");
        add.Command.Execute(null);
        Assert.Equal("3", ((TextBlock)badge.Child!).Text);

        Pane(debug, "breakpoints").Commands.First(c => c.Name == "Remove All").Command.Execute(null);
        Assert.False(badge.IsVisible);
    }

    // P1, P4
    [AvaloniaFact]
    public void Clicking_a_header_collapses_its_pane_and_clicking_again_expands_it()
    {
        var window = Open();
        var explorer = Activity(window, "explorer");
        var project = Pane(explorer, "kliveProject");
        var panes = Primary(window).Panes;
        Assert.True(panes.BodyOf(project).IsVisible);

        Click(window, panes.HeaderOf(project));
        Assert.False(project.IsExpanded);
        Assert.False(panes.BodyOf(project).IsVisible);
        Assert.Equal(IconIds.PaneCollapsed, Chevron(panes.HeaderOf(project)));

        Click(window, panes.HeaderOf(project));
        Assert.True(project.IsExpanded);
        Assert.True(panes.BodyOf(project).IsVisible);
        Assert.Equal(IconIds.PaneExpanded, Chevron(panes.HeaderOf(project)));

        static string? Chevron(PaneHeader header) => header.GetLogicalDescendants().OfType<KliveIcon>().First().Icon;
    }

    // P4, K3
    [AvaloniaFact]
    public void A_panes_commands_show_while_the_mouse_is_over_its_header()
    {
        var window = Open();
        var header = Primary(window).Panes.HeaderOf(Pane(Activity(window, "explorer"), "kliveProject"));
        Assert.False(header.AreCommandsShown);

        window.MouseMove(Center(header, window));
        Assert.True(header.AreCommandsShown);
        var buttons = header.GetLogicalDescendants().OfType<Button>().ToList();
        Assert.Equal(["New File", "Refresh"], buttons.Select(b => (string?)ToolTip.GetTip(b)));

        window.MouseMove(new Point(800, 300));
        Assert.False(header.AreCommandsShown);
    }

    // P4: a command's button runs the command and leaves the pane as it is.
    [AvaloniaFact]
    public void Clicking_a_command_in_a_header_does_not_collapse_the_pane()
    {
        var window = Open();
        var debug = Activity(window, "debug");
        window.Activities.Click(debug);
        window.UpdateLayout();
        var breakpoints = Pane(debug, "breakpoints");
        var header = Primary(window).Panes.HeaderOf(breakpoints);
        window.MouseMove(Center(header, window));
        window.UpdateLayout();
        var add = header.GetLogicalDescendants().OfType<Button>().First();

        Click(window, add);

        Assert.True(breakpoints.IsExpanded);
        Assert.Equal(3, debug.Badge);
    }

    // P1, L4: expanded panes are stacked with splitters.
    [AvaloniaFact]
    public void Dragging_the_splitter_between_two_expanded_panes_trades_their_height()
    {
        var window = Open();
        var debug = Activity(window, "debug");
        window.Activities.Click(debug);
        window.UpdateLayout();
        var panes = Primary(window).Panes;
        var breakpoints = Pane(debug, "breakpoints");
        var callStack = Pane(debug, "callStack");
        var above = panes.BodyOf(breakpoints).Bounds.Height;
        var below = panes.BodyOf(callStack).Bounds.Height;
        var splitter = panes.SplitterBelow(breakpoints);
        Assert.True(splitter.IsVisible);
        Assert.False(panes.SplitterBelow(Pane(debug, "watch")).IsVisible);

        var start = Center(splitter, window);
        window.MouseDown(start, MouseButton.Left);
        window.MouseMove(start + new Vector(0, 20));
        window.MouseMove(start + new Vector(0, 50));
        window.MouseUp(start + new Vector(0, 50), MouseButton.Left);
        window.UpdateLayout();

        Assert.Equal(above + 50, panes.BodyOf(breakpoints).Bounds.Height);
        Assert.Equal(below - 50, panes.BodyOf(callStack).Bounds.Height);
    }

    // P2: the secondary side bar has no activity bar and always shows the same panes.
    [AvaloniaFact]
    public void The_secondary_side_bar_shows_its_fixed_panes()
    {
        var window = Open();
        window.WindowLayout.SetVisible(LayoutPart.SecondarySideBar, true);
        window.UpdateLayout();
        var secondary = window.GetControl<SideBarView>("SecondarySideBarView");

        Assert.Equal(["Outline", "Notes"], secondary.Group!.Panes.Select(p => p.Name));
        Assert.Same(secondary.Group, secondary.Panes.Group);
        Assert.True(secondary.Panes.HeaderOf(secondary.Group.Panes[1]).Bounds.Top > 0);
    }

    // L3: the selected activity's marker sits on the window's edge.
    [AvaloniaFact]
    public void The_activity_marker_moves_to_the_right_edge_with_the_activity_bar()
    {
        var window = Open();
        var button = Bar(window).ButtonOf(Activity(window, "explorer"));
        Assert.True(button.BorderThickness.Left > 0);

        window.WindowLayout.PrimarySide = Side.Right;
        window.UpdateLayout();

        Assert.Contains("right", button.Classes);
        Assert.Equal(0, button.BorderThickness.Left);
        Assert.True(button.BorderThickness.Right > 0);
    }
}
