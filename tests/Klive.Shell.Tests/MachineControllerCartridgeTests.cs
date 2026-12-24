using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The cartridge in the machine's port (ZX Spectrum clones plan, U3): it restarts the machine, and stays over other machines.</summary>
public class MachineControllerCartridgeTests
{
    [Fact]
    public void A_cartridge_restarts_a_machine_that_runs_or_is_paused_and_no_other()
    {
        var machine = new TimexMachine(TimexModel.Ts2068);
        var controller = Create(machine);
        var changes = 0;
        controller.CartridgeChanged += (_, _) => changes++;
        var first = Cartridge(0x11);

        controller.InsertCartridge("a.dck", first);
        controller.RunIteration();
        Assert.Equal((MachineState.Stopped, "a.dck"), (controller.State, controller.CartridgeName));
        Assert.Same(first, machine.Cartridge);

        controller.Start(debug: false);
        RunFrames(controller, 5);
        machine.WriteMemory(0x9000, 0x77);
        var second = Cartridge(0x22);
        controller.InsertCartridge("b.dck", second);
        RunFrames(controller, 1);
        Assert.Equal((MachineState.Running, 1, "b.dck"), (controller.State, controller.FrameCount, controller.CartridgeName));
        Assert.Same(second, machine.Cartridge);
        Assert.NotEqual(0x77, machine.ReadMemory(0x9000));

        controller.Pause();
        controller.EjectCartridge();
        RunFrames(controller, 1);
        Assert.Equal((MachineState.Running, null), (controller.State, controller.CartridgeName));
        Assert.Null(machine.Cartridge);
        Assert.Equal(3, changes);
        controller.EjectCartridge();
        Assert.Equal(3, changes);
    }

    [Fact]
    public void A_cartridge_stays_over_a_model_and_a_machine_without_a_port()
    {
        var machine = new TimexMachine(TimexModel.Tc2068);
        var controller = Create(machine);
        var cartridge = Cartridge(0x11);
        controller.InsertCartridge("a.dck", cartridge);

        controller.Configure(m => ((TimexMachine)m).HardReset(TimexModel.Tc2048), newMachine: true);
        controller.RunIteration();
        Assert.Equal((false, null), (controller.HasCartridgePort, controller.CartridgeName));
        // The TC2048 takes none, and forgets none.
        controller.InsertCartridge("b.dck", Cartridge(0x22));
        controller.EjectCartridge();

        controller.SwitchMachine(new ZxSpectrum48Machine());
        controller.RunIteration();
        Assert.False(controller.HasCartridgePort);

        var other = new TimexMachine(TimexModel.Ts2068);
        controller.SwitchMachine(other);
        Assert.Equal((true, "a.dck"), (controller.HasCartridgePort, controller.CartridgeName));
        controller.RunIteration();
        Assert.Same(cartridge, other.Cartridge);
    }

    /* A cartridge with one 8K chunk of ROM at $8000 */
    private static DckBank Cartridge(byte value) =>
        DckFile.Read([DckFile.DockBank, 0, 0, 0, 0, 2, 0, 0, 0, .. Enumerable.Repeat(value, 0x2000)])[0];

    private static MachineController Create(TimexMachine machine) =>
        new(machine, action => action(), new Clock(), startThread: false);

    private static void RunFrames(MachineController controller, int count)
    {
        for (var i = 0; i < 100 && controller.FrameCount < count; i++)
        {
            controller.RunIteration();
        }
        Assert.Equal(count, controller.FrameCount);
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }
}
