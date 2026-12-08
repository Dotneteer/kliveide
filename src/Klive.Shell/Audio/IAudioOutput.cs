namespace Klive.Shell.Audio;

/// <summary>
/// Where the machine's sound goes (ZX Spectrum 48K plan, A1, A2): an audio device that reads its
/// <see cref="AudioRing"/>. The machine's controller writes the ring and starts and stops the
/// device with the machine.
/// </summary>
public interface IAudioOutput : IDisposable
{
    /// <summary>The device's rate, in samples a second; the machine makes its samples at it.</summary>
    int SampleRate { get; }

    /// <summary>Makes the ring for frames of <paramref name="samplesPerFrame"/> sample pairs; the device reads it from now on.</summary>
    AudioRing CreateRing(double samplesPerFrame);

    /// <summary>The device plays: the machine runs.</summary>
    void Play();

    /// <summary>The device stops asking for samples: the machine is paused or stopped.</summary>
    void Pause();
}
