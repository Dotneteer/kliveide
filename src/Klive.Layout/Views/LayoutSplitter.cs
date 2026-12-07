using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Media;

namespace Klive.Layout.Views;

/// <summary>
/// A splitter on an edge between two parts (rule L4): the inner edge of a side bar or the panel,
/// or the edge between two expanded panes. It draws a line on the edge, and fills itself while
/// the mouse is over it or drags it. While it is dragged, it reports how far it has moved since the
/// drag started; its owner asks the model for the new sizes.
/// </summary>
public sealed class LayoutSplitter : Control
{
    /// <summary>The line on the edge.</summary>
    public static readonly StyledProperty<IBrush?> LineBrushProperty =
        AvaloniaProperty.Register<LayoutSplitter, IBrush?>(nameof(LineBrush));

    /// <summary>The fill while the mouse is over the splitter or drags it.</summary>
    public static readonly StyledProperty<IBrush?> HighlightBrushProperty =
        AvaloniaProperty.Register<LayoutSplitter, IBrush?>(nameof(HighlightBrush));

    private readonly Action _dragStarted;
    private readonly Action<double> _dragged;
    private readonly Action _dragEnded;
    private Point _start;

    static LayoutSplitter() => AffectsRender<LayoutSplitter>(LineBrushProperty, HighlightBrushProperty);

    /// <summary>Creates a splitter.</summary>
    /// <param name="isHorizontal">Whether it lies horizontally, between parts above and below each other.</param>
    /// <param name="dragStarted">Called when a drag starts.</param>
    /// <param name="dragged">Called while dragging, with the distance moved since the drag started: right or down is positive.</param>
    /// <param name="dragEnded">Called when the drag ends.</param>
    internal LayoutSplitter(bool isHorizontal, Action dragStarted, Action<double> dragged, Action dragEnded)
    {
        IsHorizontal = isHorizontal;
        _dragStarted = dragStarted;
        _dragged = dragged;
        _dragEnded = dragEnded;
        CursorType = isHorizontal ? StandardCursorType.SizeNorthSouth : StandardCursorType.SizeWestEast;
    }

    /// <summary>The splitter's cursor: two-way, or one-way below its part's minimum (L6a).</summary>
    internal StandardCursorType CursorType
    {
        get;
        set
        {
            if (field != value || Cursor is null)
            {
                field = value;
                Cursor = new Cursor(value);
            }
        }
    }

    /// <summary>Whether the splitter lies horizontally, between parts above and below each other.</summary>
    public bool IsHorizontal { get; }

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
            context.FillRectangle(line, IsHorizontal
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
        // Measured against the parent, which does not move while the splitter does.
        _start = e.GetPosition(Parent as Visual);
        IsDragging = true;
        _dragStarted();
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

        var moved = e.GetPosition(Parent as Visual) - _start;
        _dragged(IsHorizontal ? moved.Y : moved.X);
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
        _dragEnded();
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
