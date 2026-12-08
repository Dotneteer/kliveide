using System.Globalization;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The emulator's work for each frame (ZX Spectrum 48K performance plan, step 4).</summary>
public sealed class EmulatorStatusTests
{
    [AvaloniaFact]
    public void Frames_refresh_the_status_information_at_most_every_interval_and_a_pause_at_once()
    {
        using var controller = new MachineController(new ZxSpectrum48Machine(), action => Dispatcher.UIThread.Post(action));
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
}
