// Ported from the current Klive IDE's
// src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-audio-channels.c, commit f0f84414ca (ZX
// Spectrum 48K plan, N2, N7). The sound sources one by one, for the audio mixer: a gain per source,
// applied in a "heard" mix beside the machine's own, and a tap of every source's level before its
// gain. Both are host settings, not machine state.

namespace Klive.Emulation.Spectrum;

public abstract partial class ZxSpectrumCore
{
    /// <summary>The beeper's channel.</summary>
    public const int AudioChannelBeeper = 0;

    /// <summary>The MIC output's channel.</summary>
    public const int AudioChannelMic = 1;

    /// <summary>The tape's channel: the EAR line while a tape loads.</summary>
    public const int AudioChannelTape = 2;

    /// <summary>The AY's channel A, silent on a machine without one.</summary>
    public const int AudioChannelAyA = 3;

    /// <summary>The AY's channel B.</summary>
    public const int AudioChannelAyB = 4;

    /// <summary>The AY's channel C.</summary>
    public const int AudioChannelAyC = 5;

    /// <summary>How many channels the family has.</summary>
    public const int AudioChannels = 6;

    /* At least every Spectrum core's audio sample capacity */
    private protected const int AudioTapCapacity = 2048;

    /* The highest gain the host may set, x4 */
    private const int AudioMaxGainMilli = 4000;

    private readonly double[] _audioChannelGain = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0];
    private readonly int[] _audioChannelGainMilli = [1000, 1000, 1000, 1000, 1000, 1000];

    /* Every gain is 1000: the beeper takes its original path, bit for bit */
    private bool _audioGainsUnity = true;
    private bool _audioTapsEnabled;
    private readonly short[] _audioTaps = new short[AudioTapCapacity * AudioChannels];

    /* The heard mix: interleaved left and right words, and its DC filter's state */
    private readonly short[] _audioHeardSamples = new short[AudioTapCapacity * 2];
    private double _audioHeardDcPrevInputLeft;
    private double _audioHeardDcPrevInputRight;
    private double _audioHeardDcPrevOutputLeft;
    private double _audioHeardDcPrevOutputRight;

    /// <summary>
    /// Each sample's level of every channel before its gain, <see cref="AudioChannels"/> words a
    /// sample, while <see cref="SetAudioTapsEnabled"/> is on.
    /// </summary>
    public ReadOnlySpan<short> AudioTaps => _audioTaps.AsSpan(0, _audioSampleCount * AudioChannels);

    private void AudioResetHeard()
    {
        _audioHeardDcPrevInputLeft = 0.0;
        _audioHeardDcPrevInputRight = 0.0;
        _audioHeardDcPrevOutputLeft = 0.0;
        _audioHeardDcPrevOutputRight = 0.0;
        Array.Clear(_audioHeardSamples);
    }

    /// <summary>Sets a channel's gain in thousandths: 1000 is unity, 0 mutes, 4000 at most.</summary>
    public void SetAudioChannelGain(int channel, int milli)
    {
        if ((uint)channel >= AudioChannels)
        {
            return;
        }
        milli = Math.Clamp(milli, 0, AudioMaxGainMilli);
        _audioChannelGainMilli[channel] = milli;
        _audioChannelGain[channel] = milli / 1000.0;
        var unity = true;
        for (var i = 0; i < AudioChannels; i++)
        {
            if (_audioChannelGainMilli[i] != 1000)
            {
                unity = false;
            }
        }
        _audioGainsUnity = unity;
    }

    /// <summary>A channel's gain in thousandths, or 0 for an unknown channel.</summary>
    public int GetAudioChannelGain(int channel) =>
        (uint)channel < AudioChannels ? _audioChannelGainMilli[channel] : 0;

    /// <summary>Switches the taps on or off.</summary>
    public void SetAudioTapsEnabled(bool enabled) => _audioTapsEnabled = enabled;

    /* One source's level for the tap, at the mix's scale */
    private static short AudioTapWord(double level, double scale)
    {
        var value = level * scale;
        if (value > 32767.0)
        {
            return 32767;
        }
        if (value < -32768.0)
        {
            return -32768;
        }
        return (short)value;
    }
}
