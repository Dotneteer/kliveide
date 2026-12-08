using Klive.Emulation;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The frame diagnostic (ZX Spectrum 48K performance plan, step 1).</summary>
public class FrameStatisticsTests
{
    /* The fake clock counts milliseconds */
    private const long Second = 1000;

    [Fact]
    public void It_writes_one_line_a_second_with_averages_worsts_and_the_collectors_counters()
    {
        var now = 0L;
        var gc = new GcSnapshot(10, 2, 1, TimeSpan.FromMilliseconds(100), 1_000_000);
        var lines = new List<string>();
        var statistics = new FrameStatistics(lines.Add, () => now, Second, () => gc);

        statistics.RecordMachineFrame(0.5, 2.0, 0.1, 100);
        statistics.RecordPostDelay(0.25);
        statistics.RecordDraw(1.0, 1000);
        statistics.RecordPicture(0.2);
        now = 500;
        statistics.RecordMachineFrame(1.5, 4.0, 0.3, 300);
        statistics.RecordDraw(3.0, 3000);
        Assert.Empty(lines);

        now = Second;
        gc = new GcSnapshot(13, 3, 1, TimeSpan.FromMilliseconds(102.5), 3_000_000);
        statistics.RecordPostDelay(0.75);

        var line = Assert.Single(lines);
        Assert.Equal(
            "frames 2 | run 3.00/4.00 | publish 0.20/0.30 | late 1.00/1.50 | post 0.50/0.75 | " +
            "draw 2 2.00/3.00, picture 1 0.20/0.20 | alloc machine 200 B/frame, UI 2,000 B/draw, process 2.0 MB/s | " +
            "GC 3/1/0, pause 2.5 ms",
            line);
    }

    [Fact]
    public void A_new_period_starts_empty_after_each_line()
    {
        var now = 0L;
        var lines = new List<string>();
        var statistics = new FrameStatistics(lines.Add, () => now, Second, () => default);

        statistics.RecordMachineFrame(1, 1, 1, 1);
        now = Second;
        statistics.RecordPostDelay(1);
        now = 2 * Second;
        statistics.RecordPostDelay(2);

        Assert.Equal(2, lines.Count);
        Assert.StartsWith("frames 0 | run - | publish - | late - | post 2.00/2.00 | draw 0 -, picture 0 - | alloc machine 0 B/frame", lines[1]);
    }

    [Fact]
    public void It_is_off_unless_the_environment_variable_is_set()
    {
        var saved = Environment.GetEnvironmentVariable(FrameStatistics.EnvironmentVariable);
        try
        {
            Environment.SetEnvironmentVariable(FrameStatistics.EnvironmentVariable, null);
            Assert.Null(FrameStatistics.FromEnvironment());
            Environment.SetEnvironmentVariable(FrameStatistics.EnvironmentVariable, "0");
            Assert.Null(FrameStatistics.FromEnvironment());
            Environment.SetEnvironmentVariable(FrameStatistics.EnvironmentVariable, "1");
            Assert.NotNull(FrameStatistics.FromEnvironment());
        }
        finally
        {
            Environment.SetEnvironmentVariable(FrameStatistics.EnvironmentVariable, saved);
        }
    }

    [Fact]
    public void The_controller_records_each_frame_and_its_wait_in_the_UI_threads_queue()
    {
        var clock = new StepClock();
        var lines = new List<string>();
        // The clock moves a frame's time at each frame, so the line comes after about 50 frames.
        var statistics = new FrameStatistics(lines.Add, () => clock.Now, clock.Frequency, () => default);
        using var controller = new MachineController(new IdleMachine(), action => action(), clock, startThread: false)
        {
            Statistics = statistics,
        };

        controller.Start(debug: false);
        for (var i = 0; i < 1000 && lines.Count == 0; i++)
        {
            controller.RunIteration();
        }

        var line = Assert.Single(lines);
        Assert.Matches(@"^frames \d+ \| run [\d.]+/[\d.]+ \| publish [\d.]+/[\d.]+ \| late [\d.]+/[\d.]+ \| post [\d.]+/[\d.]+ \| draw 0 -", line);
    }

    /* A clock in microseconds whose waits pass at once */
    private sealed class StepClock : IFrameClock
    {
        public long Frequency => 1_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }

    /* A 48K PAL's timing and a 1×1 picture; its frames take no time */
    private sealed class IdleMachine : IMachine
    {
        private readonly uint[] _pixels = new uint[4];

        public int BaseClockFrequency => 3_500_000;

        public ushort ProgramCounter => 0;

        public int TactsInFrame => 69_888;

        public int TargetClockMultiplier { get; set; } = 1;

        public long Frames { get; private set; }

        public int ScreenWidth => 1;

        public int ScreenHeight => 1;

        public ReadOnlySpan<uint> PixelBuffer => _pixels;

        public int PixelBufferStartOffset => 1;

        public ReadOnlySpan<short> AudioSamples => [];

        public void HardReset() => Frames = 0;

        public void ExecuteFrame() => Frames++;

        public byte ReadMemory(int address) => 0;

        public void SetAudioSampleRate(int rate)
        {
        }

        public void SetKeyStatus(int key, bool down)
        {
        }
    }
}
