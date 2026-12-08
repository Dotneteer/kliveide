using System.Diagnostics;
using System.Globalization;

namespace Klive.Shell.Machines;

/// <summary>
/// A diagnostic of the machine's frames (ZX Spectrum 48K performance plan, step 1). It shows where
/// a frame's time goes: on the machine thread, in the dispatcher's queue, and on the UI thread. It
/// writes one line a second. It is off unless the <c>KLIVE_FRAME_STATS</c> environment variable is
/// set (<see cref="FromEnvironment"/>), and costs nothing while off.
/// </summary>
/// <remarks>
/// <para>
/// The machine thread records each frame (<see cref="RecordMachineFrame"/>). The UI thread records
/// how long each frame's post waited in the dispatcher's queue (<see cref="RecordPostDelay"/>),
/// each frame's report it handled (<see cref="RecordDraw"/>) and each picture it copied at a
/// render (<see cref="RecordPicture"/>). A lock keeps the two threads apart. The
/// garbage collector's counts, its pause time and the process's allocations are read once a
/// second, when the line is written.
/// </para>
/// <para>
/// The line, with averages and worst values in milliseconds:
/// <c>frames 50 | run 2.41/3.10 | publish 0.05/0.09 | late 0.12/1.30 | post 0.30/2.10 | draw 50
/// 0.80/2.20, picture 50 0.20/0.40 | alloc machine 312 B/frame, UI 2,104 B/draw, process 0.2 MB/s
/// | GC 2/0/0, pause 1.3 ms</c>.
/// </para>
/// </remarks>
public sealed class FrameStatistics
{
    /// <summary>The environment variable that switches the statistics on: any value but empty or <c>0</c>.</summary>
    public const string EnvironmentVariable = "KLIVE_FRAME_STATS";

    private readonly Lock _lock = new();
    private readonly Func<long> _now;
    private readonly long _frequency;
    private readonly Func<GcSnapshot> _gc;
    private readonly Action<string> _write;

    private long _periodStart;
    private GcSnapshot _periodGc;
    private Measure _run;
    private Measure _publish;
    private Measure _late;
    private Measure _post;
    private Measure _draw;
    private Measure _picture;
    private long _machineBytes;
    private long _drawBytes;

    /// <summary>Creates the statistics on the real clock and the real garbage collector, writing to <paramref name="write"/>.</summary>
    public FrameStatistics(Action<string> write)
        : this(write, Stopwatch.GetTimestamp, Stopwatch.Frequency, GcSnapshot.Now)
    {
    }

    /* The tests give a clock and a garbage collector of their own */
    internal FrameStatistics(Action<string> write, Func<long> now, long frequency, Func<GcSnapshot> gc)
    {
        _write = write ?? throw new ArgumentNullException(nameof(write));
        _now = now ?? throw new ArgumentNullException(nameof(now));
        _gc = gc ?? throw new ArgumentNullException(nameof(gc));
        _frequency = frequency;
        _periodStart = _now();
        _periodGc = _gc();
    }

    /// <summary>
    /// The statistics when <see cref="EnvironmentVariable"/> is set, writing to the standard error;
    /// otherwise <see langword="null"/>.
    /// </summary>
    public static FrameStatistics? FromEnvironment() =>
        Environment.GetEnvironmentVariable(EnvironmentVariable) is { Length: > 0 } value && value != "0"
            ? new FrameStatistics(Console.Error.WriteLine)
            : null;

    /// <summary>
    /// Records a frame of the machine thread: how late it started against its time, how long the
    /// machine ran it, how long the picture's handover took, all in milliseconds, and the bytes
    /// the thread allocated for it.
    /// </summary>
    public void RecordMachineFrame(double lateMilliseconds, double runMilliseconds, double publishMilliseconds, long allocatedBytes)
    {
        string? line;
        lock (_lock)
        {
            _late.Add(lateMilliseconds);
            _run.Add(runMilliseconds);
            _publish.Add(publishMilliseconds);
            _machineBytes += allocatedBytes;
            line = TakeLineIfDue();
        }
        Write(line);
    }

