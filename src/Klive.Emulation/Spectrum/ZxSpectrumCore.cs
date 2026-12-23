// The state the ZX Spectrum family's shared C files use, from the current Klive IDE's
// src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c (its constants, types and statics), commit
// f0f84414ca (ZX Spectrum 48K plan, N2, N6). The C cores include the shared files into each
// machine's file, where they use the machine's `sp48` statics by name; here those statics are the
// fields of this base class, and each machine derives from it.

using Klive.Emulation.Media;
using Klive.Emulation.Z80;

namespace Klive.Emulation.Spectrum;

/// <summary>
/// What the ZX Spectrum models share: the ULA (timing, contention, the picture, the floating bus),
/// the keyboard, port $FE, the beeper and its audio channels, the tape deck, and the frame loop.
/// </summary>
public abstract partial class ZxSpectrumCore : ITapeDeck
{
    private protected const int ScreenBufferWidthMax = 352;
    private protected const int ScreenBufferLinesMax = 288;
    private protected const int PixelBufferGuardLines = 4;
    private protected const int PixelBufferWordsMax = ScreenBufferWidthMax * (ScreenBufferLinesMax + PixelBufferGuardLines);
    private protected const int TactsPerFramePal = 69888;
    /* The per-tact tables hold the longest frame: the Pentagon's 320 lines of 224 T */
    private protected const int TactsPerFrameMax = 71680;
    private protected const int InterruptTacts48 = 32;
    private protected const int BaseClockFrequencyPal = 3500000;
    private protected const int BaseClockFrequencyNtsc = 3527500;
    private protected const int DefaultSampleRate = 44100;

    /// <summary>How many audio samples a frame can hold.</summary>
    public const int AudioSampleCapacity = 2048;

    private protected const int AudioTransitionCapacity = 8192;
    private protected const double AudioSampleScale48 = 32767.0;

    private protected const byte TapeModePassive = 0;
    private protected const byte TapeModeLoad = 1;
    private protected const byte TapeModeSave = 2;

    private protected const byte RenderPhaseNone = 0;
    private protected const byte RenderPhaseBorder = 1;
    private protected const byte RenderPhaseBorderFetchPixel = 2;
    private protected const byte RenderPhaseBorderFetchAttr = 3;
    private protected const byte RenderPhaseDisplayB1 = 4;
    private protected const byte RenderPhaseDisplayB2 = 5;
    private protected const byte RenderPhaseDisplayB1FetchB2 = 6;
    private protected const byte RenderPhaseDisplayB1FetchA2 = 7;
    private protected const byte RenderPhaseDisplayB2FetchB1 = 8;
    private protected const byte RenderPhaseDisplayB2FetchA1 = 9;

    /* The keyboard */
    private protected readonly byte[] _keyboardLines = new byte[8];
    private protected readonly byte[] _keyboardSelectedLineValue = new byte[256];

    /* The ULA's timing tables, by frame tact */
    private protected readonly byte[] _contention = new byte[TactsPerFrameMax];
    /* The renderer's tables in one array: a tact reads all its fields together */
    private protected readonly UlaTact[] _rendering = new UlaTact[TactsPerFrameMax];

    /* The picture, ARGB words */
    private protected readonly uint[] _pixelBuffer;
    /* A pixel's colour by AttrColorIndex: flat, as a multi-dimensional array costs a check per index */
    private protected readonly uint[] _attrColors = new uint[2 * 256 * 2];
    private protected bool _attrColorsInitialized;

    /* The machine's samples: left and right words, interleaved */
    private protected readonly short[] _audioSamples = new short[AudioSampleCapacity * 2];

    /* The counters. The C core's are 32 bits with an epoch; these never wrap (N5). */
    private protected long _frames;
    private protected long _tacts;
    private protected int _tactsInFrame = TactsPerFramePal;
    private protected int _clockMultiplier = 1;
    private protected int _targetClockMultiplier = 1;
    private protected int _tactsInCurrentFrame = TactsPerFramePal;
    private protected int _rasterLines;
    private protected int _screenLineTime;
    private protected int _timingScreenWidth;
    private protected int _timingScreenLines;
    private protected int _firstDisplayLine;
    private protected int _firstVisibleLine;
    private protected int _firstVisibleBorderTact;
    private protected int _displayLeftPixel;
    private protected int _displayTopLine;
    private protected int _baseClockFrequency = BaseClockFrequencyPal;

    /* The lines of the pixel buffer before the picture's first line (PixelBufferStartOffset) */
    private protected int _pixelBufferStartLines = 1;

    /* How many T-states the INT pulse lasts from the frame's start: 32 on the 48K, 35 on the 128K, 36 on the Pentagon */
    private protected int _interruptTacts = InterruptTacts48;

    /* The beeper */

