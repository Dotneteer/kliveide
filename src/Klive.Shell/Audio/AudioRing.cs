namespace Klive.Shell.Audio;

/// <summary>
/// The samples between the machine thread and the audio device (ZX Spectrum 48K plan, A2): the
/// current Klive IDE's <c>Sampling.worklet.js</c>, with its rules, and a nudge for the frame timing.
/// </summary>
/// <remarks>
/// <para>
/// The machine writes a frame of samples after each frame; the device's callback reads what it
/// needs. Playback holds back <see cref="FramesDelayed"/> frames at the start and after running
/// dry, to absorb the jitter of both sides; it drops the oldest samples beyond
/// <see cref="MaxLagFrames"/>, to keep the latency bounded. Running dry fades the last value out
/// instead of cutting it, and playing again fades in, so neither clicks. A lone frame (the machine
/// stopped after it) plays after <see cref="LoneWaitFrames"/> frames' time.
/// </para>
/// <para>
/// The machine's clock and the device's never run at quite the same rate, so the queue drifts.
/// <see cref="PaceFactor"/> tells the machine thread to make its frames a little longer when the
/// queue grows and a little shorter when it shrinks, at most <see cref="MaxNudge"/>: the queue
/// stays near its target and the sound plays on without gaps or skips.
/// </para>
/// <para>
/// One writer and one reader, each on its own thread; a lock guards the ring. Nothing allocates
/// after the constructor.
/// </para>
/// </remarks>
public sealed class AudioRing
{
    /// <summary>The ring's size, in frames.</summary>
    public const int FramesBuffered = 8;

    /// <summary>The frames held back before playing: at the start and after running dry.</summary>
    public const int FramesDelayed = 3;

    /// <summary>The frames queued beyond which the oldest are dropped.</summary>
    public const int MaxLagFrames = 5;

    /// <summary>The frames' time with nothing new after which a lone frame plays.</summary>
    public const int LoneWaitFrames = 2;

    /// <summary>The most the frame timing is nudged: 1%.</summary>
    public const double MaxNudge = 0.01;

    /// <summary>The queue the nudge aims at, in frames, measured as a frame is written.</summary>
    public const double TargetFrames = FramesDelayed + 0.5;

    /* The held value's decay per sample while dry, and the fade-in's length (about 2 ms) */
    private const float DryDecay = 0.995f;
    private const int FadeInSamples = 96;

    /* The nudge per frame of the queue's error, and how fast the measured level follows */
    private const double NudgeGain = 0.01;
    private const double LevelSmoothing = 0.05;

    private readonly Lock _lock = new();
    private readonly float[] _ring;
    private readonly int _valuesPerFrame;
    private readonly int _primeValues;
    private int _writeIndex;
    private int _readIndex;
    private int _available;
    private bool _priming;
    private float _lastLeft;
    private float _lastRight;
    private int _pairsSinceStore;
    private int _fadeIn;
    private double _level;

