using Xunit;

namespace Klive.Layout.Tests;

public class PanelTabTests
{
    private static Pane Pane(string id, params PaneCommand[] commands) => new(id, id, commands: commands);

    // P3, M6
    [Fact]
    public void A_panel_tab_holds_one_to_three_panes()
    {
        Assert.Throws<ArgumentException>(() => new PanelTab("empty", "Empty", []));
        Assert.Throws<ArgumentException>(() => new PanelTab("four", "Four", [Pane("a"), Pane("b"), Pane("c"), Pane("d")]));

        var a = Pane("a");
        var tab = new PanelTab("tab", "Tab", [a]);
        Assert.True(tab.Add(Pane("b")));
        Assert.False(tab.Add(a));
        Assert.True(tab.Add(Pane("c")));
        Assert.True(tab.IsFull);
        Assert.False(tab.Add(Pane("d")));

        Assert.True(tab.Remove(a));
        Assert.True(tab.Remove(tab.Panes[0]));
        Assert.False(tab.Remove(tab.Panes[0]));
        Assert.Single(tab.Panes);
    }

    // P4, K4
    [Fact]
    public void A_single_pane_names_its_tab_and_gives_the_tab_row_its_commands()
    {
        var clear = new PaneCommand("Clear", "×", new NoCommand());
        var single = new PanelTab("output", null, [Pane("Output", clear)]);
        var several = new PanelTab("log", "Log", [Pane("Events", clear), Pane("Ports")]);

        Assert.True(single.IsSinglePane);
        Assert.Equal("Output", single.Name);
        Assert.Equal([clear], single.TabRowCommands);
        Assert.False(several.IsSinglePane);
        Assert.Equal("Log", several.Name);
        Assert.Empty(several.TabRowCommands);
    }

    // P3
    [Fact]
    public void Panes_sit_side_by_side_in_whole_pixels_and_a_splitter_trades_width_down_to_the_minimum()
    {
        var tab = new PanelTab("log", "Log", [Pane("a"), Pane("b"), Pane("c")], minimumPaneWidth: 100);

        var slots = tab.Arrange(901);
        Assert.Equal([0, 300, 600], slots.Select(s => s.Left));
        Assert.Equal([300, 300, 301], slots.Select(s => s.Width));

        tab.MoveSplitterAfter(tab.Panes[0], 50, slots);
        slots = tab.Arrange(901);
        Assert.Equal([350, 250, 301], slots.Select(s => s.Width));

        tab.MoveSplitterAfter(tab.Panes[1], -500, slots);
        Assert.Equal([350, 100, 451], tab.Arrange(901).Select(s => s.Width));
        Assert.Throws<ArgumentException>(() => tab.MoveSplitterAfter(tab.Panes[2], 10, slots));
    }

    // P3
    [Fact]
    public void The_first_tab_is_selected_until_another_is()
    {
        var panel = new PanelModel();
        var output = new PanelTab("output", null, [Pane("Output")]);
        var commands = new PanelTab("commands", null, [Pane("Commands")]);
        panel.Add(output);
        panel.Add(commands);
        Assert.Same(output, panel.Selected);

        panel.Select(commands);

        Assert.Same(commands, panel.Selected);
        Assert.Throws<ArgumentException>(() => panel.Add(new PanelTab("output", null, [Pane("Again")])));
        Assert.Throws<ArgumentException>(() => panel.Select(new PanelTab("other", null, [Pane("Other")])));
    }

    private sealed class NoCommand : System.Windows.Input.ICommand
    {
        public event EventHandler? CanExecuteChanged { add { } remove { } }

        public bool CanExecute(object? parameter) => true;

        public void Execute(object? parameter)
        {
        }
    }
}
