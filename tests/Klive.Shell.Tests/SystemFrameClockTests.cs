using System.Diagnostics;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The real frame clock on the system the tests run on (performance plan, step 8).</summary>
public sealed class SystemFrameClockTests
{
    [Fact]
    public void Frames_start_at_their_time_and_on_average_less_than_3_ms_late()
    {
        using var clock = new SystemFrameClock();
        using var wake = new AutoResetEvent(false);
        var frame = clock.Frequency / 50;
        var deadline = clock.Now;
        var late = new List<double>();
        for (var i = 0; i < 15; i++)
        {
            deadline += frame;
            clock.WaitUntil(deadline, wake);
            var now = clock.Now;
            Assert.True(now >= deadline, "The wait ended before its deadline.");
            late.Add((now - deadline) * 1000.0 / clock.Frequency);
        }

        // A plain wait ends on a timer tick on Windows (15.6 ms) and 2-3 ms late on macOS.
        Assert.True(late.Average() < 3, $"{late.Average():F2} ms late on average, at most {late.Max():F2} ms");
        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 17134))
        {
            Assert.True(clock.UsesHighResolutionTimer);
        }
    }

    [Fact]
    public void A_wake_ends_the_wait_at_once()
    {
        using var clock = new SystemFrameClock();
        using var wake = new AutoResetEvent(false);
        using var timer = new Timer(_ => wake.Set(), null, 50, Timeout.Infinite);

        var started = Stopwatch.StartNew();
        clock.WaitUntil(clock.Now + (5 * clock.Frequency), wake);

        Assert.InRange(started.ElapsedMilliseconds, 0, 2_000);
    }
}
