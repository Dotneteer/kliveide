using System.Diagnostics;

namespace Klive.Shell.Machines;

/// <summary>The machine thread's clock (ZX Spectrum 48K plan, R1); the tests give a fake one.</summary>
public interface IFrameClock
{
    /// <summary>The clock's ticks a second.</summary>
    long Frequency { get; }

    /// <summary>The time now, in ticks.</summary>
    long Now { get; }

    /// <summary>Waits until <paramref name="deadline"/>, or less when <paramref name="wake"/> is signaled.</summary>
    void WaitUntil(long deadline, WaitHandle wake);
}

/// <summary>
/// The real clock: <see cref="Stopwatch"/>. It sleeps until shortly before the deadline, then
/// yields the processor until it comes: a sleep can end later than asked, by up to a timer tick
/// (about 15.6 ms on Windows), and the last part is too short to trust to one.
/// </summary>
public sealed class SystemFrameClock : IFrameClock
{
    private const int SpinMilliseconds = 2;

    /// <inheritdoc/>
    public long Frequency => Stopwatch.Frequency;

    /// <inheritdoc/>
    public long Now => Stopwatch.GetTimestamp();

    /// <inheritdoc/>
    public void WaitUntil(long deadline, WaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(wake);
        while (true)
        {
            var remaining = deadline - Now;
            if (remaining <= 0)
            {
                return;
            }
            var milliseconds = remaining * 1000 / Frequency;
            if (milliseconds > SpinMilliseconds)
            {
                if (wake.WaitOne((int)(milliseconds - SpinMilliseconds)))
                {
                    return;
                }
            }
            else
            {
                if (wake.WaitOne(0))
                {
                    return;
                }
                Thread.Yield();
            }
        }
    }
}
