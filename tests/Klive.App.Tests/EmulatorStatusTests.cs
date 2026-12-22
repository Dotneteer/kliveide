using System.Globalization;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The emulator's work for each frame (ZX Spectrum 48K performance plan, steps 4 and 5).</summary>
public sealed class EmulatorStatusTests
{
    [AvaloniaFact]
    public void Frames_refresh_the_status_information_at_most_every_interval_and_a_pause_at_once()
    {
        var dispatcher = Dispatcher.UIThread;
        using var controller = new MachineController(new ZxSpectrum48Machine(), action => dispatcher.Post(action));
        var emulator = new Emulator(controller);
        var window = new Window { Content = emulator };
        window.Show();

        controller.Start(debug: false);
        var texts = new List<string?>();
        var started = DateTime.UtcNow;
        while (controller.FrameCount < 40 && DateTime.UtcNow - started < TimeSpan.FromSeconds(10))
        {
            Thread.Sleep(5);
            Dispatcher.UIThread.RunJobs();
            if (texts.Count == 0 || texts[^1] != emulator.StatusText)
            {
                texts.Add(emulator.StatusText);
            }
        }
        var elapsed = DateTime.UtcNow - started;
        controller.Pause();
        Dispatcher.UIThread.RunJobs();

        // 40 frames drew the picture each time, but the text changed only every interval.
        Assert.True(controller.FrameCount >= 40, $"{controller.FrameCount} frames");
        Assert.True(emulator.DrawnFrames >= 2);
        var most = (int)(elapsed / Emulator.StatusInterval) + 2;
        Assert.True(texts.Count <= most, $"{texts.Count} texts in {elapsed.TotalMilliseconds} ms");
        Assert.Contains(
            string.Create(CultureInfo.InvariantCulture, $"Frame {controller.FrameCount:N0} · "),
            emulator.StatusText,
            StringComparison.Ordinal);
        Assert.EndsWith("· Paused", emulator.StatusText, StringComparison.Ordinal);
        window.Close();
    }

    [AvaloniaFact]
    public void Frames_that_arrive_between_two_renders_cost_one_copy_of_the_newest()
    {
        var dispatcher = Dispatcher.UIThread;
        var machine = new ZxSpectrum48Machine();
        using var controller = new MachineController(machine, action => dispatcher.Post(action));
        var emulator = new Emulator(controller);
        var window = new Window { Content = emulator, Width = 800, Height = 600 };
        window.Show();
        controller.Start(debug: false);
        var started = DateTime.UtcNow;
        while (emulator.DrawnFrames == 0 && DateTime.UtcNow - started < TimeSpan.FromSeconds(10))
        {
            Thread.Sleep(5);
            Dispatcher.UIThread.RunJobs();
        }

        // The UI thread is busy while at least five frames run, and nothing renders. The pause
        // comes before the UI catches up, so that frames made while it does (a slow CI runner,
        // coverage) do not count: the machine finishes the frame it is making, at most.
        var drawn = emulator.DrawnFrames;
        var frames = controller.FrameCount;
        // The machine's own count: the controller's waits for the UI thread, which is here.
        var made = machine.Frames;
        Assert.True(SpinWait.SpinUntil(() => machine.Frames - made >= 6, TimeSpan.FromSeconds(30)), "no frames");
        controller.Pause();
        Dispatcher.UIThread.RunJobs();
        window.CaptureRenderedFrame()?.Dispose();

        Assert.True(controller.FrameCount - frames >= 5, $"{controller.FrameCount - frames} frames");
        Assert.InRange(emulator.DrawnFrames - drawn, 1, 2);
        Assert.True(emulator.LastDrawnFrame >= controller.FrameCount - 1, $"{emulator.LastDrawnFrame} drawn, {controller.FrameCount} reported");
        window.Close();
    }
}
