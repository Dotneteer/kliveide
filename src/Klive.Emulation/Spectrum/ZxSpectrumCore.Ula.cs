// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-ula.c,
// commit f0f84414ca (ZX Spectrum 48K plan, N2, N7): the ULA's timing tables, contention, the
// rendering, late timing, snow and the floating bus. The Timex SCLD's renderer is in
// Machines/Timex/TimexMachine.Scld.cs, which overrides the drawing here (ZX Spectrum clones plan, N4).

namespace Klive.Emulation.Spectrum;

/// <summary>
/// A model's screen timing (<c>Sp48ScreenConfig</c>): its lines and tacts, the contention pattern,
/// and how many tacts the ULA's real memory reads come after the tables' fetches.
/// </summary>
internal sealed record ScreenConfig(
    int VerticalSyncLines,
    int NonVisibleBorderTopLines,
    int BorderTopLines,
    int BorderBottomLines,
    int NonVisibleBorderBottomLines,
    int DisplayLines,
    int BorderLeftTime,
    int BorderRightTime,
    int DisplayLineTime,
    int HorizontalBlankingTime,
    int NonVisibleBorderRightTime,
    int PixelDataPrefetchTime,
    int AttributeDataPrefetchTime,
    byte[] ContentionValues,
    byte UlaFetchDelay);

public abstract partial class ZxSpectrumCore
{
    private protected static readonly uint[] SpectrumColors =
    [
        0xff000000u, 0xffaa0000u, 0xff0000aau, 0xffaa00aau,
        0xff00aa00u, 0xffaaaa00u, 0xff00aaaau, 0xffaaaaaau,
        0xff000000u, 0xffff0000u, 0xff0000ffu, 0xffff00ffu,
        0xff00ff00u, 0xffffff00u, 0xff00ffffu, 0xffffffffu,
    ];

    private protected static readonly ScreenConfig PalConfig =
        new(8, 7, 49, 48, 8, 192, 24, 24, 128, 40, 8, 2, 1, [6, 5, 4, 3, 2, 1, 0, 0], 4);

    private protected static readonly ScreenConfig NtscConfig =
        new(8, 15, 25, 24, 0, 192, 24, 24, 128, 40, 8, 2, 1, [6, 5, 4, 3, 2, 1, 0, 0], 4);

    /* Buffer pixels per Spectrum pixel (SP48_PIXEL_SCALE): the Timex machines draw two */
    private readonly int _pixelScale;

    /*
     * The timing tables fetch each screen byte `_ulaFetchDelay` T-states before the real ULA reads
     * it: on the 48K the bitmap of $4000 is fetched at 14,334, the hardware reads it at 14,338. The
     * floating bus was calibrated with exactly that offset, so the tables stay, and the CPU's
     * writes, the border and snow are taken against the real reads by subtracting the delay.
     */
    private protected byte _ulaFetchDelay;

    /* Late ("alternate") ULA timing: every table one T-state later against the interrupt */
    private protected bool _ulaLateTiming;

    /* How many T-states the tables are rotated later for late timing */
    private protected int _ulaRasterShift;

    /* The config the tables were last built from, so late timing can rebuild them */
    private protected ScreenConfig? _ulaTimingConfig;

    /* The bitmap byte the last first-cell fetch read, before the renderer shifted it out (snow) */
    private byte _ulaPixelByte1Latch;

    /* Snow: on unless switched off; the table tact and low address of the last snowy fetch */
    private protected bool _ulaSnowEnabled = true;
    private uint _ulaSnowTact = 0xffffffffu;
    private byte _ulaSnowLow;

    private protected int CurrentScreenWidth() =>
        _timingScreenWidth == 0 ? ScreenBufferWidthMax * _pixelScale : _timingScreenWidth * _pixelScale;

    private int CurrentScreenHeight() =>
        _timingScreenLines == 0 ? ScreenBufferLinesMax : _timingScreenLines;

    private int PixelBufferWordCount() => CurrentScreenWidth() * (CurrentScreenHeight() + PixelBufferGuardLines);

    /* PixelBufferWordCount() as the timing tables set it: the renderer checks every pixel pair against it */
    private protected int _pixelBufferWords;

    private protected static uint GetBorderPixel(byte color) => SpectrumColors[color & 0x07];

    private protected int FlashFlag() => ((_frames / 16) & 0x01) == 0 ? 1 : 0;

