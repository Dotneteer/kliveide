using System.Collections.Concurrent;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The emulator's part of the frame diagnostic (ZX Spectrum 48K performance plan, step 1).</summary>
public sealed class EmulatorFrameStatisticsTests
{
    [AvaloniaFact]
    public void The_emulator_records_each_frame_it_draws()
    {
        // The machine thread and the UI thread both write lines.
        var lines = new ConcurrentQueue<string>();
        var dispatcher = Dispatcher.UIThread;
        using var controller = new MachineController(new ZxSpectrum48Machine(), action => dispatcher.Post(action))
        {
            Statistics = new FrameStatistics(lines.Enqueue),
        };
        var window = new Window { Content = new Emulator(controller) };
        window.Show();

        controller.Start(debug: false);
        // The statistics write their first line a second after they were made.
        var started = DateTime.UtcNow;
        while (DateTime.UtcNow - started < TimeSpan.FromSeconds(10) && !lines.Any(l => !l.Contains("draw 0 ", StringComparison.Ordinal)))
        {
            Thread.Sleep(5);
            Dispatcher.UIThread.RunJobs();
        }
        controller.Stop();
        window.Close();

        var line = lines.First(l => !l.Contains("draw 0 ", StringComparison.Ordinal));
        Assert.Matches(@"\| draw [1-9]\d* [\d.]+/[\d.]+, picture [1-9]\d* [\d.]+/[\d.]+ \| alloc machine [\d,]+ B/frame, UI [\d,]+ B/draw", line);
    }
}
