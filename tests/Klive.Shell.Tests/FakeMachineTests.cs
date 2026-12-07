using Klive.Shell.Fakes;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The fake machine (UI shell plan, step 20).</summary>
public class FakeMachineTests
{
    [Fact]
    public void It_goes_through_the_current_Klive_IDEs_states()
    {
        var machine = new FakeMachine();
        var changes = 0;
        machine.StateChanged += (_, _) => changes++;
        Assert.Equal(FakeMachineState.Stopped, machine.State);
        Assert.True(machine.CanStart);
        Assert.False(machine.CanPause || machine.IsPaused || machine.CanStopOrRestart);

        machine.Tick();
        Assert.Equal(0, machine.FrameCount);

        machine.Start(debug: true);
        Assert.Equal("Machine: debugging", machine.StateText);
        machine.Tick();
        machine.Tick();
        Assert.Equal(2, machine.FrameCount);

        machine.Pause();
        Assert.Equal("Machine: paused", machine.StateText);
        machine.Tick();
        Assert.Equal(2, machine.FrameCount);
        machine.Step();
        Assert.Equal(3, machine.FrameCount);

        machine.Continue(debug: false);
        Assert.Equal("Machine: running", machine.StateText);
        machine.Step();
        Assert.Equal(3, machine.FrameCount);

        machine.Restart();
        Assert.Equal(0, machine.FrameCount);
        Assert.Equal(FakeMachineState.Running, machine.State);

        machine.Stop();
        machine.Stop();
        Assert.Equal("Machine: stopped", machine.StateText);
        Assert.Equal(5, changes);
    }

    [Fact]
    public void Commands_that_do_not_fit_the_state_do_nothing()
    {
        var machine = new FakeMachine();
        var changes = 0;
        machine.StateChanged += (_, _) => changes++;

        machine.Pause();
        machine.Continue(debug: false);
        machine.Restart();
        machine.Step();
        machine.Start(debug: false);
        machine.Start(debug: false);

        Assert.Equal(1, changes);
        Assert.Equal(FakeMachineState.Running, machine.State);
    }
}