    /* The index in _attrColors of a pixel: ink (1) or paper (0) of an attribute, flash phase applied */
    private protected static int AttrColorIndex(int flash, int attr, int ink) => (flash << 9) | (attr << 1) | ink;

    private void InitializeAttrColorTables()
    {
        if (_attrColorsInitialized)
        {
            return;
        }
        for (var flash = 0; flash < 2; flash++)
        {
            for (var attr = 0; attr < 256; attr++)
            {
                var bright = (attr & 0x40) >> 3;
                var ink = (attr & 0x07) | bright;
                var paper = ((attr >> 3) & 0x07) | bright;
                if ((attr & 0x80) != 0 && flash != 0)
                {
                    (ink, paper) = (paper, ink);
                }
                _attrColors[AttrColorIndex(flash, attr, 0)] = SpectrumColors[paper];
                _attrColors[AttrColorIndex(flash, attr, 1)] = SpectrumColors[ink];
            }
        }
        _attrColorsInitialized = true;
    }

    /*
     * The tact in the current frame, clock multiplier applied. It runs at every memory access, so
     * it divides in 32 bits, and only with a multiplier over 1.
     */
    private protected int CurrentFrameTact()
    {
        var elapsedTacts = _tacts - _nextFrameStartTact;
        if (elapsedTacts <= 0 || _tactsInFrame == 0)
        {
            return 0;
        }
        var tact = ClampToFrameTact(elapsedTacts);
        return tact < _tactsInFrame ? tact : _tactsInFrame - 1;
    }

    /* Positive elapsed tacts in 32 bits, divided by the clock multiplier (0 counts as 1) */
    private int ClampToFrameTact(long elapsedTacts)
    {
        var tact = elapsedTacts < int.MaxValue ? (int)elapsedTacts : int.MaxValue;
        return _clockMultiplier > 1 ? tact / _clockMultiplier : tact;
    }

    private ushort CalcPixelAddress(int line, int tactInLine)
    {
        var row = line - _firstDisplayLine;
        return (ushort)(((row & 0xc0) << 5) + ((row & 0x07) << 8) + ((row & 0x38) << 2) + (tactInLine >> 2));
    }

    private ushort CalcAttrAddress(int line, int tactInLine) =>
        (ushort)((tactInLine >> 2) + (((line - _firstDisplayLine) >> 3) << 5) + 0x1800);

    /*
     * The Timex's extended-colour and 512-wide modes fetch, at an attribute tact, the second display
     * file's byte of the column's pixel address, so its tables hold that too (SP48_ATTR_FETCH_PIXEL_ADDRESS)
     */
    private ushort AttrFetchPixelAddress(int line, int tactInLine) =>
        _pixelScale > 1 ? CalcPixelAddress(line, tactInLine) : (ushort)0;

    private int CalculateTimingBufferIndex(int line, int tactInLine)
    {
        if (tactInLine >= _firstVisibleBorderTact)
        {
            line++;
            tactInLine -= _firstVisibleBorderTact;
        }
        else
        {
            tactInLine += 24;
        }
        return line >= _firstVisibleLine
            ? 2 * ((((line - _firstVisibleLine) * _timingScreenWidth) / 2) + tactInLine)
            : 0;
    }

    private void ClearTimingTables()
    {
        Array.Clear(_contention);
        Array.Clear(_rendering);
    }

    private void SetRenderingTact(int tact, byte phase, ushort pixelAddress, ushort attributeAddress, byte contention)
    {
        _rendering[tact].Phase = phase;
        _rendering[tact].PixelAddress = pixelAddress;
        _rendering[tact].AttributeAddress = attributeAddress;
        _contention[tact] = contention;
    }

