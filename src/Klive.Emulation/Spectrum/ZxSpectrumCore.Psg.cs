// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-psg.c,
// commit f0f84414ca (ZX Spectrum 128K plan, N1, N4, A1, A2): the AY-3-8912. It follows MAME's
// ay8910_device in AY compatible mode: three output streams, the AY-3-8910's resistor table, the
// legacy normalized output, an envelope step multiplier of 2 and the 17-bit noise LFSR with its /2
// prescaler. The Spectrum 128 routes all three outputs to the speaker at a gain of 0.25.
//
// The C file is included into each machine with an AY; here it is a part of the shared core, which
// a machine with an AY wires to its ports and to the beeper's hooks. The 48K never calls it. The
// Spectrums define SP128_PSG_CHANNEL_TAPS, so the channel taps and the heard mix are always on:
// each channel keeps its own average level a sample for the mixer's taps, and a second sum with the
// mixer's gains is kept for the heard mix. The machine's own sum is untouched by the gains.
//
// The AY catches up with the CPU only when a register is accessed or a sample is taken, never per
// tact (.ai/performance.md).

namespace Klive.Emulation.Spectrum;

public abstract partial class ZxSpectrumCore
{
    /* The host's tacts a prescaler step: the Spectrums' AY runs at the CPU clock / 2 and divides by 8 */
    private const int PsgClockStep = 16;
    private const int PsgEnvelopeStepMask = 0x0f;
    private const double PsgRouteGain = 0.25;

    private const int AyAFine = 0x00;
    private const int AyACoarse = 0x01;
    private const int AyBFine = 0x02;
    private const int AyBCoarse = 0x03;
    private const int AyCFine = 0x04;
    private const int AyCCoarse = 0x05;
    private const int AyNoisePeriod = 0x06;
    private protected const int AyEnable = 0x07;
    private const int AyAVolume = 0x08;
    private const int AyBVolume = 0x09;
    private const int AyCVolume = 0x0a;
    private const int AyEnvelopeFine = 0x0b;
    private const int AyEnvelopeCoarse = 0x0c;
    private const int AyEnvelopeShape = 0x0d;
    private protected const int AyPortA = 0x0e;

    private struct PsgTone
    {
        public uint Period;
        public byte Volume;
        public int Count;
        public byte DutyCycle;
        public byte Output;
    }

    private struct PsgEnvelope
    {
        public uint Period;
        public int Count;
        public int Step;
        public byte Volume;
        public byte Hold;
        public byte Alternate;
        public byte Attack;
        public byte Holding;
    }

    private static ReadOnlySpan<byte> AyReadMasks =>
    [
        0xff, 0x0f, 0xff, 0x0f, 0xff, 0x0f, 0x1f, 0xff,
        0x1f, 0x1f, 0x1f, 0xff, 0xff, 0x0f, 0xff, 0xff,
    ];

    private static ReadOnlySpan<int> AyVolumeTable =>
    [
        0, 771, 1028, 1542, 2570, 3855, 5397, 8738,
        10280, 16705, 23387, 29298, 37008, 46517, 55255, 65535,
    ];

    private static ReadOnlySpan<double> AyResistors =>
    [
        15950.0, 15350.0, 15090.0, 14760.0, 14275.0, 13620.0, 12890.0, 11370.0,
        10600.0, 8590.0, 7190.0, 5985.0, 4820.0, 3945.0, 3017.0, 2345.0,
    ];

    /* sp128PsgInitializeMixerTables: built once, as the C builds them at the first reset */
    private static readonly double[] _psgVolumeTable = PsgBuildSingleTable(true);
    private static readonly double[] _psgEnvelopeTable = PsgBuildSingleTable(false);

    private byte _psgRegisterIndex;
    private bool _psgActive;
    private readonly byte[] _psgRegisters = new byte[16];

