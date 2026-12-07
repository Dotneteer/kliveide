namespace Klive.Shell.Fakes;

/// <summary>The fake machine's state, as the current Klive IDE's machine controller names them.</summary>
public enum FakeMachineState
{
    /// <summary>Not running; Run and Debug start it.</summary>
    Stopped,

    /// <summary>Running: each <see cref="FakeMachine.Tick"/> completes a frame.</summary>
    Running,

    /// <summary>Paused: Continue goes on, the Step commands step.</summary>
    Paused,
}

/// <summary>
/// The fake machine of the fake emulator (UI shell plan, step 20). It has the current Klive IDE's
/// machine states and controls, and counts frames while it runs: something calls
/// <see cref="Tick"/> fifty times a second, as a real machine completes its frames. The real
/// machines replace it in later plans.
/// </summary>
public sealed class FakeMachine
{
    /// <summary>A frame of a ZX Spectrum, in milliseconds.</summary>
    public const double FrameMilliseconds = 20;

    /// <summary>Raised after the state changed.</summary>
    public event EventHandler? StateChanged;

    /// <summary>Raised after a frame completed, while running or by a step.</summary>
    public event EventHandler? FrameCompleted;

    /// <summary>The machine's state.</summary>
    public FakeMachineState State { get; private set; }

    /// <summary>Whether it was started with Debug rather than Run.</summary>
    public bool IsDebugging { get; private set; }

    /// <summary>The frames completed since it started.</summary>
    public long FrameCount { get; private set; }

    /// <summary>Whether Run and Debug can start it.</summary>
    public bool CanStart => State == FakeMachineState.Stopped;

    /// <summary>Whether Pause can pause it.</summary>
    public bool CanPause => State == FakeMachineState.Running;

    /// <summary>Whether Continue can go on, and the Step commands can step.</summary>
    public bool IsPaused => State == FakeMachineState.Paused;

    /// <summary>Whether Stop and Restart act.</summary>
    public bool CanStopOrRestart => State != FakeMachineState.Stopped;

    /// <summary>A line about the state, for the status bar: "Machine: running".</summary>
    public string StateText => State switch
    {
        FakeMachineState.Running => IsDebugging ? "Machine: debugging" : "Machine: running",
        FakeMachineState.Paused => "Machine: paused",
        _ => "Machine: stopped",
    };

    /// <summary>Starts the stopped machine from its first frame, debugging or not.</summary>
    public void Start(bool debug)
    {
        if (CanStart)
        {
            IsDebugging = debug;
            FrameCount = 0;
            Set(FakeMachineState.Running);
        }
    }

    /// <summary>Pauses the running machine.</summary>
    public void Pause()
    {
        if (CanPause)
        {
            Set(FakeMachineState.Paused);
        }
    }

    /// <summary>Goes on from a pause, debugging or not.</summary>
    public void Continue(bool debug)
    {
        if (IsPaused)
        {
            IsDebugging = debug;
            Set(FakeMachineState.Running);
        }
    }

    /// <summary>Stops the machine.</summary>
    public void Stop()
    {
        if (CanStopOrRestart)
        {
            Set(FakeMachineState.Stopped);
        }
    }

    /// <summary>Starts the machine again from its first frame.</summary>
    public void Restart()
    {
        if (CanStopOrRestart)
        {
            FrameCount = 0;
            Set(FakeMachineState.Running);
        }
    }

    /// <summary>The fake of Step Into, Step Over and Step Out: one frame while paused.</summary>
    public void Step()
    {
        if (IsPaused)
        {
            CompleteFrame();
        }
    }

    /// <summary>Completes a frame while the machine runs.</summary>
    public void Tick()
    {
        if (State == FakeMachineState.Running)
        {
            CompleteFrame();
        }
    }

    private void CompleteFrame()
    {
        FrameCount++;
        FrameCompleted?.Invoke(this, EventArgs.Empty);
    }

    private void Set(FakeMachineState state)
    {
        State = state;
        StateChanged?.Invoke(this, EventArgs.Empty);
    }
}