    private protected void InitializeTimingTables(ScreenConfig config)
    {
        InitializeAttrColorTables();
        ClearTimingTables();
        _ulaTimingConfig = config;
        _ulaFetchDelay = config.UlaFetchDelay;
        _ulaRasterShift = 0;
        _ulaSnowTact = 0xffffffffu;

        _firstDisplayLine = config.VerticalSyncLines + config.NonVisibleBorderTopLines + config.BorderTopLines;
        var lastDisplayLine = _firstDisplayLine + config.DisplayLines - 1;
        _rasterLines = _firstDisplayLine + config.DisplayLines + config.BorderBottomLines + config.NonVisibleBorderBottomLines;
        _timingScreenLines = config.BorderTopLines + config.DisplayLines + config.BorderBottomLines - 1;
        _timingScreenWidth = 2 * (config.BorderLeftTime + config.DisplayLineTime + config.BorderRightTime);
        _pixelBufferWords = PixelBufferWordCount();
        _displayLeftPixel = 2 * config.BorderLeftTime;
        _screenLineTime = config.BorderLeftTime + config.DisplayLineTime + config.BorderRightTime
            + config.NonVisibleBorderRightTime + config.HorizontalBlankingTime;
        _tactsInFrame = _rasterLines * _screenLineTime;
        _firstVisibleLine = config.VerticalSyncLines + config.NonVisibleBorderTopLines;
        _displayTopLine = _firstDisplayLine - _firstVisibleLine;
        var lastVisibleLine = _rasterLines - config.NonVisibleBorderBottomLines;
        _firstVisibleBorderTact = _screenLineTime - config.BorderLeftTime;
        var lastVisibleLineTact = config.DisplayLineTime + config.BorderRightTime;
        var borderPixelFetchTact = _screenLineTime - config.PixelDataPrefetchTime;
        var borderAttrFetchTact = _screenLineTime - config.AttributeDataPrefetchTime;
        var values = config.ContentionValues;

        for (var tact = 0; tact < _tactsInFrame; tact++)
        {
            var line = tact / _screenLineTime;
            var tactInLine = tact % _screenLineTime;
            var phase = RenderPhaseNone;
            ushort pixelAddress = 0;
            ushort attributeAddress = 0;
            byte contention = 0;

            /*
             * A visible row's left border is drawn at the end of the raster line before it, so row
             * 0's left border is the tail of the line before the first visible one.
             */
            var firstRowLeftBorder = _firstVisibleLine > 0
                && line == _firstVisibleLine - 1
                && tactInLine >= _firstVisibleBorderTact;
            if (firstRowLeftBorder
                || (line >= _firstVisibleLine
                    && line <= lastVisibleLine
                    && (tactInLine < lastVisibleLineTact || tactInLine >= _firstVisibleBorderTact)))
            {
                var calculated = false;
                if (line == _firstDisplayLine - 1)
                {
                    if (tactInLine == borderPixelFetchTact - 1)
                    {
                        phase = RenderPhaseBorder;
                        contention = values[6];
                        calculated = true;
                    }
                    else if (tactInLine == borderPixelFetchTact)
                    {
                        phase = RenderPhaseBorderFetchPixel;
                        pixelAddress = CalcPixelAddress(line + 1, 0);
                        contention = values[7];
                        calculated = true;
                    }
                    else if (tactInLine == borderAttrFetchTact)
                    {
                        phase = RenderPhaseBorderFetchAttr;
                        attributeAddress = CalcAttrAddress(line + 1, 0);
                        pixelAddress = AttrFetchPixelAddress(line + 1, 0);
                        contention = values[0];
                        calculated = true;
                    }
                }

                if (!calculated)
                {
                    if (line >= _firstDisplayLine && line <= lastDisplayLine && tactInLine < config.DisplayLineTime)
                    {
                        switch (tactInLine & 0x07)
                        {
                            case 0:
                                phase = RenderPhaseDisplayB1FetchB2;
                                pixelAddress = CalcPixelAddress(line, tactInLine + 4);
                                contention = values[1];
                                break;
                            case 1:
                                phase = RenderPhaseDisplayB1FetchA2;
                                attributeAddress = CalcAttrAddress(line, tactInLine + 3);
                                pixelAddress = AttrFetchPixelAddress(line, tactInLine + 3);
                                contention = values[2];
                                break;
                            case 2:
                                phase = RenderPhaseDisplayB1;
                                contention = values[3];
                                break;
                            case 3:
                                phase = RenderPhaseDisplayB1;
                                contention = values[4];
                                break;
                            case 4:
                                phase = RenderPhaseDisplayB2;
                                contention = values[5];
                                break;
                            case 5:
                                phase = RenderPhaseDisplayB2;
                                contention = values[6];
                                break;
                            case 6:
                                phase = RenderPhaseDisplayB2;
                                if (tactInLine < config.DisplayLineTime - config.PixelDataPrefetchTime)
                                {
                                    phase = RenderPhaseDisplayB2FetchB1;
                                    pixelAddress = CalcPixelAddress(line, tactInLine + config.PixelDataPrefetchTime);
                                    contention = values[7];
                                }
                                break;
                            case 7:
                                phase = RenderPhaseDisplayB2;
                                if (tactInLine < config.DisplayLineTime - config.AttributeDataPrefetchTime)
                                {
                                    phase = RenderPhaseDisplayB2FetchA1;
                                    attributeAddress = CalcAttrAddress(line, tactInLine + config.AttributeDataPrefetchTime);
                                    pixelAddress = AttrFetchPixelAddress(line, tactInLine + config.AttributeDataPrefetchTime);
                                    contention = values[0];
                                }
                                break;
                        }
                    }
                    else
                    {
                        phase = RenderPhaseBorder;
                        if (line >= _firstDisplayLine && line < lastDisplayLine)
                        {
                            if (tactInLine == borderPixelFetchTact)
                            {
                                phase = RenderPhaseBorderFetchPixel;
                                pixelAddress = CalcPixelAddress(line + 1, 0);
                                contention = values[7];
                            }
                            else if (tactInLine == borderAttrFetchTact)
                            {
                                phase = RenderPhaseBorderFetchAttr;
                                attributeAddress = CalcAttrAddress(line + 1, 0);
                                pixelAddress = AttrFetchPixelAddress(line + 1, 0);
                                contention = values[0];
                            }
                        }
                    }
                }
            }

            if (phase != RenderPhaseNone)
            {
                _rendering[tact].PixelIndex = CalculateTimingBufferIndex(line, tactInLine);
                SetRenderingTact(tact, phase, pixelAddress, attributeAddress, contention);
            }
        }

        /*
         * The ULA machines' contention, written group by group: the pattern 6,5,4,3,2,1,0,0 sixteen
         * times per display line, each group starting where the config's values put its 6 - one
         * T-state before its cell on the 48K (14,335), three on the 128K (14,361).
         */
        if (config.UlaFetchDelay != 0)
        {
            var peak = 0;
            for (var i = 1; i < 8; i++)
            {
                if (values[i] > values[peak])
                {
                    peak = i;
                }
            }
            /* The phase whose value is the peak, and how far before the cell it is */
            var lead = (8 - ((peak + 7) & 0x07)) & 0x07;
            Array.Clear(_contention, 0, _tactsInFrame);
            for (var line = _firstDisplayLine; line <= lastDisplayLine; line++)
            {
                for (var cell = 0; cell < config.DisplayLineTime; cell += 8)
                {
                    var start = (line * _screenLineTime) + cell - lead;
                    for (var i = 0; i < 8; i++)
                    {
                        _contention[start + i] = values[(peak + i) & 0x07];
                    }
                }
            }
        }

        /*
         * Late timing: "one cycle later than normal timings", so contention, the reads, the border
         * and the floating bus all move together. Only the ULA machines (with a fetch delay) have it.
         */
        if (_ulaLateTiming && config.UlaFetchDelay != 0)
        {
            UlaRotateTimingTables(1);
            _ulaRasterShift = 1;
        }
    }

