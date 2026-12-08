using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Audio;
using Klive.Shell.Machines;
using Klive.Shell.Settings;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The Machine menu's settings reach the 48K (ZX Spectrum 48K plan, U1, U2).</summary>
public class ZxSpectrum48SettingsTests
{
    [Fact]
    public void The_models_have_the_current_Klive_IDEs_names()
    {
        Assert.Equal("ZX Spectrum 48K", ZxSpectrum48Settings.ModelName(ZxSpectrum48Model.Pal48));
        Assert.Equal("ZX Spectrum 48K (NTSC)", ZxSpectrum48Settings.ModelName(ZxSpectrum48Model.Ntsc48));
        Assert.Equal("ZX Spectrum 16K", ZxSpectrum48Settings.ModelName(ZxSpectrum48Model.Pal16));
    }

    [Fact]
    public void The_first_time_every_setting_reaches_the_stopped_machine_which_stays_stopped()
    {
        var (controller, machine) = Create();
        var settings = new UserSettings
        {
            MachineModel = ZxSpectrum48Model.Ntsc48,
            ClockMultiplier = 4,
            SoundLevel = SoundLevels.Low,
            FastLoad = false,
            SnowEffect = false,
            LateUlaTiming = true,
        };

        ZxSpectrum48Settings.Apply(controller, null, settings);
        controller.RunIteration();

        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.Equal(ZxSpectrum48Model.Ntsc48, machine.Model);
        Assert.Equal(4, machine.TargetClockMultiplier);
        Assert.False(machine.FastLoad);
        Assert.False(machine.SnowEffect);
        Assert.True(machine.LateTiming);
        Assert.Equal(SoundLevels.Low, controller.SoundLevel, 6);
        // The controller reads the model's clock and frame again.
        Assert.Equal((machine.BaseClockFrequency, machine.TactsInFrame), (controller.BaseClockFrequency, controller.TactsInFrame));
        Assert.Equal(59_136, controller.TactsInFrame);
        Assert.Equal(4L * machine.BaseClockFrequency, controller.ClockFrequency);
    }

    [Fact]
    public void Another_model_stops_a_running_machine_which_waits_to_start_and_the_other_settings_do_not()
    {
        var (controller, machine) = Create();
        var settings = new UserSettings();
        ZxSpectrum48Settings.Apply(controller, null, settings);
        controller.Start(debug: false);
        RunFrames(controller, 3);

        var faster = settings with { ClockMultiplier = 2, LateUlaTiming = true };
        ZxSpectrum48Settings.Apply(controller, settings, faster);
        RunFrames(controller, 1);
        Assert.Equal(4, controller.FrameCount);
        Assert.Equal(2, machine.ClockMultiplier);
        Assert.True(machine.LateTiming);

        Assert.True(controller.HasStarted);
        ZxSpectrum48Settings.Apply(controller, faster, faster with { MachineModel = ZxSpectrum48Model.Pal16 });
        Assert.False(controller.RunIteration());

        // As the current Klive IDE makes a new machine: it waits for Run, with no picture.
        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.False(controller.HasStarted);
        Assert.False(controller.Frames.Read(_ => { }));
        Assert.Equal(ZxSpectrum48Model.Pal16, machine.Model);
        controller.Start(debug: false);
        RunFrames(controller, 1);
        Assert.Equal(1, controller.FrameCount);
        // The 16K has no RAM above $8000.
        Assert.Equal(0xff, machine.ReadMemory(0x9000));
    }

    [Fact]
    public void Settings_the_machine_has_already_are_not_sent_again()
    {
        var (controller, _) = Create();
        var settings = new UserSettings();
        ZxSpectrum48Settings.Apply(controller, null, settings);
        controller.RunIteration();
        var configured = 0;
        controller.Configured += (_, _) => configured++;

        ZxSpectrum48Settings.Apply(controller, settings, settings with { });
        controller.RunIteration();

        Assert.Equal(0, configured);
    }

    private static (MachineController Controller, ZxSpectrum48Machine Machine) Create()
    {
        var machine = new ZxSpectrum48Machine();
        return (new MachineController(machine, action => action(), new Clock(), startThread: false), machine);
    }

    private static void RunFrames(MachineController controller, int count)
    {
        var target = controller.FrameCount + count;
        for (var i = 0; i < 100 && controller.FrameCount < target; i++)
        {
            controller.RunIteration();
        }
        Assert.Equal(target, controller.FrameCount);
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }
}
