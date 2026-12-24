// Ported from the current Klive IDE's src/emu/machines/zx8081/wasm/zx8081/zx8081-video.c, commit
// 9189b86a72 (ZX80 and ZX81 plan, N1), without its calibration counters: sync and pixel bytes to a
// picture. It replaces CLK's Video.cpp and its CRT and keeps their semantics (MIT; Copyright (c) 2015
// Thomas Harte; the full notice is in Zx8081Machine.cs): sync is black, idle is white, and a shifted byte
// paints 8 pixels over 4 T, a 1 bit white.
//
// The beam: x is 2 pixels for each tact since the end of the last HSYNC, y the lines since the TV frame
// started; HSYNC's end starts a line. A VSYNC of at least a line ends the TV frame, which is published from
// the raw raster into the visible window, once the frame has enough lines for the TV to lock. With no VSYNC
// (FAST mode, a crashed program) the TV's vertical oscillator ends the frame anyway after 1.25 frames of
// lines, and a line with no HSYNC for two line times is ended by the horizontal one.

namespace Klive.Emulation.Machines.Zx8081;

public sealed partial class Zx8081Machine
{
    /* The raw raster: a pixel for each half tact, 207 T a line; enough lines for the TV's flywheel */
    private const int RawWidth = 416;
    private const int RawLines = 400;

    /* The visible window cut from the raw raster */
    private const int WindowWidth = 352;
    private const int WindowHeightPal = 288;
    private const int WindowHeightNtsc = 240;

    /*
     * Where the window starts in the raw raster, so that the ROM's 256 x 192 picture is centred: 48 pixels of
     * border at each side, and 48 lines (PAL) or 24 lines (NTSC) above it. The ZX80's HSYNC ends 1 T later,
     * so its picture starts 2 pixels earlier in the raw line.
     */
    private const int WindowLeftZx81 = 26;
    private const int WindowLeftZx80 = 24;
    private const int WindowTop = 9;

    private const uint Black = 0xff000000;
    private const uint White = 0xffffffff;

    /* A VSYNC this long is a frame sync; shorter ones (LOAD's stripes) only paint black */
    private const int VsyncMinTacts = LineTacts;
    /* The TV cannot lock to a frame of fewer lines */
    private const int MinFrameLines = 200;
    private const int FlywheelLinesPal = 390;
    private const int FlywheelLinesNtsc = 328;
    private const int HorizontalFlywheelTacts = 2 * LineTacts;

    private readonly uint[] _rawRaster = new uint[RawLines * RawWidth];
    private readonly uint[] _pixelBuffer = new uint[WindowWidth * WindowHeightPal];

    private int _screenHeight = WindowHeightPal;
    private int _windowLeft = WindowLeftZx81;
    private int _flywheelLines = FlywheelLinesPal;
    private int _beamY;
    private long _lineStartTact;
    private long _vsyncStartTact;
    private bool _vsync;
    private bool _hsync;
    private long _tvFrames;
    private int _lastFrameLines;

    /// <inheritdoc/>
    public int ScreenWidth => WindowWidth;

    /// <summary>The picture's height in pixels, with the border: 288 lines, or 240 on an NTSC machine.</summary>
    public int ScreenHeight => _screenHeight;

    /// <summary>The last whole picture the TV got, as ARGB words.</summary>
    public ReadOnlySpan<uint> PixelBuffer => _pixelBuffer.AsSpan(0, WindowWidth * _screenHeight);

    /// <inheritdoc/>
    public int PixelBufferStartOffset => 0;

    // For the tests
    internal long TvFrames => _tvFrames;

    internal int LastFrameLines => _lastFrameLines;

    private void VideoConfigure()
    {
        _screenHeight = Model.IsNtsc ? WindowHeightNtsc : WindowHeightPal;
        _windowLeft = _isZx81 ? WindowLeftZx81 : WindowLeftZx80;
        _flywheelLines = Model.IsNtsc ? FlywheelLinesNtsc : FlywheelLinesPal;
    }

    private Span<uint> RawLine(int y) => _rawRaster.AsSpan(y * RawWidth, RawWidth);

    private int BeamX() => (int)Math.Min((_cpu.Tacts - _lineStartTact) * 2, RawWidth);

    private void PaintFrom(int x, uint color) => RawLine(_beamY)[x..].Fill(color);

    /* Copies the window out of the raw raster: the picture the IDE shows until the next TV frame */
    private void PublishFrame()
    {
        var lines = _beamY + 1;
        for (var y = 0; y < _screenHeight; y++)
        {
            var target = _pixelBuffer.AsSpan(y * WindowWidth, WindowWidth);
            var rawY = WindowTop + y;
            if (rawY < lines)
            {
                RawLine(rawY).Slice(_windowLeft, WindowWidth).CopyTo(target);
            }
            else
            {
                // No signal: the frame ended before this line.
                target.Fill(Black);
            }
        }
        _lastFrameLines = lines;
        _tvFrames++;
    }

    /* HSYNC, or the TV's horizontal flywheel, ended a line at `tact`: a new one starts */
    private void StartLine(long tact)
    {
        _lineStartTact = tact;
        if (++_beamY >= _flywheelLines)
        {
            // The vertical flywheel: no frame sync came.
            _beamY--;
            PublishFrame();
            _beamY = 0;
        }
        PaintFrom(0, _vsync ? Black : White);
    }

    /* Once an instruction: the horizontal flywheel for a line with no HSYNC (a ZX80 computing) */
    private void VideoCheckFlywheel()
    {
        if (_cpu.Tacts - _lineStartTact >= HorizontalFlywheelTacts)
        {
            StartLine(_lineStartTact + LineTacts);
        }
    }

    private void VideoSetVsync(bool on)
    {
        if (on == _vsync)
        {
            return;
        }
        _vsync = on;
        PaintFrom(BeamX(), on ? Black : White);
        if (on)
        {
            _vsyncStartTact = _cpu.Tacts;
        }
        else if (_cpu.Tacts - _vsyncStartTact >= VsyncMinTacts && _beamY >= MinFrameLines)
        {
            PublishFrame();
            _beamY = 0;
            // The rest of this line is the new frame's first line.
            PaintFrom(0, White);
        }
    }

    /* The 8 pixels of a shifted byte (a 1 bit is white) at the beam; none during a sync */
    private void VideoOutputByte(byte pattern)
    {
        if (_vsync || _hsync)
        {
            return;
        }
        var pixels = RawLine(_beamY)[BeamX()..];
        for (var bit = 0; bit < 8 && bit < pixels.Length; bit++)
        {
            pixels[bit] = ((pattern << bit) & 0x80) != 0 ? White : Black;
        }
    }

    private void VideoReset()
    {
        _beamY = 0;
        _lineStartTact = _cpu.Tacts;
        _vsync = false;
        _hsync = false;
        Array.Fill(_rawRaster, White);
        Array.Fill(_pixelBuffer, White);
    }
}
