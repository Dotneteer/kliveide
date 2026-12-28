using System.Collections.Concurrent;
using Klive.Emulation;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Tests;
using Klive.Shell.Audio;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The machine's controller and its thread (ZX Spectrum 48K plan, step 4: R1-R4).</summary>
public class MachineControllerTests
{
    /* The 48K PAL's frame in the fake clock's nanoseconds: 69,888 tacts at 3.5 MHz */
    private const long FrameTicks = 19_968_000;

    [Fact]
    public void It_goes_through_the_current_Klive_IDEs_states()
    {
        var (controller, machine, _) = Create();
        var changes = 0;
        controller.StateChanged += (_, _) => changes++;
        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.True(controller.CanStart);
        Assert.False(controller.CanPause || controller.IsPaused || controller.CanStopOrRestart);
        Assert.False(MachineController.CanStep);

        controller.Start(debug: true);
        Assert.Equal((MachineState.Running, true), (controller.State, controller.IsDebugging));
        RunFrames(controller, 2);
        Assert.Equal(2, controller.FrameCount);

        controller.Pause();
        Assert.Equal(MachineState.Paused, controller.State);
        Assert.False(controller.RunIteration());
        Assert.Equal(2, controller.FrameCount);

        controller.Continue(debug: false);
        Assert.Equal((MachineState.Running, false), (controller.State, controller.IsDebugging));
        RunFrames(controller, 1);
        Assert.Equal(3, controller.FrameCount);

        controller.Restart();
        Assert.Equal(0, controller.FrameCount);
        Assert.Equal(MachineState.Running, controller.State);

        controller.Stop();
        controller.Stop();
        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.False(controller.RunIteration());
        Assert.Equal(5, changes);
        Assert.Equal(2, machine.Log.Count(e => e == "reset"));
    }

    [Fact]
    public void Commands_that_do_not_fit_the_state_do_nothing()
    {
        var (controller, _, _) = Create();
        var changes = 0;
        controller.StateChanged += (_, _) => changes++;

        controller.Pause();
        controller.Continue(debug: false);
        controller.Restart();
        controller.Stop();
        controller.Start(debug: false);
        controller.Start(debug: false);

        Assert.Equal(1, changes);
        Assert.Equal(MachineState.Running, controller.State);
    }

    [Fact]
    public void A_start_after_Stop_and_a_restart_reset_the_machine_and_Continue_does_not()
    {
        var (controller, machine, _) = Create();

        controller.Start(debug: false);
        RunFrames(controller, 1);
        controller.Pause();
        controller.Continue(debug: false);
        RunFrames(controller, 1);
        controller.Restart();
        RunFrames(controller, 1);
        controller.Stop();
        controller.Start(debug: false);
        RunFrames(controller, 1);

        Assert.Equal(["reset", "frame", "frame", "reset", "frame", "reset", "frame"], machine.Log);
    }

    [Fact]
    public void Frames_come_a_frame_time_apart()
    {
        var (controller, machine, clock) = Create();
        clock.Now = 1_000;

        controller.Start(debug: false);
        RunFrames(controller, 4);

        Assert.Equal([1_000, 1_000 + FrameTicks, 1_000 + (2 * FrameTicks), 1_000 + (3 * FrameTicks)], machine.FrameTimes);
        Assert.Equal(19.968, controller.FrameMilliseconds, 3);
    }

    [Fact]
    public void A_late_frame_is_caught_up_and_a_long_delay_is_not()
    {
        var (controller, machine, clock) = Create();
        controller.Start(debug: false);

        // One slow frame: the next ones come at once until the machine is on time again.
        machine.FrameCost = (FrameTicks * 5) / 2;
        RunFrames(controller, 1);
        machine.FrameCost = 0;
        RunFrames(controller, 3);
        Assert.Equal([0, FrameTicks * 5 / 2, FrameTicks * 5 / 2, 3 * FrameTicks], machine.FrameTimes);

        // A long stall: the machine does not run the missed frames in a burst, it keeps the pace from now.
        machine.FrameTimes.Clear();
        clock.Now += 100 * FrameTicks;
        RunFrames(controller, 3);
        var stalled = machine.FrameTimes[0];
        Assert.Equal([stalled, stalled + FrameTicks, stalled + (2 * FrameTicks)], machine.FrameTimes);
    }

    [Fact]
    public void Continue_runs_the_next_frame_at_once_and_keeps_the_pace_from_there()
    {
        var (controller, machine, clock) = Create();
        controller.Start(debug: false);
        RunFrames(controller, 1);
        controller.Pause();
        clock.Now += 7 * FrameTicks;

        controller.Continue(debug: false);
        RunFrames(controller, 2);

        Assert.Equal([0, 7 * FrameTicks, 8 * FrameTicks], machine.FrameTimes);
    }

