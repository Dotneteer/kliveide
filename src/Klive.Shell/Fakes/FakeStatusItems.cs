using Klive.Layout;
using Klive.Shell.Machines;

namespace Klive.Shell.Fakes;

/// <summary>
/// The status bar items about the whole IDE (UI shell plan, step 19): the machine's state, which
/// is real since the ZX Spectrum 48K plan's step 4, and the fake build result, which the build
/// plan replaces.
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
    public static void AddTo(StatusBarModel bar, MachineController machine)
    {
        ArgumentNullException.ThrowIfNull(bar);
        ArgumentNullException.ThrowIfNull(machine);
        var state = new StatusBarItem(MachineStateId, "Machine State", machine.StateText);
        machine.StateChanged += (_, _) => state.Text = machine.StateText;
        bar.Add(state);
        bar.Add(new StatusBarItem(BuildResultId, "Build Result", "Build: not built yet"));
    }
}
