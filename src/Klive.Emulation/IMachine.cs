namespace Klive.Emulation;

/// <summary>
/// What the IDE needs of an emulated machine to run it (ZX Spectrum 48K plan, R2): frames, the
/// picture, the sound, the memory and the keys. A machine is not thread-safe: one thread drives it at a time.
/// </summary>
public interface IMachine
{
    /// <summary>The base clock frequency in Hz.</summary>
    int BaseClockFrequency { get; }

    /// <summary>The tacts of a frame at the base clock; a frame lasts this many clock periods.</summary>
    int TactsInFrame { get; }

    /// <summary>The clock multiplier the next frame runs with; a frame then holds that many times the tacts.</summary>
    int TargetClockMultiplier { get; set; }

    /// <summary>The frames completed since the reset.</summary>
    long Frames { get; }

    /// <summary>The picture's width in pixels, with the border.</summary>
    int ScreenWidth { get; }

    /// <summary>The picture's height in pixels, with the border.</summary>
    int ScreenHeight { get; }

    /// <summary>
    /// A pixel's width against its height, as the picture is to be shown: 1 for a square one, 0.5 for the
    /// Timex machines', which draw two for each of the Spectrum's. Any thread may read it: a machine's never changes.
    /// </summary>
    double PixelAspectRatio => 1;

    /// <summary>The picture as ARGB words, <see cref="ScreenWidth"/> a line, from <see cref="PixelBufferStartOffset"/>.</summary>
    ReadOnlySpan<uint> PixelBuffer { get; }

    /// <summary>Where the picture's first line starts in <see cref="PixelBuffer"/>.</summary>
    int PixelBufferStartOffset { get; }

    /// <summary>
    /// The last frame's sound: 16-bit samples, left and right interleaved, at the rate
    /// <see cref="SetAudioSampleRate"/> set.
    /// </summary>
    ReadOnlySpan<short> AudioSamples { get; }

    /// <summary>Sets the rate the machine makes its samples at: the host's audio device's (A2).</summary>
    void SetAudioSampleRate(int rate);

    /// <summary>Power-on: the machine starts from scratch.</summary>
    void HardReset();

    /// <summary>Runs the machine to the end of its current frame.</summary>
    void ExecuteFrame();

    /// <summary>The CPU's program counter: where the machine is, for the IDE to show.</summary>
    ushort ProgramCounter { get; }

    /// <summary>Reads the memory as the IDE sees it, with no side effect on the machine.</summary>
    byte ReadMemory(int address);

    /// <summary>Presses or releases a key of the machine's keyboard, by the machine's own number.</summary>
    void SetKeyStatus(int key, bool down);
}