    [Fact]
    public void The_sound_goes_to_the_output_at_its_rate_and_its_queue_paces_the_frames()
    {
        var machine = new TestMachine { Samples = Enumerable.Repeat((short)1000, 958 * 2).ToArray() };
        var audio = new FakeAudio();
        using var controller = new MachineController(machine, action => action(), new FakeClock(machine), startThread: false, audio);
        Assert.Equal(48_000, machine.SampleRate);
        Assert.Equal(48_000.0 * 69_888 / 3_500_000, controller.AudioRing!.SamplesPerFrame, 6);

        controller.Start(debug: false);
        // Nobody reads the ring: its queue starts low, then fills, and the frames lengthen.
        RunFrames(controller, 80);
        var gaps = machine.FrameTimes.Zip(machine.FrameTimes.Skip(1), (a, b) => b - a).ToList();
        Assert.Equal((long)(FrameTicks * (1 - AudioRing.MaxNudge)), gaps[0]);
        Assert.Equal((long)(FrameTicks * (1 + AudioRing.MaxNudge)), gaps[^1]);
        Assert.Equal(AudioRing.MaxLagFrames, controller.AudioRing.QueuedFrames, 0);

        controller.Pause();
        controller.Continue(debug: false);
        controller.Stop();
        Assert.Equal(["play", "pause", "play", "pause"], audio.Calls);
    }

    [Fact]
    public void The_sound_level_is_clamped_and_high_by_default()
    {
        var (controller, _, _) = Create();
        Assert.Equal(SoundLevels.High, controller.SoundLevel, 5);
        controller.SoundLevel = 2;
        Assert.Equal(1, controller.SoundLevel);
        controller.SoundLevel = -1;
        Assert.Equal(0, controller.SoundLevel);
        Assert.Null(controller.AudioRing);
    }

    [Fact]
    public void Keys_reach_the_machine_between_frames()
    {
        var (controller, machine, _) = Create();
        controller.Start(debug: false);
        RunFrames(controller, 1);

        controller.SetKeyStatus(25, true);
        controller.SetKeyStatus(25, false);
        RunFrames(controller, 1);

        Assert.Equal(["reset", "frame", "key 25 down", "key 25 up", "frame"], machine.Log);
    }

    [Fact]
    public void Typed_keystrokes_go_down_and_up_around_frames_after_their_delay()
    {
        var (controller, machine, _) = Create();
        controller.Type([new(0, 1, [1])]);
        Assert.False(controller.IsTyping);

        controller.Start(debug: false);
        RunFrames(controller, 1);
        controller.Type([new(0, 2, [0, 36]), new(3, 1, [10])]);
        Assert.True(controller.IsTyping);
        RunFrames(controller, 6);

        Assert.Equal(
            [
                "reset", "frame",
                "key 0 down", "key 36 down", "frame", "frame", "key 0 up", "key 36 up",
                "frame", "frame", "frame",
                "key 10 down", "frame", "key 10 up",
            ],
            machine.Log);
        Assert.False(controller.IsTyping);
    }

    [Fact]
    public void A_typed_sequence_whose_condition_fails_is_skipped()
    {
        var (controller, machine, _) = Create();
        controller.Start(debug: false);
        machine.Memory[0x5C41] = 0x02;

        controller.Type([new(0, 1, [21])], m => (m.ReadMemory(0x5C41) & 0x02) == 0);
        controller.Type([new(0, 1, [10])]);
        RunFrames(controller, 1);

        Assert.Equal(["reset", "key 10 down", "frame", "key 10 up"], machine.Log);
        Assert.False(controller.IsTyping);
    }

    [Fact]
    public void A_stop_drops_the_typing_and_lets_go_of_its_keys()
    {
        var (controller, machine, _) = Create();
        controller.Start(debug: false);
        controller.Type([new(0, 5, [10]), new(0, 1, [11])]);
        RunFrames(controller, 1);

        controller.Stop();
        Assert.False(controller.IsTyping);
        controller.RunIteration();
        controller.Start(debug: false);
        RunFrames(controller, 1);

        Assert.Equal(["reset", "key 10 down", "frame", "key 10 up", "reset", "frame"], machine.Log);
    }

    [Fact]
    public void A_report_of_a_stopped_run_is_dropped()
    {
        var posts = new Queue<Action>();
        var machine = new TestMachine();
        var clock = new FakeClock(machine);
        using var controller = new MachineController(machine, posts.Enqueue, clock, startThread: false);
        var frames = 0;
        controller.FrameCompleted += (_, _) => frames++;

        controller.Start(debug: false);
        controller.RunIteration();
        controller.Stop();
        while (posts.TryDequeue(out var post))
        {
            post();
        }

        Assert.Equal(0, frames);
        Assert.Equal(0, controller.FrameCount);
    }