    private void UlaReverseTables(int lo, int hi)
    {
        for (; lo < hi; lo++, hi--)
        {
            (_contention[lo], _contention[hi]) = (_contention[hi], _contention[lo]);
            (_rendering[lo], _rendering[hi]) = (_rendering[hi], _rendering[lo]);
        }
    }

    /* Moves every table entry `by` tacts later in the frame, the last ones wrapping to its start */
    private protected void UlaRotateTimingTables(int by)
    {
        var n = _tactsInFrame;
        if (by == 0 || by >= n)
        {
            return;
        }
        UlaReverseTables(0, n - 1);
        UlaReverseTables(0, by - 1);
        UlaReverseTables(by, n - 1);
    }

    /* Switches late timing on or off; the caller rebuilds the tables */
    private protected void UlaSetLateTiming(bool late) => _ulaLateTiming = late;

    private protected void ApplyContentionDelay()
    {
        var delay = _contention[CurrentFrameTact()];
        _tacts += delay;
        _totalContentionDelaySinceStart += delay;
        _contentionDelaySincePause += delay;
        SetNextAudioSample();
    }

    private protected static bool IsContendedIoAddress(int address) => (address & 0xc000) == 0x4000;

    private protected bool ShouldRaiseInterrupt() => CurrentFrameTact() < _interruptTacts;

