namespace Klive.Shell.Machines;

/// <summary>The machine's state, as the current Klive IDE's machine controller names them.</summary>
public enum MachineState
{
    /// <summary>Not running; Run and Debug start it from a hard reset.</summary>
    Stopped,

    /// <summary>Running: the machine thread runs a frame each frame time.</summary>
    Running,

    /// <summary>Paused: Continue goes on from where it stopped.</summary>
    Paused,
}