    /* A level of 1.0 as an audio word (SP48_AUDIO_SAMPLE_SCALE): lower where the AY adds to the beeper */
    private protected double _audioSampleScale = AudioSampleScale48;
    private protected int _audioSampleRate = DefaultSampleRate;
    private protected int _audioSampleCount;
    private protected double _audioSampleLength;
    private protected double _audioNextSampleTact;
    private protected long _audioNextSampleTactFloor;
    private protected long _audioLastLevelChangeTact;
    private protected double _audioAccumulatedEar;
    private protected double _audioAccumulatedMic;
    private protected double _audioAccumulatedTacts;
    private protected double _audioSampleWindowStartTact;
    private protected byte _audioSampleWindowStartEar;
    private protected byte _audioSampleWindowStartMic;
    private protected int _audioTransitionCount;
    private protected readonly long[] _audioTransitionTacts = new long[AudioTransitionCapacity];
    private protected readonly byte[] _audioTransitionEar = new byte[AudioTransitionCapacity];
    private protected readonly byte[] _audioTransitionMic = new byte[AudioTransitionCapacity];
    private protected double _dcFilterPrevInputLeft;
    private protected double _dcFilterPrevInputRight;
    private protected double _dcFilterPrevOutputLeft;
    private protected double _dcFilterPrevOutputRight;

    /* The run's diagnostics and counters */
    private protected uint _diagnosticFlags;
    private protected long _totalContentionDelaySinceStart;
    private protected long _contentionDelaySincePause;
    private protected long _cpuInstructionsExecuted;
    private protected long _cpuFrameSliceInstructions;
    private protected long _nextFrameStartTact;
    private protected bool _frameCompleted;

    /*
     * A frame has begun since the reset. With `_frameCompleted` clear, that frame is still in
     * progress, and the next frame continues it instead of beginning another.
     */
    private protected bool _frameBegun;
    private protected long _interruptsRaised;
    private protected bool _interruptLineActive;

    /* Port $FE and the picture's state */
    private protected byte _portFeValue;
    private protected byte _borderColor;
    private protected long _borderFrameStartTact;
    private protected int _lastRenderedFrameTact;
    private protected byte _pixelByte1;
    private protected byte _pixelByte2;
    private protected byte _attrByte1;
    private protected byte _attrByte2;
    private protected byte _earBit;
    private protected byte _micBit;
    private protected byte _beeperLevel;
    private protected long _earBitChangedFrom0Tacts;
    private protected long _earBitChangedFrom1Tacts;
    private protected bool _captureBusEvents = true;

    /* Port $FE's bit 6 reads back what the EAR output charged, as a ULA does; the +2A/+3's gate array does not */
    private protected bool _portFeSensesEar = true;

    /* The tape's mode and EAR level, which the ports and the beeper read (ZxSpectrumCore.Tape.cs) */
    private protected byte _tapeMode = TapeModePassive;
    private protected byte _tapeEarBit = 1;

    /* `pixelScale`: the buffer's pixels per Spectrum pixel, 2 on the Timex machines */
    private protected ZxSpectrumCore(int pixelScale = 1)
    {
        _pixelScale = pixelScale;
        _pixelBuffer = new uint[PixelBufferWordsMax * pixelScale];
        _pixelBufferWords = _pixelBuffer.Length;
    }

    /// <summary>The machine's Z80, for the frame loop.</summary>
    public abstract Z80Core Cpu { get; }

    /// <summary>The frames completed since the reset.</summary>
    public long Frames => _frames;

    /// <summary>The machine's tact counter, with the clock multiplier.</summary>
    public long Tacts => _tacts;

    /// <summary>The tacts of a frame at the base clock.</summary>
    public int TactsInFrame => _tactsInFrame;

    /// <summary>The picture's width in pixels, with the border.</summary>
    public int ScreenWidth => CurrentScreenWidth();

    /// <summary>The picture's height in pixels, with the border.</summary>
    public int ScreenHeight => CurrentScreenHeight();

    /// <summary>
    /// The picture as ARGB words, <see cref="ScreenWidth"/> a line, with guard lines around it: it
    /// starts at <see cref="PixelBufferStartOffset"/>.
    /// </summary>
    public ReadOnlySpan<uint> PixelBuffer => _pixelBuffer;

    /// <summary>
    /// Where the picture's first visible line starts in <see cref="PixelBuffer"/>: after a guard
    /// line on the 48K (<c>sp48GetPixelBufferStartOffset</c>), at 0 on the 128K
    /// (<c>sp128GetPixelBufferStartOffset</c>).
    /// </summary>
    public int PixelBufferStartOffset => _pixelBufferStartLines * CurrentScreenWidth();

    /// <summary>The audio samples of the last frame, left and right interleaved, as the host plays them.</summary>
    public ReadOnlySpan<short> AudioSamples => _audioHeardSamples.AsSpan(0, _audioSampleCount * 2);

    /* The machine's own samples, before the mixer's gains: the heard mix's at unity */
    internal ReadOnlySpan<short> MachineAudioSamples => _audioSamples.AsSpan(0, _audioSampleCount * 2);

    /// <summary>The base clock frequency in Hz.</summary>
    public int BaseClockFrequency => _baseClockFrequency;

    /// <summary>The border's color, 0-7.</summary>
    public byte BorderColor => _borderColor;

    /* The screen memory's byte at an offset from $4000 (the machine's readScreenMemoryOffset) */
    private protected abstract byte ReadScreenMemoryOffset(int offset);

    /* Begins a machine frame (ZXS_BEGIN_FRAME) */
    private protected abstract void BeginMachineFrame();

    /* Runs one CPU cycle with the frame's bookkeeping (<prefix>ExecuteInstruction) */
    internal abstract void ExecuteInstruction();
}
