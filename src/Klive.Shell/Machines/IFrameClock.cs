using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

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
/// The real clock: <see cref="Stopwatch"/>. It waits without spinning (performance plan, step 8),
/// in the way that is accurate on each system.
/// </summary>
/// <remarks>
/// <para>
/// On Windows, a plain wait ends on a timer tick, about 15.6 ms. The clock waits on a
/// high-resolution waitable timer instead, accurate to about half a millisecond. Windows before 10
/// version 1803 has none; there the clock sleeps until 2 ms before the deadline and yields the
/// processor for the rest.
/// </para>
/// <para>
/// On macOS a wait ends late by about a sixth of its length (timer coalescing): 2-3 ms for a
/// frame's 17 ms, but a quarter of a millisecond for 1 ms. So the clock waits half the time left,
/// again and again, and ends with a 1 ms wait. Frames start about 0.6 ms late, at most about
/// 1.3 ms, for 0.5 % of a core; spinning the last 2 ms cost 3-4 % of a core and still started
/// frames up to 6 ms late. Linux waits accurately, and the halving costs it a few wake-ups a frame.
/// </para>
/// </remarks>
public sealed partial class SystemFrameClock : IFrameClock, IDisposable
{
    private const int SpinMilliseconds = 2;

    /* Windows only: the high-resolution timer, and the wait's two handles (the wake first) */
    private readonly WaitableTimer? _timer;
    private readonly WaitHandle[] _handles = new WaitHandle[2];

    /// <summary>Creates the clock; on Windows, with its timer.</summary>
    public SystemFrameClock()
    {
        if (OperatingSystem.IsWindows())
        {
            _timer = WaitableTimer.TryCreate();
        }
        if (_timer is not null)
        {
            _handles[1] = _timer;
        }
    }

    /// <summary>Whether the clock waits on a high-resolution timer: Windows 10 version 1803 and later.</summary>
    public bool UsesHighResolutionTimer => _timer is not null;

    /// <inheritdoc/>
    public long Frequency => Stopwatch.Frequency;

    /// <inheritdoc/>
    public long Now => Stopwatch.GetTimestamp();

    /// <inheritdoc/>
    public void WaitUntil(long deadline, WaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(wake);
        if (_timer is not null)
        {
            WaitOnTimer(deadline, wake);
        }
        else if (OperatingSystem.IsWindows())
        {
            SleepThenYield(deadline, wake);
        }
        else
        {
            WaitHalving(deadline, wake);
        }
    }

    /// <summary>Frees the Windows timer.</summary>
    public void Dispose() => _timer?.Dispose();

    private void WaitOnTimer(long deadline, WaitHandle wake)
    {
        _handles[0] = wake;
        long remaining;
        while ((remaining = deadline - Now) > 0)
        {
            _timer!.Start(remaining * 10_000_000 / Frequency);
            if (WaitHandle.WaitAny(_handles) == 0)
            {
                return;
            }
        }
    }

    private void WaitHalving(long deadline, WaitHandle wake)
    {
        long remaining;
        while ((remaining = deadline - Now) > 0)
        {
            var milliseconds = remaining * 1000 / Frequency;
            if (wake.WaitOne(milliseconds >= 2 ? (int)(milliseconds / 2) : 1))
            {
                return;
            }
        }
    }

    /* Windows without a high-resolution timer: a sleep can end a timer tick late */
    private void SleepThenYield(long deadline, WaitHandle wake)
    {
        long remaining;
        while ((remaining = deadline - Now) > 0)
        {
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

    /* A Windows high-resolution waitable timer, as a wait handle WaitHandle.WaitAny can take */
    private sealed partial class WaitableTimer : WaitHandle
    {
        private const uint CreateWaitableTimerHighResolution = 0x00000002;
        private const uint TimerAllAccess = 0x001F0003;

        private WaitableTimer(SafeWaitHandle handle) => SafeWaitHandle = handle;

        /* Null where Windows has no high-resolution timer */
        public static WaitableTimer? TryCreate()
        {
            var handle = CreateWaitableTimerExW(IntPtr.Zero, IntPtr.Zero, CreateWaitableTimerHighResolution, TimerAllAccess);
            if (handle.IsInvalid)
            {
                handle.Dispose();
                return null;
            }
            return new WaitableTimer(handle);
        }

        /* Signals once, `ticks100ns` from now */
        public void Start(long ticks100ns)
        {
            // A negative due time is relative to now.
            var due = -Math.Max(1, ticks100ns);
            if (!SetWaitableTimer(SafeWaitHandle, ref due, 0, IntPtr.Zero, IntPtr.Zero, false))
            {
                throw new InvalidOperationException($"SetWaitableTimer failed: {Marshal.GetLastPInvokeError()}");
            }
        }

        [LibraryImport("kernel32.dll", SetLastError = true)]
        private static partial SafeWaitHandle CreateWaitableTimerExW(IntPtr attributes, IntPtr name, uint flags, uint access);

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool SetWaitableTimer(
            SafeWaitHandle timer, ref long dueTime, int period, IntPtr completionRoutine, IntPtr argument,
            [MarshalAs(UnmanagedType.Bool)] bool resume);
    }
}
