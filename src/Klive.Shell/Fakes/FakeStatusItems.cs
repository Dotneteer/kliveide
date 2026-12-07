using Klive.Layout;

namespace Klive.Shell.Fakes;

/// <summary>
/// The fake status bar items about the whole IDE (UI shell plan, step 19): the machine's state
/// and the build result. The fake emulator and the real build replace them in later steps.
/// </summary>
public static class FakeStatusItems
{
    /// <summary>The id of the machine's state.</summary>
    public const string MachineStateId = "machine.state";

    /// <summary>The id of the build result.</summary>
    public const string BuildResultId = "build.result";

    /// <summary>Adds the fake items to the left side of <paramref name="bar"/>.</summary>
    public static void AddTo(StatusBarModel bar)
    {
        ArgumentNullException.ThrowIfNull(bar);
        bar.Add(new StatusBarItem(MachineStateId, "Machine State", "Machine: stopped"));
        bar.Add(new StatusBarItem(BuildResultId, "Build Result", "Build: not built yet"));
    }
}
