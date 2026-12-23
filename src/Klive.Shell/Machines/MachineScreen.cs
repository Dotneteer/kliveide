using System.Diagnostics;
using System.Runtime.InteropServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Klive.Theming;

namespace Klive.Shell.Machines;

/// <summary>
/// The machine's picture (ZX Spectrum 48K plan, P1): a bitmap the size of the machine's picture,
/// scaled into the control by <see cref="Scaling"/> with nearest-neighbour sampling, so the pixels
/// stay sharp. It keeps the picture's aspect ratio and is centred on whole units, so a step's
/// pixels stay even. A picture that has to shrink is smoothed instead: nearest-neighbour would
/// drop whole lines of it. A machine whose pixels are not square, as the Timex's (ZX Spectrum clones plan,
/// U4), shows at its picture's right shape: the scale counts pixels of the picture's height. The bitmap is let go when the control leaves
/// the window (a pop-out moves it), and the next frame makes it again. Before the first picture,
/// the screen is a dark rectangle of <see cref="EmptySize"/> (<c>Klive.Device.Screen</c>).
/// </summary>
#pragma warning disable CA1001 // A control is not disposed: it lets the bitmap go when it leaves the visual tree.
public sealed class MachineScreen : Control
#pragma warning restore CA1001
{
    private static readonly RenderOptions _sharpPixels = new() { BitmapInterpolationMode = BitmapInterpolationMode.None };
    private static readonly RenderOptions _smoothPixels = new() { BitmapInterpolationMode = BitmapInterpolationMode.HighQuality };

    private WriteableBitmap? _bitmap;
    private bool _shown;
    private readonly Action<MachineFrame> _copyFrame;
    private long _copiedSequence;
    private double _pixelAspectRatio = 1;

    /// <summary>Creates the screen; what does not fit is cut.</summary>
    public MachineScreen()
    {
        ClipToBounds = true;
        // One delegate for every frame: a lambda in Render would make a closure each time.
        _copyFrame = frame =>
        {
            if (frame.Sequence == _copiedSequence && _bitmap is not null)
            {
                return;
            }
            var start = Stopwatch.GetTimestamp();
            Copy(frame);
            _copiedSequence = frame.Sequence;
            ShownFrame = frame.Number;
            LastCopyMilliseconds = Stopwatch.GetElapsedTime(start).TotalMilliseconds;
            _shown = true;
        };
    }

    /// <summary>The picture, once a frame was shown; its size is the machine's picture's.</summary>
    public WriteableBitmap? Bitmap => _bitmap;

    /// <summary>
    /// The picture's size at the scale 1, in the control's units: the bitmap's, with its pixels as wide as they
    /// show; <see cref="EmptySize"/> before the first frame.
    /// </summary>
    public Size PictureSize => _bitmap is { } bitmap
        ? new Size(bitmap.PixelSize.Width * _pixelAspectRatio, bitmap.PixelSize.Height)
        : EmptySize;

    /// <summary>The picture's size at the scale 1 before the first frame, for the dark rectangle drawn instead.</summary>
    public Size EmptySize
    {
        get;
        set
        {
            field = value;
            InvalidateVisual();
        }
    }

    /// <summary>How the picture is scaled into the control (View › Emulator Screen); to fit by default.</summary>
    public ScreenScaling Scaling
    {
        get;
        set
        {
            if (field == value)
            {
                return;
            }
            field = value;
            InvalidateVisual();
            ScalingChanged?.Invoke(this, EventArgs.Empty);
        }
    } = ScreenScaling.Fit;

    /// <summary>Raised when <see cref="Scaling"/> changed, and with it <see cref="PictureBounds"/>.</summary>
    public event EventHandler? ScalingChanged;

    /// <summary>The picture's scale: machine pixels to the control's units, by <see cref="Scaling"/>.</summary>
    public double Scale
    {
        get
        {
            var size = PictureSize;
            return ScreenScalingRule.Scale(Scaling, size.Width, size.Height, Bounds.Width, Bounds.Height);
        }
    }

    /// <summary>
    /// Where the picture, or the dark rectangle before it, is drawn in the control: centred, at
    /// <see cref="Scale"/>. A picture larger than the control, at the least scale, is cut at its edges.
    /// </summary>
    public Rect PictureBounds
    {
        get
        {
            var size = PictureSize;
            if (size.Width <= 0 || size.Height <= 0 || Bounds.Width <= 0 || Bounds.Height <= 0)
            {
                return default;
            }
            var scale = Scale;
            var width = size.Width * scale;
            var height = size.Height * scale;
            return new Rect(Math.Round((Bounds.Width - width) / 2), Math.Round((Bounds.Height - height) / 2), width, height);
        }
    }

    /// <summary>
    /// Where the pictures come from: at each render, the screen copies the newest of them, if it
    /// has not shown it yet (ZX Spectrum 48K performance plan, step 5). So the copy happens on the
    /// display's schedule, once however many frames arrived since the last render, and not at all
    /// while the screen is not rendered, as behind another tab. A new frame only needs
    /// <see cref="Visual.InvalidateVisual"/>.
    /// </summary>
    public MachineFrames? Source
    {
        get;
        set
        {
            field = value;
            InvalidateVisual();
        }
    }

    /// <summary>The machine's frame number of the picture shown last.</summary>
    public long ShownFrame { get; private set; }

    /// <summary>How long the last picture's copy into the bitmap took, in milliseconds.</summary>
    public double LastCopyMilliseconds { get; private set; }

    /// <summary>
    /// Raised in a render that copied a newer picture. A handler must not change the layout: it
    /// runs inside the render.
    /// </summary>
    public event EventHandler? FrameShown;

    /// <summary>Lets the picture go, as for a new machine: the dark rectangle shows until the next frame.</summary>
    public void Clear()
    {
        _bitmap?.Dispose();
        _bitmap = null;
        InvalidateVisual();
    }

    /// <inheritdoc/>
    public override void Render(DrawingContext context)
    {
        base.Render(context);
        _shown = false;
        Source?.Read(_copyFrame);
        if (_shown)
        {
            FrameShown?.Invoke(this, EventArgs.Empty);
        }
        var bounds = PictureBounds;
        if (_bitmap is null)
        {
            if (bounds.Width > 0 && this.TryFindResource(TokenKeys.DeviceScreen, ActualThemeVariant, out var value) && value is IBrush dark)
            {
                context.FillRectangle(dark, bounds);
            }
            return;
        }
        using (context.PushRenderOptions(IsSharp(bounds) ? _sharpPixels : _smoothPixels))
        {
            context.DrawImage(_bitmap, new Rect(_bitmap.Size), bounds);
        }
    }

    /// <inheritdoc/>
    protected override void OnDetachedFromVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnDetachedFromVisualTree(e);
        _bitmap?.Dispose();
        _bitmap = null;
    }

    /*
     * Nearest-neighbour keeps every line and column: the picture does not shrink, and pixels narrower than
     * a unit have a device pixel each, as the Timex's have on a HiDPI display.
     */
    private bool IsSharp(Rect bounds) =>
        bounds.Height >= _bitmap!.PixelSize.Height
        && bounds.Width * (_pixelAspectRatio < 1 ? TopLevel.GetTopLevel(this)?.RenderScaling ?? 1 : 1) >= _bitmap.PixelSize.Width;

    private void Copy(MachineFrame frame)
    {
        _pixelAspectRatio = frame.PixelAspectRatio;
        var size = new PixelSize(frame.Width, frame.Height);
        if (_bitmap is null || _bitmap.PixelSize != size)
        {
            _bitmap?.Dispose();
            // The machine's words are R, G, B, A in memory: 0xAABBGGRR.
            _bitmap = new WriteableBitmap(size, new Vector(96, 96), PixelFormat.Rgba8888, AlphaFormat.Opaque);
        }
        using var buffer = _bitmap.Lock();
        // A uint[] is an int[] to the runtime, which Marshal.Copy takes.
        var words = (int[])(object)frame.Pixels;
        if (buffer.RowBytes == frame.Width * sizeof(uint))
        {
            // The lines follow each other with no padding: one copy.
            Marshal.Copy(words, 0, buffer.Address, frame.Width * frame.Height);
            return;
        }
        for (var y = 0; y < frame.Height; y++)
        {
            Marshal.Copy(words, y * frame.Width, buffer.Address + (y * buffer.RowBytes), frame.Width);
        }
    }
}
