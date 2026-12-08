using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The machine's state over its picture: the current Klive IDE's texts.</summary>
public class MachineStateOverlayTests
{
    [Fact]
    public void The_text_follows_the_state_with_the_program_counter_where_it_stopped()
    {
        var controller = new MachineController(new ZxSpectrum48Machine(), action => action(), new Clock(), startThread: false);
        Assert.Equal("Not yet started. Press F5 to start or Ctrl+F5 to debug machine.", MachineStateOverlay.TextFor(controller));

        controller.Start(debug: false);
        Assert.Equal("", MachineStateOverlay.TextFor(controller));
        for (var i = 0; i < 20; i++)
        {
            controller.RunIteration();
        }

        controller.Pause();
        controller.RunIteration();
        var pc = controller.ProgramCounter;
        Assert.NotEqual(0, pc);
        Assert.Equal($"Paused (PC: ${pc:X4})", MachineStateOverlay.TextFor(controller));

        controller.Continue(debug: true);
        Assert.Equal("Debug mode", MachineStateOverlay.TextFor(controller));

        controller.Stop();
        controller.RunIteration();
        Assert.Equal($"Stopped (PC: ${controller.ProgramCounter:X4})", MachineStateOverlay.TextFor(controller));
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }
}
