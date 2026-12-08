// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-beeper.c,
// commit f0f84414ca (ZX Spectrum 48K plan, N2, N7): the beeper's audio. A sample is the exact
// average of the EAR and MIC levels over its window, through a DC-blocking filter, as the real
// machine's capacitor couples it. The C file's SP48_AUDIO_* hooks, which a machine with an AY
// fills, are the virtual methods at the end; they are zero here.

namespace Klive.Emulation.Spectrum;

public abstract partial class ZxSpectrumCore
{
    private const double AudioDcCutoffHz = 1.4;
    private const double AudioTwoPi = 6.28318530717958647692;

    private static short ClampAudioWord(double value)
    {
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

    private double AudioDcFilterAlpha()
    {
        var rate = _audioSampleRate == 0 ? (double)DefaultSampleRate : _audioSampleRate;
        var x = AudioTwoPi * AudioDcCutoffHz / rate;
        var x2 = x * x;
        var x3 = x2 * x;
        return 1.0 / (1.0 + x + (0.5 * x2) + (x3 / 6.0));
    }

    private static double MixedBeeperLevel(byte ear, byte mic) =>
        ((mic != 0 ? 1 : 0) | (ear != 0 ? 2 : 0)) switch
        {
            1 => 0.33,
            2 => 0.66,
            3 => 1.0,
            _ => 0.0,
        };

    private byte EffectiveAudioEarBit() => _tapeMode == TapeModeLoad ? _tapeEarBit : _earBit;

    /* The C core caps the floor at 2^32 - 1; a 64-bit counter needs no cap (N5) */
    private void UpdateNextAudioSampleTactFloor() => _audioNextSampleTactFloor = (long)_audioNextSampleTact;

    private void ResetAudioAccumulator()
    {
        _audioAccumulatedEar = 0.0;
        _audioAccumulatedMic = 0.0;
        _audioAccumulatedTacts = 0.0;
        _audioLastLevelChangeTact = _tacts;
        _audioSampleWindowStartTact = _tacts;
        _audioSampleWindowStartEar = EffectiveAudioEarBit();
        _audioSampleWindowStartMic = _micBit;
        _audioTransitionCount = 0;
    }

    private protected void ResetAudio()
    {
        _audioSampleCount = 0;
        _audioSampleLength = (double)_baseClockFrequency / _audioSampleRate;
        _audioNextSampleTact = _audioSampleLength * _clockMultiplier;
        UpdateNextAudioSampleTactFloor();
        _dcFilterPrevInputLeft = 0.0;
        _dcFilterPrevInputRight = 0.0;
        _dcFilterPrevOutputLeft = 0.0;
        _dcFilterPrevOutputRight = 0.0;
        ResetAudioAccumulator();
        Array.Clear(_audioSamples);
        AudioResetHeard();
    }

    private protected void BeginAudioFrame()
    {
        _audioSampleCount = 0;
        ResetAudioAccumulator();
    }

    private void RecordAudioTransition(long tact, byte ear, byte mic)
    {
        if (_audioTransitionCount >= AudioTransitionCapacity)
        {
            _diagnosticFlags |= 0x00000001u;
            return;
        }
        var index = _audioTransitionCount++;
        _audioTransitionTacts[index] = tact;
        _audioTransitionEar[index] = ear != 0 ? (byte)1 : (byte)0;
        _audioTransitionMic[index] = mic != 0 ? (byte)1 : (byte)0;
        _audioLastLevelChangeTact = tact;
    }

    private void DiscardAudioTransitions(int count)
    {
        if (count == 0)
        {
            return;
        }
        if (count >= _audioTransitionCount)
        {
            _audioTransitionCount = 0;
            return;
        }
        var remaining = _audioTransitionCount - count;
        Array.Copy(_audioTransitionTacts, count, _audioTransitionTacts, 0, remaining);
        Array.Copy(_audioTransitionEar, count, _audioTransitionEar, 0, remaining);
        Array.Copy(_audioTransitionMic, count, _audioTransitionMic, 0, remaining);
        _audioTransitionCount = remaining;
    }

    /*
     * The window's mixed level, and in `stateShare` the share of the window each EAR/MIC state took
     * (index: MIC bit 0, EAR bit 1), which the audio mixer's gains and taps are computed from.
     */
    private double GetExactWindowAudioSample(double sampleEndTact, Span<double> stateShare)
    {
        var sampleStartTact = _audioSampleWindowStartTact;
        stateShare.Clear();
        if (sampleEndTact <= sampleStartTact)
        {
            var earNow = EffectiveAudioEarBit();
            stateShare[(_micBit != 0 ? 1 : 0) | (earNow != 0 ? 2 : 0)] = 1.0;
            return MixedBeeperLevel(earNow, _micBit);
        }

        var cursor = sampleStartTact;
        var ear = _audioSampleWindowStartEar;
        var mic = _audioSampleWindowStartMic;
        var totalMixed = 0.0;
        var consumed = 0;
        while (consumed < _audioTransitionCount)
        {
            double transitionTact = _audioTransitionTacts[consumed];
            if (transitionTact >= sampleEndTact)
            {
                break;
            }
            var clippedTact = transitionTact < cursor ? cursor : transitionTact;
            var duration = clippedTact - cursor;
            if (duration > 0.0)
            {
                totalMixed += MixedBeeperLevel(ear, mic) * duration;
                stateShare[(mic != 0 ? 1 : 0) | (ear != 0 ? 2 : 0)] += duration;
            }
            cursor = clippedTact;
            ear = _audioTransitionEar[consumed];
            mic = _audioTransitionMic[consumed];
            consumed++;
        }

        var finalDuration = sampleEndTact - cursor;
        if (finalDuration > 0.0)
        {
            totalMixed += MixedBeeperLevel(ear, mic) * finalDuration;
            stateShare[(mic != 0 ? 1 : 0) | (ear != 0 ? 2 : 0)] += finalDuration;
        }

        DiscardAudioTransitions(consumed);
        _audioSampleWindowStartTact = sampleEndTact;
        _audioSampleWindowStartEar = ear;
        _audioSampleWindowStartMic = mic;

        var totalTacts = sampleEndTact - sampleStartTact;
        var mixed = totalTacts > 0.0 ? totalMixed / totalTacts : MixedBeeperLevel(ear, mic);
        for (var i = 0; i < 4; i++)
        {
            stateShare[i] = totalTacts > 0.0 ? stateShare[i] / totalTacts : 0.0;
        }
        return mixed;
    }

    /*
     * Runs at every tact step of the CPU: the check stays small enough to inline, and the sample's
     * work is a call only when one is due.
     */
    private protected void SetNextAudioSample()
    {
        if (_tacts >= _audioNextSampleTactFloor)
        {
            TakeAudioSample();
        }
    }

    private void TakeAudioSample()
    {
        if (_tacts < _audioNextSampleTact)
        {
            return;
        }
        if (_audioSampleCount >= AudioSampleCapacity)
        {
            _diagnosticFlags |= 0x00000001u;
            return;
        }

        Span<double> stateShare = stackalloc double[4];
        BeforeAudioSample(_audioNextSampleTact);
        var rawLeft = GetExactWindowAudioSample(_audioNextSampleTact, stateShare);

        /*
         * The audio mixer's taps. The table level splits into an EAR part (0.66) and a MIC part
         * (0.33). While a tape loads, the EAR line carries the tape, so its part is the tape's.
         */
        var earChannel = _tapeMode == TapeModeLoad ? AudioChannelTape : AudioChannelBeeper;
        if (_audioTapsEnabled)
        {
            var tap = _audioTaps.AsSpan(_audioSampleCount * AudioChannels, AudioChannels);
            var earLevel = (stateShare[2] + stateShare[3]) * 0.66;
            tap[AudioChannelBeeper] = earChannel == AudioChannelBeeper ? AudioTapWord(earLevel, _audioSampleScale) : (short)0;
            tap[AudioChannelTape] = earChannel == AudioChannelTape ? AudioTapWord(earLevel, _audioSampleScale) : (short)0;
            tap[AudioChannelMic] = AudioTapWord((stateShare[1] + stateShare[3]) * 0.33, _audioSampleScale);
            tap[AudioChannelAyA] = AudioTapWord(AyChannelAudioLevel(0), _audioSampleScale);
            tap[AudioChannelAyB] = AudioTapWord(AyChannelAudioLevel(1), _audioSampleScale);
            tap[AudioChannelAyC] = AudioTapWord(AyChannelAudioLevel(2), _audioSampleScale);
        }

        /* The beeper and the AY are mixed before the DC-blocking filter, as on the real machines */
        var alpha = AudioDcFilterAlpha();
        var inLeft = rawLeft + AudioExtraLevel();
        // The C core takes the right input from the left level too (`rawLeft + SP48_AUDIO_EXTRA_RIGHT()`).
        var inRight = rawLeft + AudioExtraLevel();
        var outLeft = inLeft - _dcFilterPrevInputLeft + (alpha * _dcFilterPrevOutputLeft);
        var outRight = inRight - _dcFilterPrevInputRight + (alpha * _dcFilterPrevOutputRight);
        _dcFilterPrevInputLeft = inLeft;
        _dcFilterPrevInputRight = inRight;
        _dcFilterPrevOutputLeft = outLeft;
        _dcFilterPrevOutputRight = outRight;
        _audioSamples[_audioSampleCount * 2] = ClampAudioWord(outLeft * _audioSampleScale);
        _audioSamples[(_audioSampleCount * 2) + 1] = ClampAudioWord(outRight * _audioSampleScale);

        /*
         * The heard mix: the same filter on the mix with the mixer's gains. At unity it takes the
         * machine's own input, so it is the same sample, bit for bit.
         */
        var heardLeft = inLeft;
        var heardRight = inRight;
        if (!_audioGainsUnity)
        {
            var earGain = _audioChannelGain[earChannel];
            var micGain = _audioChannelGain[AudioChannelMic];
            var beeper = (stateShare[1] * 0.33 * micGain)
                + (stateShare[2] * 0.66 * earGain)
                + (stateShare[3] * ((2.0 * earGain) + micGain) / 3.0);
            heardLeft = beeper + HeardAudioExtraLevel();
            heardRight = beeper + HeardAudioExtraLevel();
        }
        var heardOutLeft = heardLeft - _audioHeardDcPrevInputLeft + (alpha * _audioHeardDcPrevOutputLeft);
        var heardOutRight = heardRight - _audioHeardDcPrevInputRight + (alpha * _audioHeardDcPrevOutputRight);
        _audioHeardDcPrevInputLeft = heardLeft;
        _audioHeardDcPrevInputRight = heardRight;
        _audioHeardDcPrevOutputLeft = heardOutLeft;
        _audioHeardDcPrevOutputRight = heardOutRight;
        _audioHeardSamples[_audioSampleCount * 2] = ClampAudioWord(heardOutLeft * _audioSampleScale);
        _audioHeardSamples[(_audioSampleCount * 2) + 1] = ClampAudioWord(heardOutRight * _audioSampleScale);
        _audioSampleCount++;
        _audioNextSampleTact += _audioSampleLength * _clockMultiplier;
        UpdateNextAudioSampleTactFloor();
    }

    /*
     * The C file's hooks for a sound source beside the beeper (the AY). Its LEFT and RIGHT hooks are
     * one method here, as every machine that fills them gives both sides the same mono level. They
     * run once a sample, never per tact (`.ai/performance.md`).
     */

    /* SP48_AUDIO_BEFORE_SAMPLE: brings the source up to the sample's end tact */
    private protected virtual void BeforeAudioSample(double sampleEndTact)
    {
    }

    /* SP48_AUDIO_EXTRA_LEFT and _RIGHT: the source's level, added to the beeper's */
    private protected virtual double AudioExtraLevel() => 0.0;

    /* SP48_AUDIO_AY_CHANNEL_LEVEL: an AY channel's level (0-2), for the mixer's taps */
    private protected virtual double AyChannelAudioLevel(int channel) => 0.0;

    /* SP48_AUDIO_HEARD_EXTRA_LEFT and _RIGHT: the source's level with the mixer's gains */
    private protected virtual double HeardAudioExtraLevel() => 0.0;

    /// <summary>Sets the host's audio sample rate; 0 means 44,100 Hz.</summary>
    public void SetAudioSampleRate(int rate)
    {
        _audioSampleRate = rate <= 0 ? DefaultSampleRate : rate;
        _audioSampleLength = (double)_baseClockFrequency / _audioSampleRate;
        _audioNextSampleTact = _audioSampleLength * _clockMultiplier;
        UpdateNextAudioSampleTactFloor();
        _audioSampleCount = 0;
    }
}
