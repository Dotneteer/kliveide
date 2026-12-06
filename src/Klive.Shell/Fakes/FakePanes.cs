using Avalonia.Controls;
using Avalonia.Layout;
using Klive.Layout;
using Klive.Shell.Commands;

namespace Klive.Shell.Fakes;

/// <summary>
/// Fake activities and panes for the UI shell plan (step 11): the current Klive IDE's activities
/// and some of their panes, each pane a line of text and one or two commands that do little. The
/// real panes replace them in later plans.
/// </summary>
public static class FakePanes
{
    /// <summary>
    /// Adds the current Klive IDE's activities to <paramref name="bar"/>: Explorer, Debug, Machine
    /// Info, Scripting and Testing. Debug's badge counts its fake breakpoints. With
    /// <paramref name="documents"/>, Klive Project lists fake files that open as documents, and
    /// Z80 CPU's commands open the fake memory and disassembly viewers.
    /// </summary>
    public static void AddActivities(ActivityBarModel bar, FakeDocuments? documents = null)
    {
        ArgumentNullException.ThrowIfNull(bar);
        var explorer = new Activity("explorer", "Explorer", "Ex");
        Add(explorer, "openEditors", "Open Editors", isExpanded: false, Command("Close All", "×"));
        var project = Pane("kliveProject", "Klive Project", isExpanded: true, [Command("New File", "+"), Command("Refresh", "↻")], documents?.ProjectTree());
        explorer.Panes.Add(project);

        var debug = new Activity("debug", "Debug", "Db") { Badge = 2 };
        Add(debug, "variables", "Variables", isExpanded: false, Command("Refresh", "↻"));
        Add(debug, "watch", "Watch", isExpanded: false, Command("Add Watch", "+"), Command("Remove All", "×"));
        Add(debug, "breakpoints", "Breakpoints", isExpanded: true,
            Command("Add Breakpoint", "+", () => debug.Badge = (debug.Badge ?? 0) + 1),
            Command("Remove All", "×", () => debug.Badge = null));
        Add(debug, "callStack", "Call Stack", isExpanded: true, Command("Refresh", "↻"));

        var machine = new Activity("machineInfo", "Machine Info", "MI");
        Add(machine, "z80Cpu", "Z80 CPU", isExpanded: true,
        [
            Command("Refresh", "↻"),
            .. documents is null ? Array.Empty<PaneCommand>() :
            [
                Command("Show Memory", "▦", () => documents.OpenMemory()),
                Command("Show Disassembly", "≡", () => documents.OpenDisassembly()),
            ],
        ]);
        Add(machine, "ula", "ULA & I/O", isExpanded: true, Command("Refresh", "↻"));
        Add(machine, "systemVariables", "System Variables", isExpanded: false, Command("Refresh", "↻"));

        var scripting = new Activity("scripting", "Scripting", "Sc");
        Add(scripting, "scriptHistory", "Script History", isExpanded: true, Command("Clear", "×"));

        var testing = new Activity("testing", "Testing", "Te");
        Add(testing, "unitTests", "Unit Tests", isExpanded: true, Command("Run All", "▶"), Command("Refresh", "↻"));

        foreach (var activity in new[] { explorer, debug, machine, scripting, testing })
        {
            bar.Add(activity);
        }
    }

    /// <summary>
    /// Adds the panel's fake tabs to <paramref name="panel"/>: Output and Commands, one pane each,
    /// as in the current Klive IDE, and Machine Log with three panes side by side.
    /// </summary>
    public static void AddPanelTabs(PanelModel panel)
    {
        ArgumentNullException.ThrowIfNull(panel);
        panel.Add(new PanelTab("output", null, [Pane("output", "Output", isExpanded: true, [Command("Clear", "×"), Command("Scroll Lock", "↓")])]));
        panel.Add(new PanelTab("commands", null, [Pane("commands", "Commands", isExpanded: true, [Command("Clear History", "×")])]));
        panel.Add(new PanelTab("machineLog", "Machine Log",
        [
            Pane("events", "Events", isExpanded: true, [Command("Clear", "×")]),
            Pane("ports", "Ports", isExpanded: true, [Command("Refresh", "↻")]),
            Pane("interrupts", "Interrupts", isExpanded: true, [Command("Refresh", "↻")]),
        ]));
    }

    /// <summary>The secondary side bar's fixed fake panes.</summary>
    public static PaneGroup SecondaryGroup()
    {
        var group = new PaneGroup();
        group.Add(Pane("outline", "Outline", isExpanded: true, [Command("Collapse All", "−")]));
        group.Add(Pane("notes", "Notes", isExpanded: true, [Command("New Note", "+")]));
        return group;
    }

    private static void Add(Activity activity, string id, string name, bool isExpanded, params PaneCommand[] commands) =>
        activity.Panes.Add(Pane(id, name, isExpanded, commands));

    private static Pane Pane(string id, string name, bool isExpanded, PaneCommand[] commands, object? content = null) =>
        new(id, name, content ?? new TextBlock
        {
            Classes = { "placeholder" },
            Text = $"{name}: its content comes here.",
            TextWrapping = Avalonia.Media.TextWrapping.Wrap,
            VerticalAlignment = VerticalAlignment.Top,
        }, commands, isExpanded);

    private static PaneCommand Command(string name, string icon, Action? run = null) =>
        new(name, icon, new Command($"fake.{name}", name, run ?? (() => { })));
}