    [Fact]
    public void The_finished_frame_is_handed_over_from_the_pictures_first_line()
    {
        var (controller, machine, _) = Create();
        Assert.False(controller.Frames.Read(_ => Assert.Fail("No frame yet")));

        controller.Start(debug: false);
        RunFrames(controller, 2);

        uint[] pixels = [];
        long number = 0;
        Assert.True(controller.Frames.Read(f =>
        {
            pixels = f.Pixels[..(f.Width * f.Height)];
            number = f.Number;
        }));
        Assert.Equal(2, number);
        Assert.Equal(machine.PixelBuffer.Slice(machine.PixelBufferStartOffset, 4 * 3).ToArray(), pixels);
    }

    [Fact]
    public void The_frame_times_are_the_last_and_the_average_since_the_start()
    {
        var (controller, machine, _) = Create();
        controller.Start(debug: false);

        machine.FrameCost = 1_000_000;
        RunFrames(controller, 1);
        machine.FrameCost = 3_000_000;
        RunFrames(controller, 1);

        Assert.Equal(3, controller.LastFrameCpuMilliseconds, 6);
        Assert.Equal(2, controller.AverageFrameCpuMilliseconds, 6);
        controller.Restart();
        Assert.Equal(0, controller.AverageFrameCpuMilliseconds);
    }

    [Fact]
    public void The_clock_multiplier_reaches_the_machine_between_frames()
    {
        var (controller, machine, _) = Create();
        var configured = 0;
        controller.Configured += (_, _) => configured++;

        controller.ClockMultiplier = 8;
        Assert.Equal(1, machine.TargetClockMultiplier);
        controller.RunIteration();

        Assert.Equal(8, machine.TargetClockMultiplier);
        Assert.Equal(28_000_000, controller.ClockFrequency);
        Assert.Equal(1, configured);
    }

    [Fact]
    public void The_48K_runs_on_its_own_thread_in_real_time()
    {
        var posts = new ConcurrentQueue<Action>();
        var machine = new ZxSpectrum48Machine();
        using var controller = new MachineController(machine, posts.Enqueue);
        var started = DateTime.UtcNow;

        controller.Start(debug: false);
        while (controller.FrameCount < 25 && DateTime.UtcNow - started < TimeSpan.FromSeconds(10))
        {
            Thread.Sleep(5);
            while (posts.TryDequeue(out var post))
            {
                post();
            }
        }
        var elapsed = DateTime.UtcNow - started;
        controller.Stop();

        Assert.True(controller.FrameCount >= 25 || controller.State == MachineState.Stopped);
        // 25 frames at 50.08 a second take half a second; much faster means no pacing.
        Assert.True(elapsed >= TimeSpan.FromMilliseconds(450), $"{elapsed.TotalMilliseconds} ms");
        Assert.True(controller.Frames.Read(f => Assert.Equal((352, 288), (f.Width, f.Height))));
    }

    // Performance plan, step 3 (H2)
    [Fact]
    public void Frames_run_while_a_report_waits_come_to_the_UI_as_one_report_of_the_newest()
    {
        var machine = new TestMachine();
        var posts = new Queue<Action>();
        using var controller = new MachineController(machine, posts.Enqueue, new FakeClock(machine), startThread: false);
        var completed = 0;
        controller.FrameCompleted += (_, _) => completed++;
        controller.Start(debug: false);

        // The UI thread is busy: the frames run, and only the first one posts.
        machine.FrameCost = 1_000_000;
        for (var i = 0; i < 10 && machine.Frames < 2; i++)
        {
            controller.RunIteration();
        }
        machine.FrameCost = 3_000_000;
        for (var i = 0; i < 10 && machine.Frames < 5; i++)
        {
            controller.RunIteration();
        }
        Assert.Equal(5, machine.Frames);
        Assert.Single(posts);

        posts.Dequeue()();
        Assert.Equal(1, completed);
        Assert.Equal(5, controller.FrameCount);
        Assert.Equal(3, controller.LastFrameCpuMilliseconds, 6);
        Assert.Equal((1 + 1 + 3 + 3 + 3) / 5.0, controller.AverageFrameCpuMilliseconds, 6);

        // Once the report was taken, the next frame posts again.
        for (var i = 0; i < 10 && machine.Frames < 6; i++)
        {
            controller.RunIteration();
        }
        posts.Dequeue()();
        Assert.Equal(2, completed);
        Assert.Equal(6, controller.FrameCount);
    }

