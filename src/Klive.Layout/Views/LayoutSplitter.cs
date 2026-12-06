using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Media;

namespace Klive.Layout.Views;

/// <summary>
/// The splitter on the inner edge of a side bar or the panel (rules L4, L6). It draws a line on
/// the edge, and fills itself while the mouse is over it or drags it. Dragging it asks the model
/// for a new size, which may hide the part; the splitter stays until the drag ends, so dragging
/// back out opens the part again.
/// </summary>
public sealed class LayoutSplitter : Control
{
    /// <summary>The line on the edge.</summary>
    public static readonly StyledProperty<IBrush?> LineBrushProperty =
        AvaloniaProperty.Register<LayoutSplitter, IBrush?>(nameof(LineBrush));

    /// <summary>The fill while the mouse is over the splitter or drags it.</summary>
    public static readonly StyledProperty<IBrush?> HighlightBrushProperty =
        AvaloniaProperty.Register<LayoutSplitter, IBrush?>(nameof(HighlightBrush));

    private readonly LayoutHost _host;
    private Point _start;
    private double _startSize;

    static LayoutSplitter() => AffectsRender<LayoutSplitter>(LineBrushProperty, HighlightBrushProperty);

    internal LayoutSplitter(LayoutHost host, LayoutPart part)
    {
        _host = host;
        Part = part;
        Cursor = new Cursor(part == LayoutPart.Panel ? StandardCursorType.SizeNorthSouth : StandardCursorType.SizeWestEast);
    }

    /// <summary>The part whose size the splitter changes.</summary>
    public LayoutPart Part { get; }

    /// <summary>Whether the splitter is being dragged.</summary>
    public bool IsDragging { get; private set; }

    /// <summary>The line on the edge.</summary>
    public IBrush? LineBrush
    {
        get => GetValue(LineBrushProperty);
        set => SetValue(LineBrushProperty, value);
    }

    /// <summary>The fill while the mouse is over the splitter or drags it.</summary>
    public IBrush? HighlightBrush
    {
        get => GetValue(HighlightBrushProperty);
        set => SetValue(HighlightBrushProperty, value);
    }

    /// <inheritdoc/>
    public override void Render(DrawingContext context)
    {
        var bounds = new Rect(Bounds.Size);
        // A transparent fill makes the whole splitter hit-testable, not only its line.
        context.FillRectangle(Brushes.Transparent, bounds);
        if ((IsPointerOver || IsDragging) && HighlightBrush is { } highlight)
        {
            context.FillRectangle(highlight, bounds);
        }
        else if (LineBrush is { } line)
        {
            // The line sits on the edge itself, which is the splitter's middle.
            context.FillRectangle(line, Part == LayoutPart.Panel
                ? new Rect(0, Math.Floor(bounds.Height / 2), bounds.Width, 1)
                : new Rect(Math.Floor(bounds.Width / 2), 0, 1, bounds.Height));
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        base.OnPointerPressed(e);
        if (!e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
        {
            return;
        }

        e.Pointer.Capture(this);
        _start = e.GetPosition(_host);
        _startSize = _host.ShownSizeOf(Part);
        IsDragging = true;
        e.Handled = true;
        InvalidateVisual();
    }

    /// <inheritdoc/>
    protected override void OnPointerMoved(PointerEventArgs e)
    {
        base.OnPointerMoved(e);
        if (!IsDragging)
        {
            return;
        }

        var moved = e.GetPosition(_host) - _start;
        _host.DragTo(Part, _startSize + (_host.GrowsTowardsPositive(Part) ? 1 : -1) * (Part == LayoutPart.Panel ? moved.Y : moved.X));
        e.Handled = true;
    }

    /// <inheritdoc/>
    protected override void OnPointerReleased(PointerReleasedEventArgs e)
    {
        base.OnPointerReleased(e);
        if (IsDragging)
        {
            e.Pointer.Capture(null);
            e.Handled = true;
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerCaptureLost(PointerCaptureLostEventArgs e)
    {
        base.OnPointerCaptureLost(e);
        IsDragging = false;
        _host.Sync();
        InvalidateVisual();
    }

    /// <inheritdoc/>
    protected override void OnPointerEntered(PointerEventArgs e)
    {
        base.OnPointerEntered(e);
        InvalidateVisual();
    }

    /// <inheritdoc/>
    protected override void OnPointerExited(PointerEventArgs e)
    {
        base.OnPointerExited(e);
        InvalidateVisual();
    }
}
