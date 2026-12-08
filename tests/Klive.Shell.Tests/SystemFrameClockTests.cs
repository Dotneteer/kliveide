using System.Diagnostics;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>
/// The real frame clock on the system the tests run on (performance plan, step 8). How late it
/// wakes is measured by hand: CI's shared machines wake threads 10 ms late and more.
/// </summary>
public sealed class SystemFrameClockTests
{
    [Fact]
    public void A_wait_never_ends_before_its_deadline_and_does_end()
    {
        using var clock = new SystemFrameClock();
        using var wake = new AutoResetEvent(false);
        var frame = clock.Frequency / 50;
        var deadline = clock.Now;
        for (var i = 0; i < 15; i++)
        {
            deadline += frame;
            clock.WaitUntil(deadline, wake);
            var now = clock.Now;
            Assert.True(now >= deadline, "The wait ended before its deadline.");
            Assert.True(now - deadline < clock.Frequency, "The wait ended a second or more late.");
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

    [Fact]
    public void Windows_10_version_1803_and_later_wait_on_a_high_resolution_timer()
    {
        using var clock = new SystemFrameClock();

        Assert.Equal(OperatingSystem.IsWindowsVersionAtLeast(10, 0, 17134), clock.UsesHighResolutionTimer);
    }
}
