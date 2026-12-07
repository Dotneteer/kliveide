using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Icons;
using Klive.Shell.Menus;
using Klive.Theming.Icons;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The panel's tabs (UI shell plan, step 12).</summary>
public class PanelViewTests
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

    private static PanelView View(MainWindow window) => window.GetControl<PanelView>("PanelView");

    private static PanelTab Tab(MainWindow window, string id) => window.Panel.Tabs.First(t => t.Id == id);

    private static Point Center(Control control, Visual window) =>
        control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;

    private static void Click(MainWindow window, Control control)
    {
        var point = Center(control, window);
        window.MouseDown(point, MouseButton.Left);
        window.MouseUp(point, MouseButton.Left);
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static IEnumerable<string?> Tips(IEnumerable<Button> buttons) => buttons.Select(b => (string?)ToolTip.GetTip(b));

    [AvaloniaFact]
    public void The_panel_shows_Output_Commands_and_a_tab_with_three_panes_with_Output_selected()
    {
        var window = Open();

        Assert.Equal(["Output", "Commands", "Machine Log"], window.Panel.Tabs.Select(t => t.Name));
        Assert.Equal([1, 1, 3], window.Panel.Tabs.Select(t => t.Panes.Count));
        Assert.Contains("selected", View(window).ButtonOf(Tab(window, "output")).Classes);
        Assert.True(View(window).ViewOf(Tab(window, "output")).IsVisible);
        Assert.False(View(window).ViewOf(Tab(window, "commands")).IsVisible);
    }

    // K4
    [AvaloniaFact]
    public void The_tab_row_shows_the_selected_single_panes_commands_and_changes_them_with_the_tab()
    {
        var window = Open();
        Assert.Equal(["Clear", "Scroll Lock"], Tips(View(window).TabRowCommandButtons));

        Click(window, View(window).ButtonOf(Tab(window, "commands")));

        Assert.Same(Tab(window, "commands"), window.Panel.Selected);
        Assert.Equal(["Clear History"], Tips(View(window).TabRowCommandButtons));
        Assert.True(View(window).TabRowCommandButtons[0].IsEffectivelyVisible);

        Click(window, View(window).ButtonOf(Tab(window, "machineLog")));
        Assert.Empty(View(window).TabRowCommandButtons);
    }

    // P4
    [AvaloniaFact]
    public void Panes_have_headers_with_their_commands_only_in_tabs_with_several_panes()
    {
        var window = Open();
        var output = Tab(window, "output");
        Assert.False(View(window).ViewOf(output).HeaderOf(output.Panes[0]).IsVisible);
        Assert.Equal(0, View(window).ViewOf(output).BodyOf(output.Panes[0]).Bounds.Top);

        var log = Tab(window, "machineLog");
        window.Panel.Select(log);
        window.UpdateLayout();
        var view = View(window).ViewOf(log);
        foreach (var pane in log.Panes)
        {
            var header = view.HeaderOf(pane);
            Assert.True(header.IsEffectivelyVisible);
            Assert.True(header.Bounds.Height > 0);
            // The commands are always shown in a panel pane's header, not only on hover.
            Assert.Equal(pane.Commands.Select(c => c.Name), Tips(header.GetVisualDescendants().OfType<Button>()));
        }
    }

    // P3
    [AvaloniaFact]
    public void The_three_panes_sit_side_by_side_and_a_splitter_between_them_trades_width()
    {
        var window = Open();
        var log = Tab(window, "machineLog");
        window.Panel.Select(log);
        window.UpdateLayout();
        var view = View(window).ViewOf(log);
        var bodies = log.Panes.Select(view.BodyOf).ToList();
        Assert.Equal(bodies[0].Bounds.Right, bodies[1].Bounds.Left);
        Assert.Equal(bodies[1].Bounds.Right, bodies[2].Bounds.Left);
        Assert.False(view.SplitterAfter(log.Panes[2]).IsVisible);
        var first = bodies[0].Bounds.Width;
        var second = bodies[1].Bounds.Width;

        var start = Center(view.SplitterAfter(log.Panes[0]), window);
        window.MouseDown(start, MouseButton.Left);
        window.MouseMove(start + new Vector(15, 0));
        window.MouseMove(start + new Vector(30, 0));
        window.MouseUp(start + new Vector(30, 0), MouseButton.Left);
        window.UpdateLayout();

        Assert.Equal(first + 30, bodies[0].Bounds.Width);
        Assert.Equal(second - 30, bodies[1].Bounds.Width);
    }

    // L9: the panel's own commands sit at the tab row's right end.
    [AvaloniaFact]
    public void The_panels_own_commands_sit_after_the_tabs_commands()
    {
        var window = Open();
        var maximize = window.GetControl<Button>("PanelMaximizeButton");
        var clear = View(window).TabRowCommandButtons[0];

        Assert.True(maximize.IsEffectivelyVisible);
        Assert.True(maximize.TranslatePoint(default, window)!.Value.X > clear.TranslatePoint(default, window)!.Value.X);
        Assert.Equal(IconIds.Maximize, Assert.IsType<KliveIcon>(maximize.Content).Icon);
    }
}
