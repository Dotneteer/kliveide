using Klive.Layout;

namespace Klive.Shell.Fakes;

/// <summary>
/// The fake status bar items about the whole IDE (UI shell plan, step 19): the fake machine's
/// state and the build result. The real machine and build replace them in later plans.
/// </summary>
public static class FakeStatusItems
{
    /// <summary>The id of the machine's state.</summary>
    public const string MachineStateId = "machine.state";

    /// <summary>The id of the build result.</summary>
    public const string BuildResultId = "build.result";

    /// <summary>
    /// Adds the fake items to the left side of <paramref name="bar"/>; the machine's state
    /// follows <paramref name="machine"/>.
    /// </summary>
    public static void AddTo(StatusBarModel bar, FakeMachine machine)
    {
        ArgumentNullException.ThrowIfNull(bar);
        ArgumentNullException.ThrowIfNull(machine);
        var state = new StatusBarItem(MachineStateId, "Machine State", machine.StateText);
        machine.StateChanged += (_, _) => state.Text = machine.StateText;
        bar.Add(state);
        bar.Add(new StatusBarItem(BuildResultId, "Build Result", "Build: not built yet"));
    }
}