    /* The three channels' tones: fields, not an array, as the clock step runs every 16 T */
    private PsgTone _psgToneA;
    private PsgTone _psgToneB;
    private PsgTone _psgToneC;
    private PsgEnvelope _psgEnvelope;
    private int _psgNoiseCounter;
    private byte _psgNoisePrescale;
    private uint _psgNoiseRng;
    private long _psgNextClockTact;
    private double _psgCurrentRoutedOutput;
    private double _psgAccumulatedOutput;
    private double _psgAccumulatedTacts;
    private double _psgLastAccumulationTact;
    private double _psgAudioSampleLevel;
    private int _psgCurrentOutput;

    /*
     * Each channel's routed output now, its integral since the last host sample, and that sample's
     * average: the audio mixer's tap, before the channel's gain
     */
    private double _psgChannelRoutedA;
    private double _psgChannelRoutedB;
    private double _psgChannelRoutedC;
    private double _psgChannelAccumulatedA;
    private double _psgChannelAccumulatedB;
    private double _psgChannelAccumulatedC;
    private readonly double[] _psgChannelLevel = new double[3];

    /*
     * The routed sum with the mixer's gains, its integral and its sample average: the heard mix's
     * AY (volatile: they follow the gains)
     */
    private double _psgHeardRoutedOutput;
    private double _psgHeardAccumulatedOutput;
    private double _psgHeardAudioSampleLevel;

    private static double[] PsgBuildSingleTable(bool zeroIsOff)
    {
        Span<double> temp = stackalloc double[16];
        var min = 10.0;
        var max = 0.0;

        for (var i = 0; i < 16; i++)
        {
            var rt = (1.0 / 8000000.0) + (1.0 / 1000.0);
            var rw = 1.0 / AyResistors[i];
            rt += 1.0 / AyResistors[i];

            if (!(zeroIsOff && i == 0))
            {
                rw += 1.0 / 800000.0;
                rt += 1.0 / 800000.0;
            }

            temp[i] = rw / rt;
            if (temp[i] < min)
            {
                min = temp[i];
            }
            if (temp[i] > max)
            {
                max = temp[i];
            }
        }

        var table = new double[16];
        for (var i = 0; i < 16; i++)
        {
            table[i] = (((temp[i] - min) / (max - min)) - 0.25) * 0.5;
        }
        return table;
    }

    private void PsgSetEnvelopeShape(byte shape)
    {
        _psgEnvelope.Attack = (shape & 0x04) != 0 ? (byte)PsgEnvelopeStepMask : (byte)0;
        if ((shape & 0x08) == 0)
        {
            _psgEnvelope.Hold = 1;
            _psgEnvelope.Alternate = _psgEnvelope.Attack;
        }
        else
        {
            _psgEnvelope.Hold = (byte)(shape & 0x01);
            _psgEnvelope.Alternate = (byte)(shape & 0x02);
        }
        _psgEnvelope.Step = PsgEnvelopeStepMask;
        _psgEnvelope.Holding = 0;
        _psgEnvelope.Volume = (byte)(_psgEnvelope.Step ^ _psgEnvelope.Attack);
    }

    /* resetPsg */
    private protected void ResetPsg()
    {
        _psgRegisterIndex = 0;
        _psgActive = true;
        Array.Clear(_psgRegisters);
        _psgToneA = default;
        _psgToneB = default;
        _psgToneC = default;
        _psgEnvelope = default;
        _psgNoiseCounter = 0;
        _psgNoisePrescale = 0;
        _psgNoiseRng = 1;
        _psgNextClockTact = _tacts + PsgClockStep;
        _psgCurrentRoutedOutput = 0.0;
        _psgAccumulatedOutput = 0.0;
        _psgAccumulatedTacts = 0.0;
        _psgLastAccumulationTact = _tacts;
        _psgAudioSampleLevel = 0.0;
        _psgCurrentOutput = 0;
        _psgChannelRoutedA = 0.0;
        _psgChannelRoutedB = 0.0;
        _psgChannelRoutedC = 0.0;
        _psgChannelAccumulatedA = 0.0;
        _psgChannelAccumulatedB = 0.0;
        _psgChannelAccumulatedC = 0.0;
        Array.Clear(_psgChannelLevel);
        _psgHeardRoutedOutput = 0.0;
        _psgHeardAccumulatedOutput = 0.0;
        _psgHeardAudioSampleLevel = 0.0;
    }