    // Performance plan, step 3 (H1, D5)
    [Fact]
    public void The_machine_thread_allocates_nothing_for_a_frame_of_the_48K()
    {
        var clock = new SteppingClock();
        using var controller = new MachineController(new ZxSpectrum48Machine(), action => action(), clock, startThread: false);
        var frames = 0;
        controller.FrameCompleted += (_, _) => frames++;
        controller.Start(debug: false);
        // The first frames allocate the pictures' buffers and let the JIT settle.
        while (frames < 300)
        {
            controller.RunIteration();
        }

        Allocations.AssertNone(() =>
        {
            var end = frames + 100;
            while (frames < end)
            {
                controller.RunIteration();
            }
        });
    }

    // ZX Spectrum 128K plan, F3, and ZX Spectrum +2A/+3 plan, F3: the start-up menu, with the AY
    // sampled every frame
    [Theory]
    [InlineData("sp128/sp128")]
    [InlineData("sp128/pentagon")]
    [InlineData("spp3e/plus3-fdd1")]
    public void The_machine_thread_allocates_nothing_for_a_frame_with_the_AY(string modelId)
    {
        var clock = new SteppingClock();
        using var controller = new MachineController(MachineModels.Of(modelId).CreateMachine(), action => action(), clock, startThread: false);
        var frames = 0;
        controller.FrameCompleted += (_, _) => frames++;
        controller.Start(debug: false);
        // The first frames allocate the pictures' buffers and let the JIT settle.
        while (frames < 300)
        {
            controller.RunIteration();
        }

        Allocations.AssertNone(() =>
        {
            var end = frames + 100;
            while (frames < end)
            {
                controller.RunIteration();
            }
        });
    }

    private static (MachineController Controller, TestMachine Machine, FakeClock Clock) Create()
    {
        var machine = new TestMachine();
        var clock = new FakeClock(machine);
        return (new MachineController(machine, action => action(), clock, startThread: false), machine, clock);
    }

    /* Turns the machine thread's loop until `count` more frames ran */
    private static void RunFrames(MachineController controller, int count)
    {
        var target = controller.FrameCount + count;
        for (var i = 0; i < 1000 && controller.FrameCount < target; i++)
        {
            Assert.True(controller.RunIteration());
        }
        Assert.Equal(target, controller.FrameCount);
    }

    /* An audio output that only logs its calls; nothing reads its ring */
    private sealed class FakeAudio : IAudioOutput
    {
        public List<string> Calls { get; } = [];

        public int SampleRate => 48_000;

        public AudioRing CreateRing(double samplesPerFrame) => new(samplesPerFrame);

        public void Play() => Calls.Add("play");

        public void Pause() => Calls.Add("pause");

        public void Dispose()
        {
        }
    }

    /* A clock of its own whose waits pass at once */
    private sealed class SteppingClock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }

    /* A clock whose waits pass at once */
    private sealed class FakeClock(TestMachine machine) : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now
        {
            get => machine.Now;
            set => machine.Now = value;
        }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }

    /* A 48K PAL's timing, a 4×3 picture after a guard line, and a log of what was asked */
    private sealed class TestMachine : IMachine
    {
        private readonly uint[] _pixels = [.. Enumerable.Range(0, 4 * 5).Select(i => (uint)i)];

        public long Now { get; set; }

        public long FrameCost { get; set; }

        public List<string> Log { get; } = [];

        public List<long> FrameTimes { get; } = [];

        public int BaseClockFrequency => 3_500_000;

        public ushort ProgramCounter { get; set; }

        public int TactsInFrame => 69_888;

        public int TargetClockMultiplier { get; set; } = 1;

        public long Frames { get; private set; }

        public int ScreenWidth => 4;

        public int ScreenHeight => 3;

        public ReadOnlySpan<uint> PixelBuffer => _pixels;

        public int PixelBufferStartOffset => 4;

        public void HardReset()
        {
            Frames = 0;
            Log.Add("reset");
        }

        public void ExecuteFrame()
        {
            FrameTimes.Add(Now);
            Now += FrameCost;
            Frames++;
            _pixels[4] = (uint)Frames;
            Log.Add("frame");
        }

        public byte[] Memory { get; } = new byte[0x10000];

        public byte ReadMemory(int address) => Memory[address & 0xffff];

        public ReadOnlySpan<short> AudioSamples => Samples;

        public short[] Samples { get; set; } = [];

        public int SampleRate { get; private set; }

        public void SetAudioSampleRate(int rate) => SampleRate = rate;

        public void SetKeyStatus(int key, bool down) => Log.Add($"key {key} {(down ? "down" : "up")}");
    }
}