    /// <summary>Records how long a frame's report waited in the UI thread's queue, in milliseconds.</summary>
    public void RecordPostDelay(double milliseconds)
    {
        string? line;
        lock (_lock)
        {
            _post.Add(milliseconds);
            line = TakeLineIfDue();
        }
        Write(line);
    }

    /// <summary>
    /// Records a frame's report the UI thread handled: its time in milliseconds, and the bytes the
    /// UI thread allocated for it.
    /// </summary>
    public void RecordDraw(double drawMilliseconds, long allocatedBytes)
    {
        string? line;
        lock (_lock)
        {
            _draw.Add(drawMilliseconds);
            _drawBytes += allocatedBytes;
            line = TakeLineIfDue();
        }
        Write(line);
    }

    /// <summary>
    /// Records a picture the screen copied into its bitmap at a render, in milliseconds: one for
    /// each render that found a newer frame, not one for each frame.
    /// </summary>
    public void RecordPicture(double milliseconds)
    {
        string? line;
        lock (_lock)
        {
            _picture.Add(milliseconds);
            line = TakeLineIfDue();
        }
        Write(line);
    }

    private void Write(string? line)
    {
        if (line is not null)
        {
            _write(line);
        }
    }

    /* Under the lock: the line of the period that ended, and a new period; null before its second is up */
    private string? TakeLineIfDue()
    {
        var now = _now();
        var elapsed = now - _periodStart;
        if (elapsed < _frequency)
        {
            return null;
        }
        var gc = _gc();
        var seconds = (double)elapsed / _frequency;
        var line = string.Create(
            CultureInfo.InvariantCulture,
            $"frames {_run.Count} | run {_run} | publish {_publish} | late {_late} | post {_post} | " +
            $"draw {_draw.Count} {_draw}, picture {_picture.Count} {_picture} | " +
            $"alloc machine {PerItem(_machineBytes, _run.Count):N0} B/frame, UI {PerItem(_drawBytes, _draw.Count):N0} B/draw, " +
            $"process {(gc.AllocatedBytes - _periodGc.AllocatedBytes) / seconds / 1e6:0.0} MB/s | " +
            $"GC {gc.Gen0 - _periodGc.Gen0}/{gc.Gen1 - _periodGc.Gen1}/{gc.Gen2 - _periodGc.Gen2}, " +
            $"pause {(gc.Pause - _periodGc.Pause).TotalMilliseconds:0.0} ms");
        _periodStart = now;
        _periodGc = gc;
        _run = default;
        _publish = default;
        _late = default;
        _post = default;
        _draw = default;
        _picture = default;
        _machineBytes = 0;
        _drawBytes = 0;
        return line;
    }

    private static long PerItem(long total, int count) => count == 0 ? 0 : total / count;

    /* The count, sum and worst of a period's values; prints as "average/worst" */
    private struct Measure
    {
        private double _sum;
        private double _worst;

        public int Count { get; private set; }

        public void Add(double value)
        {
            Count++;
            _sum += value;
            _worst = Math.Max(_worst, value);
        }

        public override readonly string ToString() => Count == 0
            ? "-"
            : string.Create(CultureInfo.InvariantCulture, $"{_sum / Count:0.00}/{_worst:0.00}");
    }
}

/// <summary>The garbage collector's counters at a moment, for <see cref="FrameStatistics"/>.</summary>
/// <param name="Gen0">Generation 0 collections since the process started.</param>
/// <param name="Gen1">Generation 1 collections since the process started.</param>
/// <param name="Gen2">Generation 2 collections since the process started.</param>
/// <param name="Pause">The time the collector has paused the process since it started.</param>
/// <param name="AllocatedBytes">The bytes the process has allocated since it started.</param>
public readonly record struct GcSnapshot(int Gen0, int Gen1, int Gen2, TimeSpan Pause, long AllocatedBytes)
{
    /// <summary>The real collector's counters now.</summary>
    public static GcSnapshot Now() => new(
        GC.CollectionCount(0),
        GC.CollectionCount(1),
        GC.CollectionCount(2),
        GC.GetTotalPauseDuration(),
        GC.GetTotalAllocatedBytes(precise: false));
}