    /* A channel's (0-2) tone, for the register writes and the IDE */
    private ref PsgTone PsgToneOf(int channel)
    {
        switch (channel)
        {
            case 0:
                return ref _psgToneA;
            case 1:
                return ref _psgToneB;
            default:
                return ref _psgToneC;
        }
    }

    private void PsgSetTonePeriod(int channel)
    {
        uint fine = _psgRegisters[channel * 2];
        var coarse = (uint)(_psgRegisters[(channel * 2) + 1] & 0x0f);
        PsgToneOf(channel).Period = fine | (coarse << 8);
    }

    private void PsgWriteRegister(int registerIndex, byte value)
    {
        var index = registerIndex & 0x0f;
        _psgRegisters[index] = value;

        switch (index)
        {
            case AyAFine:
            case AyACoarse:
                PsgSetTonePeriod(0);
                break;
            case AyBFine:
            case AyBCoarse:
                PsgSetTonePeriod(1);
                break;
            case AyCFine:
            case AyCCoarse:
                PsgSetTonePeriod(2);
                break;
            case AyAVolume:
                _psgToneA.Volume = value;
                break;
            case AyBVolume:
                _psgToneB.Volume = value;
                break;
            case AyCVolume:
                _psgToneC.Volume = value;
                break;
            case AyEnvelopeFine:
            case AyEnvelopeCoarse:
                _psgEnvelope.Period = _psgRegisters[AyEnvelopeFine] | ((uint)_psgRegisters[AyEnvelopeCoarse] << 8);
                break;
            case AyEnvelopeShape:
                PsgSetEnvelopeShape((byte)(value & 0x0f));
                break;
            default:
                break;
        }
    }

    private void PsgNoiseRngTick()
    {
        var feedback = (_psgNoiseRng & 0x01) ^ ((_psgNoiseRng >> 3) & 0x01);
        _psgNoiseRng = (_psgNoiseRng >> 1) | (feedback << 16);
    }

    /* A tone's counter moves on one step; its square flips each period */
    private static void PsgStepTone(ref PsgTone tone)
    {
        var period = tone.Period == 0 ? 1 : (int)tone.Period;
        tone.Count++;
        while (tone.Count >= period)
        {
            tone.DutyCycle = (byte)((tone.DutyCycle - 1) & 0x1f);
            tone.Output = (byte)(tone.DutyCycle & 0x01);
            tone.Count -= period;
        }
    }

    /* A channel's stream output from its volume register, and its level on MAME's 16-bit table */
    private double PsgStreamOutput(byte toneVolume, bool volEnabled, ref int diagnosticOutput)
    {
        int volumeIndex;
        double output;
        if (((toneVolume >> 4) & 0x01) != 0)
        {
            volumeIndex = volEnabled ? _psgEnvelope.Volume : 0;
            output = _psgEnvelopeTable[volumeIndex & 0x0f];
        }
        else
        {
            volumeIndex = volEnabled ? toneVolume : 0;
            output = _psgVolumeTable[volumeIndex & 0x0f];
        }
        diagnosticOutput += AyVolumeTable[volumeIndex & 0x0f];
        return output;
    }