    private protected void BeginBorderFrame(long frameStartTact)
    {
        _borderFrameStartTact = frameStartTact;
        _lastRenderedFrameTact = 0;
        _ulaSnowTact = 0xffffffffu;
        _pixelByte1 = 0;
        _pixelByte2 = 0;
        _attrByte1 = 0;
        _attrByte2 = 0;
    }

    private void RenderBorderPixelsAt(int index)
    {
        if (index + 1 >= _pixelBufferWords)
        {
            return;
        }
        var pixel = GetBorderPixel(_borderColor);
        _pixelBuffer[index] = pixel;
        _pixelBuffer[index + 1] = pixel;
    }

    private void RenderByte1PixelsAt(int index) => RenderPixelPairAt(index, _attrByte1, ref _pixelByte1);

    private void RenderByte2PixelsAt(int index) => RenderPixelPairAt(index, _attrByte2, ref _pixelByte2);

    /* The next two pixels of a bitmap byte, its top bits, in their attribute's colours */
    private void RenderPixelPairAt(int index, byte attr, ref byte pixels)
    {
        if (index + 1 >= _pixelBufferWords)
        {
            return;
        }
        var colors = AttrColorIndex(FlashFlag(), attr, 0);
        _pixelBuffer[index] = _attrColors[colors | (pixels >> 7)];
        _pixelBuffer[index + 1] = _attrColors[colors | ((pixels >> 6) & 1)];
        pixels = (byte)(pixels << 2);
    }

    private void RenderUlaTact(int tact)
    {
        if (tact >= _tactsInFrame)
        {
            return;
        }
        ref readonly var entry = ref _rendering[tact];
        var index = entry.PixelIndex;
        switch (entry.Phase)
        {
            case RenderPhaseBorder:
                RenderBorderPixelsAt(index);
                break;
            case RenderPhaseBorderFetchPixel:
                RenderBorderPixelsAt(index);
                _pixelByte1 = _ulaPixelByte1Latch = ReadScreenMemoryOffset(entry.PixelAddress);
                break;
            case RenderPhaseBorderFetchAttr:
                RenderBorderPixelsAt(index);
                _attrByte1 = ReadScreenMemoryOffset(entry.AttributeAddress);
                break;
            case RenderPhaseDisplayB1:
                RenderByte1PixelsAt(index);
                break;
            case RenderPhaseDisplayB1FetchB2:
                RenderByte1PixelsAt(index);
                _pixelByte2 = ReadScreenMemoryOffset(entry.PixelAddress);
                break;
            case RenderPhaseDisplayB1FetchA2:
                RenderByte1PixelsAt(index);
                _attrByte2 = ReadScreenMemoryOffset(entry.AttributeAddress);
                break;
            case RenderPhaseDisplayB2:
                RenderByte2PixelsAt(index);
                break;
            case RenderPhaseDisplayB2FetchB1:
                RenderByte2PixelsAt(index);
                _pixelByte1 = _ulaPixelByte1Latch = ReadScreenMemoryOffset(entry.PixelAddress);
                break;
            case RenderPhaseDisplayB2FetchA1:
                RenderByte2PixelsAt(index);
                _attrByte1 = ReadScreenMemoryOffset(entry.AttributeAddress);
                break;
        }
    }

