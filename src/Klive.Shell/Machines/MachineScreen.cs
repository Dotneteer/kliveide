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
/// drop whole lines of it. The bitmap is let go when the control leaves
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
    private readonly Action<MachineFrame> _copyFrame;
    private long _copiedNumber;

    /// <summary>Creates the screen; what does not fit is cut.</summary>
    public MachineScreen()
    {
        ClipToBounds = true;
        // One delegate for every frame: a lambda in Show would make a closure each time.
        _copyFrame = frame =>
        {
            Copy(frame);
            _copiedNumber = frame.Number;
        };
    }

    /// <summary>The picture, once a frame was shown; its size is the machine's picture's.</summary>
    public WriteableBitmap? Bitmap => _bitmap;

    /// <summary>The picture's size before the first frame, for the dark rectangle drawn instead.</summary>
    public PixelSize EmptySize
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
            var size = _bitmap?.PixelSize ?? EmptySize;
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
            var size = _bitmap?.PixelSize ?? EmptySize;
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
    /// Copies the newer of <paramref name="frames"/> into the picture and draws it. Returns the
    /// frame's number, or <see langword="null"/> before the machine's first frame.
    /// </summary>
    public long? Show(MachineFrames frames)
    {
        ArgumentNullException.ThrowIfNull(frames);
        if (!frames.Read(_copyFrame))
        {
            return null;
        }
        InvalidateVisual();
        return _copiedNumber;
    }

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
        var bounds = PictureBounds;
        if (_bitmap is null)
        {
            if (bounds.Width > 0 && this.TryFindResource(TokenKeys.DeviceScreen, ActualThemeVariant, out var value) && value is IBrush dark)
            {
                context.FillRectangle(dark, bounds);
            }
            return;
        }
        using (context.PushRenderOptions(bounds.Width >= _bitmap.PixelSize.Width ? _sharpPixels : _smoothPixels))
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

    private void Copy(MachineFrame frame)
    {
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
        for (var y = 0; y < frame.Height; y++)
        {
            Marshal.Copy(words, y * frame.Width, buffer.Address + (y * buffer.RowBytes), frame.Width);
        }
    }
}