    /*
     * One prescaler step. The C loops over the three channels; here they are unrolled, with the
     * same arithmetic in the same order, so the sums are the C's to the bit.
     */
    private void PsgGenerateStreamSample()
    {
        PsgStepTone(ref _psgToneA);
        PsgStepTone(ref _psgToneB);
        PsgStepTone(ref _psgToneC);

        _psgNoiseCounter++;
        var noisePeriod = (uint)(_psgRegisters[AyNoisePeriod] & 0x1f);
        if ((uint)_psgNoiseCounter >= noisePeriod)
        {
            _psgNoiseCounter = 0;
            _psgNoisePrescale ^= 1;
            if (_psgNoisePrescale == 0)
            {
                PsgNoiseRngTick();
            }
        }

        var enable = _psgRegisters[AyEnable];
        var noise = (int)(_psgNoiseRng & 0x01);
        var volEnabledA = ((_psgToneA.Output | (enable & 0x01)) & (noise | ((enable >> 3) & 0x01))) != 0;
        var volEnabledB = ((_psgToneB.Output | ((enable >> 1) & 0x01)) & (noise | ((enable >> 4) & 0x01))) != 0;
        var volEnabledC = ((_psgToneC.Output | ((enable >> 2) & 0x01)) & (noise | ((enable >> 5) & 0x01))) != 0;

        if (_psgEnvelope.Holding == 0)
        {
            var period = _psgEnvelope.Period * 2;
            _psgEnvelope.Count++;
            if ((uint)_psgEnvelope.Count >= period)
            {
                _psgEnvelope.Count = 0;
                _psgEnvelope.Step--;
                if (_psgEnvelope.Step < 0)
                {
                    if (_psgEnvelope.Hold != 0)
                    {
                        if (_psgEnvelope.Alternate != 0)
                        {
                            _psgEnvelope.Attack ^= PsgEnvelopeStepMask;
                        }
                        _psgEnvelope.Holding = 1;
                        _psgEnvelope.Step = 0;
                    }
                    else
                    {
                        if (_psgEnvelope.Alternate != 0 && (_psgEnvelope.Step & 0x10) != 0)
                        {
                            _psgEnvelope.Attack ^= PsgEnvelopeStepMask;
                        }
                        _psgEnvelope.Step &= PsgEnvelopeStepMask;
                    }
                }
            }
        }
        _psgEnvelope.Volume = (byte)(_psgEnvelope.Step ^ _psgEnvelope.Attack);

        var diagnosticOutput = 0;
        var routedA = PsgStreamOutput(_psgToneA.Volume, volEnabledA, ref diagnosticOutput) * PsgRouteGain;
        var routedB = PsgStreamOutput(_psgToneB.Volume, volEnabledB, ref diagnosticOutput) * PsgRouteGain;
        var routedC = PsgStreamOutput(_psgToneC.Volume, volEnabledC, ref diagnosticOutput) * PsgRouteGain;
        _psgChannelRoutedA = routedA;
        _psgChannelRoutedB = routedB;
        _psgChannelRoutedC = routedC;

        /* The C's sums start at 0.0 and add channel by channel: 0.0 + x is kept, as it is for -0.0 */
        var routedOutput = 0.0;
        routedOutput += routedA;
        routedOutput += routedB;
        routedOutput += routedC;
        var heardRoutedOutput = 0.0;
        heardRoutedOutput += routedA * _audioChannelGain[AudioChannelAyA];
        heardRoutedOutput += routedB * _audioChannelGain[AudioChannelAyB];
        heardRoutedOutput += routedC * _audioChannelGain[AudioChannelAyC];
        _psgCurrentOutput = diagnosticOutput;
        _psgCurrentRoutedOutput = routedOutput;
        _psgHeardRoutedOutput = heardRoutedOutput;
    }

    private void PsgAccumulateCurrentOutputUntil(double tact)
    {
        if (tact <= _psgLastAccumulationTact)
        {
            return;
        }
        var duration = tact - _psgLastAccumulationTact;
        _psgAccumulatedOutput += _psgCurrentRoutedOutput * duration;
        _psgAccumulatedTacts += duration;
        _psgChannelAccumulatedA += _psgChannelRoutedA * duration;
        _psgChannelAccumulatedB += _psgChannelRoutedB * duration;
        _psgChannelAccumulatedC += _psgChannelRoutedC * duration;
        _psgHeardAccumulatedOutput += _psgHeardRoutedOutput * duration;
        _psgLastAccumulationTact = tact;
    }