    /*
     * Snow. The CPU's refresh puts I and R on the address bus with MREQ; with I in contended memory
     * the ULA takes it for an access it cannot stop. When the refresh's second T-state falls on the
     * first burst (the first cell's bitmap and attribute), both reads get R's low seven bits as
     * their low address bits ("snow"); on the second burst, the second cell is not read and shows
     * the first cell's bytes again (the "double" effect).
     */
    private void UlaSnowFetch(int tact, int mode, byte low)
    {
        var index = _rendering[tact].PixelIndex;
        switch (_rendering[tact].Phase)
        {
            case RenderPhaseBorderFetchPixel:
                RenderBorderPixelsAt(index);
                _pixelByte1 = _ulaPixelByte1Latch = ReadScreenMemoryOffset((_rendering[tact].PixelAddress & ~0x7f) | low);
                break;
            case RenderPhaseBorderFetchAttr:
                RenderBorderPixelsAt(index);
                _attrByte1 = ReadScreenMemoryOffset((_rendering[tact].AttributeAddress & ~0x7f) | low);
                break;
            case RenderPhaseDisplayB2FetchB1:
                RenderByte2PixelsAt(index);
                _pixelByte1 = _ulaPixelByte1Latch = ReadScreenMemoryOffset((_rendering[tact].PixelAddress & ~0x7f) | low);
                break;
            case RenderPhaseDisplayB2FetchA1:
                RenderByte2PixelsAt(index);
                _attrByte1 = ReadScreenMemoryOffset((_rendering[tact].AttributeAddress & ~0x7f) | low);
                break;
            case RenderPhaseDisplayB1FetchB2:
                RenderByte1PixelsAt(index);
                _pixelByte2 = mode == 2 ? _ulaPixelByte1Latch : ReadScreenMemoryOffset(_rendering[tact].PixelAddress);
                break;
            case RenderPhaseDisplayB1FetchA2:
                RenderByte1PixelsAt(index);
                _attrByte2 = mode == 2 ? _attrByte1 : ReadScreenMemoryOffset(_rendering[tact].AttributeAddress);
                break;
            default:
                RenderUlaTact(tact);
                break;
        }
    }

    /* A refresh with I in $40-$7F; `r` is R as the refresh put it on the bus */
    private protected void UlaSnowRefresh(byte r)
    {
        if (_ulaFetchDelay == 0)
        {
            return;
        }
        var machineTact = UlaMachineTact();
        if (machineTact < _ulaFetchDelay)
        {
            return;
        }
        var tact = machineTact - _ulaFetchDelay;
        if (tact + 1 >= _tactsInFrame || _lastRenderedFrameTact > tact)
        {
            return;
        }
        var phase = _rendering[tact].Phase;
        int mode;
        if (phase is RenderPhaseBorderFetchPixel or RenderPhaseDisplayB2FetchB1)
        {
            mode = 1;
        }
        else if (phase == RenderPhaseDisplayB1FetchB2)
        {
            mode = 2;
        }
        else
        {
            return;
        }
        var low = (byte)((r + 1) & 0x7f);
        if (tact > 0)
        {
            RenderUlaUntilFrameTact(tact - 1);
        }
        /* Rendering one tact past the beam is safe: no write or OUT can land before the next M1 ends */
        UlaSnowFetch(tact, mode, low);
        UlaSnowFetch(tact + 1, mode, low);
        _lastRenderedFrameTact = tact + 2;
        if (mode == 1)
        {
            _ulaSnowTact = (uint)tact;
            _ulaSnowLow = low;
        }
    }

    /*
     * An OUT that changes the border colour, at the end of its I/O cycle. The ULA takes the border
     * colour once per 8 pixels (4 T-states); the chunk the OUT lands on starts `delay - 1` T-states
     * or more before the OUT's end in table tacts, so it has been drawn in the old colour already:
     * draw its border again.
     */
    private protected virtual void UlaRepaintBorderForChange()
    {
        if (_ulaFetchDelay == 0)
        {
            return;
        }
        var machineTact = UlaMachineTact();
        /* Chunks start where the paper's 8-pixel cells do: a multiple of 4, plus late timing's shift */
        var back = _ulaFetchDelay - 1 + _ulaRasterShift;
        var from = machineTact >= back ? ((machineTact - back) & ~3) + _ulaRasterShift : 0;
        for (var tact = from; tact < _lastRenderedFrameTact; tact++)
        {
            switch (_rendering[tact].Phase)
            {
                case RenderPhaseBorder:
                case RenderPhaseBorderFetchPixel:
                case RenderPhaseBorderFetchAttr:
                    RenderBorderPixelsAt(_rendering[tact].PixelIndex);
                    break;
            }
        }
    }

    private protected virtual byte FloatingPixel(int tact) =>
        ReadScreenMemoryOffset((uint)tact == _ulaSnowTact
            ? (_rendering[tact].PixelAddress & ~0x7f) | _ulaSnowLow
            : _rendering[tact].PixelAddress);

    private protected virtual byte FloatingAttr(int tact) =>
        ReadScreenMemoryOffset((uint)tact == unchecked(_ulaSnowTact + 1)
            ? (_rendering[tact].AttributeAddress & ~0x7f) | _ulaSnowLow
            : _rendering[tact].AttributeAddress);

