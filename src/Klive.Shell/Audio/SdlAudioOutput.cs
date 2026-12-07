using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using SDL;
using static SDL.SDL3;

namespace Klive.Shell.Audio;

/// <summary>
/// The audio device, through SDL3 (ZX Spectrum 48K plan, A1): only SDL's audio is started, so it
/// leaves Avalonia's windows alone. It plays the default output at its own rate, in 32-bit float
/// stereo; SDL's audio thread asks for samples, which come from the <see cref="AudioRing"/>.
/// </summary>
/// <remarks>
/// SDL picks the system's audio (Core Audio, WASAPI, PipeWire, PulseAudio or ALSA). The caller can
/// name another driver: the tests name <c>dummy</c>, which takes the samples in real time and
/// plays nothing.
/// </remarks>
public sealed unsafe class SdlAudioOutput : IAudioOutput
{
    /* The device's buffer, in sample frames: about 11 ms at 48 kHz, as the current IDE's output */
    private const string DeviceSampleFrames = "512";
    private const int FallbackRate = 48_000;

    private readonly SDL_AudioStream* _stream;
    private GCHandle _self;
    private float[] _buffer = new float[2048];
    private volatile AudioRing? _ring;
    private bool _disposed;

    private SdlAudioOutput(SDL_AudioStream* stream, int sampleRate)
    {
        _stream = stream;
        SampleRate = sampleRate;
    }

    /// <inheritdoc/>
    public int SampleRate { get; }

    /// <summary>The name of the SDL audio driver in use, such as <c>coreaudio</c> or <c>dummy</c>.</summary>
    public static string? DriverName => SDL_GetCurrentAudioDriver();

    /// <summary>
    /// Opens the default audio output; <see langword="null"/>, with the reason in
    /// <paramref name="error"/>, where there is none (a machine with no sound device, a missing
    /// library). The IDE runs on without sound then. <paramref name="driver"/> names the SDL
    /// audio driver; SDL picks the system's if it is <see langword="null"/>.
    /// </summary>
    public static SdlAudioOutput? TryOpen(out string? error, string? driver = null)
    {
        try
        {
            if (driver is not null)
            {
                SetHint("SDL_AUDIO_DRIVER", driver);
            }
            SetHint("SDL_APP_NAME", "Klive IDE");
            SetHint("SDL_AUDIO_DEVICE_SAMPLE_FRAMES", DeviceSampleFrames);
            if (!SDL_InitSubSystem(SDL_InitFlags.SDL_INIT_AUDIO))
            {
                error = SDL_GetError();
                return null;
            }

            // The device's own rate, so SDL does not resample.
            SDL_AudioSpec deviceSpec;
            int sampleFrames;
            var rate = SDL_GetAudioDeviceFormat(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &deviceSpec, &sampleFrames)
                && deviceSpec.freq > 0
                    ? deviceSpec.freq
                    : FallbackRate;
            var spec = new SDL_AudioSpec { format = SDL_AudioFormat.SDL_AUDIO_F32LE, channels = 2, freq = rate };
            var stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, null, IntPtr.Zero);
            if (stream is null)
            {
                error = SDL_GetError();
                SDL_QuitSubSystem(SDL_InitFlags.SDL_INIT_AUDIO);
                return null;
            }

            var output = new SdlAudioOutput(stream, rate);
            output._self = GCHandle.Alloc(output);
            // The callback finds its output through the handle; the stream starts paused.
            SDL_SetAudioStreamGetCallback(stream, &Fill, GCHandle.ToIntPtr(output._self));
            error = null;
            return output;
        }
        catch (DllNotFoundException e)
        {
            error = e.Message;
            return null;
        }
    }

    /// <inheritdoc/>
    public AudioRing CreateRing(double samplesPerFrame)
    {
        var ring = new AudioRing(samplesPerFrame);
        _ring = ring;
        return ring;
    }

    /// <inheritdoc/>
    public void Play()
    {
        if (!_disposed)
        {
            SDL_ResumeAudioStreamDevice(_stream);
        }
    }

    /// <inheritdoc/>
    public void Pause()
    {
        if (_disposed)
        {
            return;
        }
        SDL_PauseAudioStreamDevice(_stream);
        SDL_ClearAudioStream(_stream);
        _ring?.Reset();
    }

    /// <inheritdoc/>
    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }
        _disposed = true;
        // Destroying the stream waits for a callback that runs, and none comes after it.
        SDL_DestroyAudioStream(_stream);
        SDL_QuitSubSystem(SDL_InitFlags.SDL_INIT_AUDIO);
        _self.Free();
    }

    private static void SetHint(string name, string value)
    {
        var bytes = stackalloc byte[256];
        var nameLength = Utf8(name, new Span<byte>(bytes, 128));
        var valueLength = Utf8(value, new Span<byte>(bytes + 128, 128));
        if (nameLength >= 0 && valueLength >= 0)
        {
            SDL_SetHint(bytes, bytes + 128);
        }

        static int Utf8(string text, Span<byte> target)
        {
            var length = System.Text.Encoding.UTF8.GetBytes(text, target[..^1]);
            target[length] = 0;
            return length;
        }
    }

    /* SDL's audio thread asks for `additional` bytes more */
    [UnmanagedCallersOnly(CallConvs = [typeof(CallConvCdecl)])]
    private static void Fill(IntPtr userdata, SDL_AudioStream* stream, int additional, int total)
    {
        if (userdata == IntPtr.Zero || additional <= 0 || GCHandle.FromIntPtr(userdata).Target is not SdlAudioOutput output)
        {
            return;
        }
        var values = additional / sizeof(float);
        if (output._buffer.Length < values)
        {
            output._buffer = new float[values];
        }
        var buffer = output._buffer.AsSpan(0, values);
        if (output._ring is { } ring)
        {
            ring.Read(buffer);
        }
        else
        {
            buffer.Clear();
        }
        fixed (float* data = buffer)
        {
            SDL_PutAudioStreamData(stream, (IntPtr)data, values * sizeof(float));
        }
    }
}