    private void PsgAdvanceToTact(double tact)
    {
        while (_psgNextClockTact <= tact)
        {
            PsgAccumulateCurrentOutputUntil(_psgNextClockTact);
            PsgGenerateStreamSample();
            _psgNextClockTact += PsgClockStep;
        }
        PsgAccumulateCurrentOutputUntil(tact);
    }

    /* SP48_AUDIO_BEFORE_SAMPLE: the AY catches up with the sample's end and averages its window */
    private protected void PsgPrepareAudioSample(double sampleEndTact)
    {
        PsgAdvanceToTact(sampleEndTact);
        if (_psgAccumulatedTacts > 0.0)
        {
            _psgAudioSampleLevel = _psgAccumulatedOutput / _psgAccumulatedTacts;
            _psgChannelLevel[0] = _psgChannelAccumulatedA / _psgAccumulatedTacts;
            _psgChannelLevel[1] = _psgChannelAccumulatedB / _psgAccumulatedTacts;
            _psgChannelLevel[2] = _psgChannelAccumulatedC / _psgAccumulatedTacts;
            _psgChannelAccumulatedA = 0.0;
            _psgChannelAccumulatedB = 0.0;
            _psgChannelAccumulatedC = 0.0;
            _psgHeardAudioSampleLevel = _psgHeardAccumulatedOutput / _psgAccumulatedTacts;
            _psgHeardAccumulatedOutput = 0.0;
            _psgAccumulatedOutput = 0.0;
            _psgAccumulatedTacts = 0.0;
        }
    }

    /* The AY's average routed level over the last host sample */
    private protected double PsgAudioLevel() => _psgAudioSampleLevel;

    /* A channel's (0-2) average routed level over the last host sample, before its gain */
    private protected double PsgChannelAudioLevel(int channel) =>
        (uint)channel < 3 ? _psgChannelLevel[channel] : 0.0;

    /* The AY's average over the last host sample with the mixer's gains */
    private protected double PsgHeardAudioLevel() => _psgHeardAudioSampleLevel;

    /* The register select port ($FFFD's write) */
    private protected void PsgAddressWrite(int value)
    {
        PsgAdvanceToTact(_tacts);
        _psgActive = (value >> 4) == 0;
        _psgRegisterIndex = (byte)(value & 0x1f);
    }

    /* The data port ($BFFD's write) */
    private protected void PsgDataWrite(byte value)
    {
        if (!_psgActive)
        {
            return;
        }
        PsgAdvanceToTact(_tacts);
        PsgWriteRegister(_psgRegisterIndex, value);
    }

    /* The data port's read ($FFFD): the register through its read mask */
    private protected byte PsgDataRead()
    {
        if (!_psgActive)
        {
            return 0xff;
        }
        var index = _psgRegisterIndex & 0x0f;
        return (byte)(_psgRegisters[index] & AyReadMasks[index]);
    }

    /* The IDE's register select, which does not move the AY's clock */
    private protected void PsgSetRegisterIndex(int index)
    {
        _psgActive = (index >> 4) == 0;
        _psgRegisterIndex = (byte)(index & 0x1f);
    }

    /* A register number over 15 is no AY's: the AY then ignores its data port */
    private protected bool PsgActive => _psgActive;

    private protected byte PsgRegisterIndex => _psgRegisterIndex;

    private protected byte PsgGetRegisterValue(int index) => _psgRegisters[index & 0x0f];

    private protected int PsgTonePeriod(int channel) => (uint)channel < 3 ? (int)PsgToneOf(channel).Period : 0;

    private protected int PsgVolume(int channel) => (uint)channel < 3 ? PsgToneOf(channel).Volume & 0x0f : 0;

    private protected int PsgCurrentOutput => _psgCurrentOutput;
}
