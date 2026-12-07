using System.Runtime.InteropServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;

namespace Klive.Shell.Machines;

/// <summary>
/// The machine's picture (ZX Spectrum 48K plan, P1): a bitmap the size of the machine's picture,
/// scaled up to fill the control with nearest-neighbour sampling, so the pixels stay sharp. It
/// keeps the picture's aspect ratio and is centred. A picture that has to shrink, in a small
/// window, is smoothed instead: nearest-neighbour would drop whole lines of it. The bitmap is let go when the control leaves
/// the window (a pop-out moves it), and the next frame makes it again.
/// </summary>
#pragma warning disable CA1001 // A control is not disposed: it lets the bitmap go when it leaves the visual tree.
public sealed class MachineScreen : Control
#pragma warning restore CA1001
{
    private static readonly RenderOptions _sharpPixels = new() { BitmapInterpolationMode = BitmapInterpolationMode.None };
    private static readonly RenderOptions _smoothPixels = new() { BitmapInterpolationMode = BitmapInterpolationMode.HighQuality };

    private WriteableBitmap? _bitmap;

    /// <summary>The picture, once a frame was shown; its size is the machine's picture's.</summary>
    public WriteableBitmap? Bitmap => _bitmap;

    /// <summary>Where the picture is drawn in the control.</summary>
    public Rect PictureBounds
    {
        get
        {
            if (_bitmap is null || Bounds.Width <= 0 || Bounds.Height <= 0)
            {
                return default;
            }
            var size = _bitmap.PixelSize;
            var scale = Math.Min(Bounds.Width / size.Width, Bounds.Height / size.Height);
            var width = size.Width * scale;
            var height = size.Height * scale;
            return new Rect((Bounds.Width - width) / 2, (Bounds.Height - height) / 2, width, height);
        }
    }

    /// <summary>
    /// Copies the newer of <paramref name="frames"/> into the picture and draws it. Returns the
    /// frame's number, or <see langword="null"/> before the machine's first frame.
    /// </summary>
    public long? Show(MachineFrames frames)
    {
        ArgumentNullException.ThrowIfNull(frames);
        long? number = null;
        frames.Read(frame =>
        {
            Copy(frame);
            number = frame.Number;
        });
        if (number is not null)
        {
            InvalidateVisual();
        }
        return number;
    }

    /// <inheritdoc/>
    public override void Render(DrawingContext context)
    {
        base.Render(context);
        if (_bitmap is null)
        {
            return;
        }
        var bounds = PictureBounds;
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