    /* The frame tact the renderer counts from, clock multiplier applied */
    private int UlaMachineTact()
    {
        var elapsedTacts = _tacts - _borderFrameStartTact;
        var machineTact = elapsedTacts <= 0 ? 0 : ClampToFrameTact(elapsedTacts);
        return machineTact < _tactsInFrame ? machineTact : _tactsInFrame - 1;
    }

    /* Renders every tact up to and including `lastTact` */
    private void RenderUlaUntilFrameTact(int lastTact)
    {
        var end = Math.Min(lastTact + 1, _tactsInFrame);
        if (end > _lastRenderedFrameTact)
        {
            RenderTacts(_lastRenderedFrameTact, end);
            _lastRenderedFrameTact = end;
        }
    }

    /*
     * Draws the frame tacts from `start` up to, but not including, `end`. A machine with another
     * renderer than the ULA's overrides the loop, not the tact, so no call is virtual per tact.
     */
    private protected virtual void RenderTacts(int start, int end)
    {
        for (var tact = start; tact < end; tact++)
        {
            RenderUlaTact(tact);
        }
    }

    /* The colour a whole-picture render starts with (SP48_FILL_BORDER_PIXEL) */
    private protected virtual uint FillBorderPixel() => GetBorderPixel(_borderColor);

    private protected void RenderUlaUntilCurrentTact() => RenderUlaUntilFrameTact(UlaMachineTact());

    /*
     * Brings the picture up to a CPU write to the screen memory, at the end of its 3 T-state cycle.
     * A real ULA read sees the new byte from the fourth T-state after the cycle's first on; in table
     * tacts that is `delay` earlier: render with the old byte only what comes before it.
     */
    private protected void RenderUlaBeforeWrite()
    {
        var machineTact = UlaMachineTact();
        if (_ulaFetchDelay == 0)
        {
            RenderUlaUntilFrameTact(machineTact);
        }
        else if (machineTact >= _ulaFetchDelay)
        {
            RenderUlaUntilFrameTact(machineTact - _ulaFetchDelay);
        }
    }

    /*
     * The beam, for the IDE's beam position overlay, one field per call:
     *   0 the current frame tact   1 tacts per raster line   2 raster lines per frame
     *   3 the first visible line   4 the first display (paper) line   5 the first visible border tact
     *   6 the first frame tact not rendered yet   7 tacts in a frame
     *   8 the frame tact raster line 0 starts at
     */
    internal int UlaBeamInfo(int field) => field switch
    {
        0 => CurrentFrameTact(),
        1 => _screenLineTime,
        2 => _rasterLines,
        3 => _firstVisibleLine,
        4 => _firstDisplayLine,
        5 => _firstVisibleBorderTact,
        6 => _lastRenderedFrameTact,
        7 => _tactsInFrame,
        8 => _ulaRasterShift,
        _ => 0,
    };

    private protected void RenderUlaDisplay()
    {
        var words = PixelBufferWordCount();
        var borderPixel = FillBorderPixel();
        _pixelBuffer.AsSpan(0, words).Fill(borderPixel);
        _pixelByte1 = 0;
        _pixelByte2 = 0;
        _attrByte1 = 0;
        _attrByte2 = 0;
        RenderTacts(0, _tactsInFrame);
    }

    internal byte ReadFloatingBus()
    {
        var currentTactIndex = (CurrentFrameTact() + _tactsInFrame - 5) % _tactsInFrame;
        switch (_rendering[currentTactIndex].Phase)
        {
            case RenderPhaseBorderFetchPixel:
            case RenderPhaseDisplayB1FetchB2:
            case RenderPhaseDisplayB2FetchB1:
                return FloatingPixel(currentTactIndex);
            case RenderPhaseBorderFetchAttr:
            case RenderPhaseDisplayB1FetchA2:
            case RenderPhaseDisplayB2FetchA1:
                return FloatingAttr(currentTactIndex);
            default:
                return 0xff;
        }
    }

    /* The ULA's work at a frame tact: what it draws and reads, and where the pixels go */
    private protected struct UlaTact
    {
        /* The first of the two pixel words the tact draws */
        public int PixelIndex;

        /* The screen memory offsets of the bitmap and attribute bytes the tact fetches */
        public ushort PixelAddress;
        public ushort AttributeAddress;

        /* One of the RenderPhase constants */
        public byte Phase;
    }
}
