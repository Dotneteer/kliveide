using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>Hiding panes, bringing them back and Reset Layout (UI shell plan, step 13).</summary>
public class PaneMenuTests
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

    private static Pane Pane(MainWindow window, string id) => window.Arrangement.All.First(p => p.Id == id);

    private static SideBarView Primary(MainWindow window) => window.GetControl<SideBarView>("PrimarySideBarView");

    private static PanelView Panel(MainWindow window) => window.GetControl<PanelView>("PanelView");

    private static ActivityBarView Bar(MainWindow window) => window.GetControl<ActivityBarView>("ActivityBarView");

    /// <summary>Right-clicks <paramref name="control"/> and gives the items of the menu that opens.</summary>
    private static List<Control> RightClick(MainWindow window, Control control)
    {
        var point = control.TranslatePoint(new Point(control.Bounds.Width / 2, control.Bounds.Height / 2), window)!.Value;
        window.MouseDown(point, MouseButton.Right);
        window.MouseUp(point, MouseButton.Right);
        Dispatcher.UIThread.RunJobs();
        var menu = control.ContextMenu!;
        Assert.True(menu.IsOpen);
        var items = menu.Items.OfType<Control>().ToList();
        menu.Close();
        return items;
    }

    private static void Choose(MainWindow window, IEnumerable<Control> items, string header)
    {
        items.OfType<MenuItem>().Single(i => (string?)i.Header == header).Command!.Execute(null);
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    // P5
    [AvaloniaFact]
    public void A_pane_headers_menu_hides_the_pane_and_lists_every_pane_checked_while_shown()
    {
        var window = Open();
        var callStack = Pane(window, "callStack");
        window.Activities.Click(window.Activities.Activities.First(a => a.Id == "debug"));
        window.UpdateLayout();

        var items = RightClick(window, Primary(window).Panes.HeaderOf(callStack));
        Assert.Equal("Hide Call Stack", ((MenuItem)items[0]).Header);
        Assert.Equal(window.Arrangement.All.Count, items.OfType<MenuItem>().Count(i => i.ToggleType == MenuItemToggleType.CheckBox));

        Choose(window, items, "Hide Call Stack");

        Assert.True(window.Arrangement.IsHidden(callStack));
        Assert.DoesNotContain(callStack, window.Activities.Selected!.Panes.Panes);
        var list = RightClick(window, Bar(window));
        Assert.False(list.OfType<MenuItem>().Single(i => (string?)i.Header == "Call Stack").IsChecked);
        Assert.True(list.OfType<MenuItem>().Single(i => (string?)i.Header == "Breakpoints").IsChecked);
    }

    // P5, M8
    [AvaloniaFact]
    public void Hiding_an_activitys_last_pane_leaves_it_empty_and_the_pane_list_brings_the_pane_back()
    {
        var window = Open();
        var scripting = window.Activities.Activities.First(a => a.Id == "scripting");
        window.Activities.Click(scripting);

        Choose(window, RightClick(window, Bar(window)), "Script History");

        // Scripting stays, its side bar empty with a hint.
        Assert.Contains(scripting, window.Activities.Activities);
        Assert.Empty(scripting.Panes.Panes);
        Assert.True(Primary(window).Panes.EmptyHint.IsVisible);

        Choose(window, RightClick(window, Primary(window).TitleRow), "Script History");

        Assert.Equal(["scriptHistory"], scripting.Panes.Panes.Select(p => p.Id));
        Assert.False(Primary(window).Panes.EmptyHint.IsVisible);
        Assert.Equal(3, window.Activities.Activities.ToList().IndexOf(scripting));
    }

    // P4, P5, M8
    [AvaloniaFact]
    public void A_single_pane_tab_hides_its_pane_stays_empty_and_shows_the_same_content_again()
    {
        var window = Open();
        var output = window.Panel.Tabs.First(t => t.Id == "output");

        Choose(window, RightClick(window, Panel(window).ButtonOf(output)), "Hide Output");

        // The built-in tab stays, empty, with a hint (M8).
        window.UpdateLayout();
        Assert.Contains(output, window.Panel.Tabs);
        Assert.Empty(output.Panes);
        Assert.True(Panel(window).ViewOf(output).EmptyHint.IsVisible);

        Choose(window, RightClick(window, Panel(window).TabRow), "Output");
        window.Panel.Select(output);
        window.UpdateLayout();

        // The content is the model's: the pane's new body can show it only if the old one let it go.
        Assert.Same(Pane(window, "output").Content, Panel(window).ViewOf(output).BodyOf(Pane(window, "output")).Content);
        Assert.False(Panel(window).ViewOf(output).EmptyHint.IsVisible);
        Assert.Equal(["Output", "Commands", "Machine Log"], Panel(window).TabRow.TabNames());
    }

    // P5, P6
    [AvaloniaFact]
    public void View_Reset_Layout_puts_every_pane_back_and_shows_the_hidden_ones()
    {
        var window = Open();
        foreach (var id in new[] { "openEditors", "kliveProject", "outline", "events", "commands" })
        {
            window.Arrangement.Hide(Pane(window, id));
        }

        window.UpdateLayout();
        // Explorer stays, empty (M8).
        Assert.Equal("explorer", window.Activities.Selected!.Id);
        Assert.Empty(window.Activities.Selected.Panes.Panes);

        Assert.True(App.Commands.Run(CommandIds.ResetLayout));
        window.UpdateLayout();

        Assert.All(window.Arrangement.All, pane => Assert.False(window.Arrangement.IsHidden(pane)));
        Assert.Equal(["explorer", "debug", "machineInfo", "scripting", "testing"], window.Activities.Activities.Select(a => a.Id));
        Assert.Equal(["output", "commands", "machineLog"], window.Panel.Tabs.Select(t => t.Id));
        Assert.Equal(["Outline", "Notes"], window.GetControl<SideBarView>("SecondarySideBarView").Group!.Panes.Select(p => p.Name));
        Assert.True(Primary(window).Panes.HeaderOf(Pane(window, "kliveProject")).IsEffectivelyVisible);
        Assert.False(Primary(window).Panes.EmptyHint.IsVisible);
    }
}

internal static class TabRowExtensions
{
    /// <summary>The tab buttons' names, in the tab row's order.</summary>
    public static IEnumerable<string?> TabNames(this Border row) =>
        ((DockPanel)row.Child!).Children.OfType<StackPanel>()
            .SelectMany(s => s.Children.OfType<Button>())
            .Where(b => b.Classes.Contains("panelTab"))
            .Select(b => b.Content as string);
}