    /// <summary>A ring for frames of <paramref name="samplesPerFrame"/> sample pairs, which may be fractional.</summary>
    public AudioRing(double samplesPerFrame)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(samplesPerFrame);
        SamplesPerFrame = samplesPerFrame;
        // Interleaved values (left, right) a frame, rounded up by a sample.
        _valuesPerFrame = ((int)Math.Floor(samplesPerFrame) + 1) * 2;
        _ring = new float[_valuesPerFrame * FramesBuffered];
        // A frame's count is fractional: a frame can be a sample or two short of the rounded-up size.
        _primeValues = FramesDelayed * (_valuesPerFrame - 8);
        Reset();
    }

    /// <summary>The sample pairs a frame holds.</summary>
    public double SamplesPerFrame { get; }

    /// <summary>The frames queued and not played yet.</summary>
    public double QueuedFrames
    {
        get
        {
            lock (_lock)
            {
                return (double)_available / _valuesPerFrame;
            }
        }
    }

    /// <summary>Whether it is holding back frames before playing.</summary>
    public bool IsPriming
    {
        get
        {
            lock (_lock)
            {
                return _priming;
            }
        }
    }

    /// <summary>How many times playback ran dry since the last <see cref="Reset"/>.</summary>
    public int DryRuns { get; private set; }

    /// <summary>How many times the oldest samples were dropped since the last <see cref="Reset"/>.</summary>
    public int Trims { get; private set; }

    /// <summary>
    /// How much longer than its nominal time the machine's next frame should last: above 1 when
    /// the queue is above its target, below 1 when under it, and 1 before the first frame.
    /// </summary>
    public double PaceFactor
    {
        get
        {
            lock (_lock)
            {
                if (_level < 0)
                {
                    return 1;
                }
                return 1 + Math.Clamp((_level - TargetFrames) * NudgeGain, -MaxNudge, MaxNudge);
            }
        }
    }

    /// <summary>Empties the ring: the start, a pause or a stop. Playback primes again.</summary>
    public void Reset()
    {
        lock (_lock)
        {
            Array.Clear(_ring);
            _writeIndex = 0;
            _readIndex = 0;
            _available = 0;
            _priming = true;
            _lastLeft = 0;
            _lastRight = 0;
            _pairsSinceStore = 0;
            _fadeIn = 0;
            _level = -1;
            DryRuns = 0;
            Trims = 0;
        }
    }

    /// <summary>
    /// Queues a frame's samples, 16-bit left and right interleaved, at <paramref name="gain"/>
    /// (the sound level, 0 to 1). The machine thread calls it after each frame.
    /// </summary>
    public void Write(ReadOnlySpan<short> samples, float gain)
    {
        lock (_lock)
        {
            var length = _ring.Length;
            // A batch larger than the ring can only keep its newest part.
            var start = samples.Length > length ? (samples.Length - length) & ~1 : 0;
            var scale = gain / 32768f;
            for (var i = start; i < samples.Length; i++)
            {
                _ring[_writeIndex++] = samples[i] * scale;
                if (_writeIndex >= length)
                {
                    _writeIndex = 0;
                }
            }
            _available += samples.Length - start;

            // The latency stays bounded: the oldest audio beyond MaxLagFrames goes.
            var maxValues = MaxLagFrames * _valuesPerFrame;
            if (_available > maxValues)
            {
                _readIndex = (_readIndex + (_available - maxValues)) % length;
                _available = maxValues;
                Trims++;
            }
            _pairsSinceStore = 0;
            if (_priming && _available >= _primeValues)
            {
                StartPlaying();
            }

            var queued = (double)_available / _valuesPerFrame;
            _level = _level < 0 ? queued : _level + ((queued - _level) * LevelSmoothing);
        }
    }

    /// <summary>
    /// Fills <paramref name="output"/> with left and right values interleaved, from -1 to 1. The
    /// audio device's thread calls it.
    /// </summary>
    public void Read(Span<float> output)
    {
        lock (_lock)
        {
            for (var i = 0; i + 1 < output.Length; i += 2)
            {
                NextPair();
                output[i] = _lastLeft;
                output[i + 1] = _lastRight;
            }
        }
    }

    /* Ends priming; the output fades in from silence rather than stepping to the first sample */
    private void StartPlaying()
    {
        _priming = false;
        _fadeIn = 0;
    }

    /* The next pair into _lastLeft and _lastRight, or the held one faded out when dry */
    private void NextPair()
    {
        _pairsSinceStore++;
        // A lone frame, one and then nothing, would wait forever for the next.
        if (_priming && _available >= 2 && _pairsSinceStore * 2 >= LoneWaitFrames * _valuesPerFrame)
        {
            StartPlaying();
        }
        if (_priming || _available < 2)
        {
            if (!_priming)
            {
                DryRuns++;
            }
            // Dry: wait for the held-back frames again, so a machine a little slower than real
            // time is heard with gaps rather than as a stutter.
            _priming = true;
            _lastLeft *= DryDecay;
            _lastRight *= DryDecay;
            return;
        }
        var gain = _fadeIn < FadeInSamples ? (float)++_fadeIn / FadeInSamples : 1f;
        _lastLeft = _ring[_readIndex++] * gain;
        _lastRight = _ring[_readIndex++] * gain;
        if (_readIndex >= _ring.Length)
        {
            _readIndex = 0;
        }
        _available -= 2;
    }
}
