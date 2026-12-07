using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Media;
using Avalonia.Media.Immutable;
using Avalonia.Reactive;

namespace Klive.Theming.Icons;

/// <summary>
/// Draws an icon of the icon set (icons plan, I6, I7). Its colour is the inherited
/// <see cref="Foreground"/>, so a button's style colours it as it colours text, hover and disabled
/// states included. Its size is <see cref="Size"/>, or the <c>Klive.Icon.Sm</c> token, which
/// follows the zoom, when <see cref="Size"/> is not set. The icon's view box is scaled to the size
/// and its strokes with it, as Lucide draws them, at the weight of <see cref="StrokeWidth"/>. An
/// unknown id draws the <see cref="KliveIcons.Fallback"/>.
/// </summary>
public sealed class KliveIcon : Control
{
    /// <summary>The icon's id (<see cref="KliveIcons"/>).</summary>
    public static readonly StyledProperty<string?> IconProperty =
        AvaloniaProperty.Register<KliveIcon, string?>(nameof(Icon));

    /// <summary>The icon's width and height; NaN (the default) takes the <c>Klive.Icon.Sm</c> token.</summary>
    public static readonly StyledProperty<double> SizeProperty =
        AvaloniaProperty.Register<KliveIcon, double>(nameof(Size), double.NaN);

    /// <summary>
    /// How wide Lucide's standard 2-unit stroke is drawn, in view-box units; every stroke of the icon
    /// scales by the same ratio. Klive's weight is <see cref="DefaultStrokeWidth"/> (icons plan, I13).
    /// </summary>
    public static readonly StyledProperty<double> StrokeWidthProperty =
        AvaloniaProperty.Register<KliveIcon, double>(nameof(StrokeWidth), DefaultStrokeWidth);

    /// <summary>The colour every painted part takes; inherited, as text's is.</summary>
    public static readonly StyledProperty<IBrush?> ForegroundProperty =
        TextElement.ForegroundProperty.AddOwner<KliveIcon>();

    /// <summary>
    /// Klive's icon weight (I13): Lucide's 2-unit stroke drawn as 1.5 units, 1 px at 16 px and 1.5 px
    /// at 24 px, chosen by the project author from a comparison of weights.
    /// </summary>
    public const double DefaultStrokeWidth = 1.5;

    /// <summary>Lucide's stroke width, which <see cref="StrokeWidth"/> stands for.</summary>
    internal const double LucideStrokeWidth = 2;

    /// <summary>What <see cref="Size"/> NaN means when no <c>Klive.Icon.Sm</c> token is found.</summary>
    internal const double DefaultSize = 16;

    private double _tokenSize = DefaultSize;
    private IconDrawing? _drawing;

    static KliveIcon()
    {
        AffectsRender<KliveIcon>(IconProperty, ForegroundProperty, StrokeWidthProperty);
        AffectsMeasure<KliveIcon>(IconProperty, SizeProperty);
    }

    /// <summary>Makes an icon that follows the <c>Klive.Icon.Sm</c> token until a size is set.</summary>
    public KliveIcon()
    {
        this.GetResourceObservable(TokenKeys.IconSm).Subscribe(new AnonymousObserver<object?>(value =>
        {
            _tokenSize = value is double size ? size : DefaultSize;
            if (double.IsNaN(Size))
            {
                InvalidateMeasure();
                InvalidateVisual();
            }
        }));
    }

    /// <inheritdoc cref="IconProperty"/>
    public string? Icon
    {
        get => GetValue(IconProperty);
        set => SetValue(IconProperty, value);
    }

    /// <inheritdoc cref="SizeProperty"/>
    public double Size
    {
        get => GetValue(SizeProperty);
        set => SetValue(SizeProperty, value);
    }

    /// <inheritdoc cref="StrokeWidthProperty"/>
    public double StrokeWidth
    {
        get => GetValue(StrokeWidthProperty);
        set => SetValue(StrokeWidthProperty, value);
    }

    /// <inheritdoc cref="ForegroundProperty"/>
    public IBrush? Foreground
    {
        get => GetValue(ForegroundProperty);
        set => SetValue(ForegroundProperty, value);
    }

    /// <summary>The size the icon is drawn at: <see cref="Size"/>, or the token's.</summary>
    public double EffectiveSize => double.IsNaN(Size) ? _tokenSize : Size;

    /// <summary>What is drawn: the icon of <see cref="Icon"/>, or the fallback.</summary>
    public IconDrawing Drawing => _drawing ??= KliveIcons.Get(Icon);

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == IconProperty)
        {
            _drawing = null;
        }
    }

    /// <inheritdoc/>
    protected override Size MeasureOverride(Size availableSize) => new(EffectiveSize, EffectiveSize);

    /// <inheritdoc/>
    public override void Render(DrawingContext context)
    {
        var brush = Foreground;
        if (brush == null)
        {
            return;
        }

        var drawing = Drawing;
        var weight = StrokeWidth / LucideStrokeWidth;
        var size = EffectiveSize;
        var box = drawing.ViewBox;
        var scale = size / Math.Max(box.Width, box.Height);
        // Centred in what the layout gave it.
        var left = (Bounds.Width - (box.Width * scale)) / 2;
        var top = (Bounds.Height - (box.Height * scale)) / 2;
        var transform = Matrix.CreateTranslation(-box.X, -box.Y)
            * Matrix.CreateScale(scale, scale)
            * Matrix.CreateTranslation(left, top);

        using (context.PushTransform(transform))
        {
            foreach (var part in drawing.Parts)
            {
                using (part.Opacity < 1 ? context.PushOpacity(part.Opacity) : default(DrawingContext.PushedState?))
                {
                    context.DrawGeometry(part.Filled ? brush : null, part.Stroked ? Pen(brush, part, part.StrokeWidth * weight) : null, part.Geometry);
                }
            }
        }
    }

    private static ImmutablePen Pen(IBrush brush, IconPart part, double width)
    {
        // Avalonia measures dashes in stroke widths; SVG in user units.
        var dashes = part.Dashes.Count == 0 || width <= 0
            ? null
            : new ImmutableDashStyle(
                (part.Dashes.Count % 2 == 0 ? part.Dashes : [.. part.Dashes, .. part.Dashes])
                    .Select(dash => dash / width),
                0);
        return new ImmutablePen(brush.ToImmutable(), width, dashes, part.LineCap, part.LineJoin);
    }
}
