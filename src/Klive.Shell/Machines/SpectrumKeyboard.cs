using System.Globalization;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Input;
using Avalonia.Media;
using Klive.Emulation.Spectrum;
using Klive.Theming;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// What a click on a virtual keyboard does, by the place clicked. The ZX81's red legends are
/// <see cref="Shifted"/>, its functions <see cref="Extended"/> and its graphics <see cref="Graphics"/>.
/// </summary>
public enum KeyZone
{
    /// <summary>The key, its letter or keyword: the key.</summary>
    Key,

    /// <summary>The red Symbol Shift legend: the key with Symbol Shift.</summary>
    Symbol,

    /// <summary>The white legend above a number key: the key with Caps Shift.</summary>
    Shifted,

    /// <summary>The green legend above a key, or the ink above a number key: the extended mode, then the key.</summary>
    Extended,

    /// <summary>The red legend below a key: the extended mode, then the key with Symbol Shift.</summary>
    ExtendedShifted,

    /// <summary>The graphics block on 1-8: the graphics mode around the key.</summary>
    Graphics,
}

/// <summary>
/// A Sinclair computer's virtual keyboard, a ZX Spectrum's or a ZX81's or ZX80's, drawn as the current Klive IDE
/// draws it, in its units, scaled to fit (ZX Spectrum 48K plan, K3; ZX Spectrum 128K plan, K2; ZX80 and ZX81 plan, K2). The models give the keys and
/// their legends; this class draws them and turns clicks into keys.
/// </summary>
/// <remarks>
/// <para>
/// Each legend is a place to click, as in the current Klive IDE (<see cref="KeyZone"/>). A key
/// goes down with the button and up with it, so a long press holds it; the right button adds Caps
/// Shift. A click on Caps Shift or Symbol Shift latches it (<see cref="MachineKeys.Click"/>). A key
/// can stand for two (the 128K's INV VIDEO is Caps Shift and 4).
/// </para>
/// </remarks>
public abstract class SpectrumKeyboard : Control
{
    /* The graphics mode: the ROM's MODE variable, bit 1, in bank 5 on every model */
    private const int ModeAddress = 0x5C41;

    private readonly List<Legend> _legends = [];
    private FontFamily? _legendFont;
    private (int Key, KeyZone Zone)? _hover;

    /// <summary>Creates the keyboard that presses <paramref name="keys"/>.</summary>
    protected SpectrumKeyboard(MachineKeys keys)
    {
        Keys = keys ?? throw new ArgumentNullException(nameof(keys));
        ClipToBounds = true;
        keys.Changed += (_, _) => InvalidateVisual();
        ActualThemeVariantChanged += (_, _) => InvalidateVisual();
    }

    /// <summary>The keys the clicks press.</summary>
    public MachineKeys Keys { get; }

    /// <summary>The keyboard's width in its own units.</summary>
    public abstract double LogicalWidth { get; }

    /// <summary>The keyboard's height in its own units.</summary>
    public abstract double LogicalHeight { get; }

    /// <summary>The scale from the keyboard's units to the control's, and where its top left is.</summary>
    public (double Scale, Point Origin) Placement
    {
        get
        {
            var scale = Math.Max(0.01, Math.Min(Bounds.Width / LogicalWidth, Bounds.Height / LogicalHeight));
            var origin = new Point(
                (Bounds.Width - LogicalWidth * scale) / 2,
                (Bounds.Height - LogicalHeight * scale) / 2);
            return (scale, origin);
        }
    }

    /// <summary>The keys, in the order they are drawn.</summary>
    private protected abstract IReadOnlyList<KeyArea> Areas { get; }

    /* The right button on a green legend adds Caps Shift: the 128K's, not the 48K's */
    private protected virtual bool ExtendedTakesCapsShift => false;

    /* The frames before the graphics mode's closing keystroke */
    private protected virtual int GraphicsCloseDelay => 10;

    /// <summary>
    /// The centre of the place to click for <paramref name="key"/>'s <paramref name="zone"/>, in
    /// the control's coordinates; <see langword="null"/> when the key has no such place. A key that
    /// stands for two is <paramref name="key"/> with <paramref name="with"/>.
    /// </summary>
    public Point? PointOf(SpectrumKey key, KeyZone zone, SpectrumKey? with = null)
    {
        EnsureLegends();
        var (scale, origin) = Placement;
        // A key drawn in parts (the 128K's ENTER) has its legends on one of them.
        var areas = Areas;
        var legend = _legends.FirstOrDefault(l => areas[l.Key].Code == key && areas[l.Key].With == with && l.Zone == zone);
        return legend is null ? null : origin + legend.Bounds.Center * scale;
    }

    /// <summary>
    /// A point on <paramref name="key"/>'s ground that no legend covers, in the control's
    /// coordinates: where it shows whether the key is down.
    /// </summary>
    public Point GroundOf(SpectrumKey key, SpectrumKey? with = null)
    {
        var (scale, origin) = Placement;
        return origin + Areas[IndexOf(key, with)].Mark * scale;
    }

    /// <summary>The key and zone under <paramref name="point"/>, in the control's coordinates.</summary>
    public (SpectrumKey Key, KeyZone Zone)? HitTest(Point point) =>
        Hit(point) is { } hit ? (Areas[hit.Key].Code, hit.Zone) : null;

    /// <inheritdoc/>
    public override void Render(DrawingContext context)
    {
        EnsureLegends();
        var (scale, origin) = Placement;
        using var transform = context.PushTransform(Matrix.CreateScale(scale, scale) * Matrix.CreateTranslation(origin.X, origin.Y));
        var pressedBrush = Brush(TokenKeys.AccentSubtle);
        DrawBody(context);
        var areas = Areas;
        for (var i = 0; i < areas.Count; i++)
        {
            DrawKey(context, areas[i], IsPressed(areas[i]) ? pressedBrush : null);
        }

        var highlight = Brush(TokenKeys.AccentSolid);
        foreach (var legend in _legends)
        {
            var brush = IsHovered(legend) ? highlight : Brush(legend.Color);
            if (legend.Text is { } text)
            {
                var formatted = Format(text.Text, text.Size, brush);
                context.DrawText(formatted, legend.Bounds.TopLeft);
            }
            else if (legend.Draw is { } draw)
            {
                draw(context, legend.Bounds, brush);
            }
            else if (legend.Zone == KeyZone.Graphics)
            {
                var area = areas[legend.Key];
                DrawGlyph(context, area, legend.Bounds, brush, IsPressed(area) ? pressedBrush : null);
            }
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerMoved(PointerEventArgs e)
    {
        base.OnPointerMoved(e);
        Hover(Hit(e.GetPosition(this)));
    }

    /// <inheritdoc/>
    protected override void OnPointerExited(PointerEventArgs e)
    {
        base.OnPointerExited(e);
        Hover(null);
    }

    /// <inheritdoc/>
    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        base.OnPointerPressed(e);
        var point = e.GetCurrentPoint(this);
        var right = point.Properties.IsRightButtonPressed;
        if ((!point.Properties.IsLeftButtonPressed && !right) || Hit(point.Position) is not { } hit)
        {
            return;
        }
        if (Press(Areas[hit.Key], hit.Zone, right))
        {
            e.Pointer.Capture(this);
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerReleased(PointerReleasedEventArgs e)
    {
        base.OnPointerReleased(e);
        Keys.EndClick();
        if (e.Pointer.Captured == this)
        {
            e.Pointer.Capture(null);
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerCaptureLost(PointerCaptureLostEventArgs e)
    {
        base.OnPointerCaptureLost(e);
        Keys.EndClick();
    }

    /// <summary>
    /// What a click on <paramref name="key"/>'s <paramref name="zone"/> does, with the right button
    /// if <paramref name="right"/>. Returns whether it holds keys until the button goes up.
    /// </summary>
    internal bool Press(SpectrumKey key, KeyZone zone, bool right, SpectrumKey? with = null) =>
        Press(Areas[IndexOf(key, with)], zone, right);

    /* The keyboard's case, behind the keys; the strip's ground shows without one */
    private protected virtual void DrawBody(DrawingContext context)
    {
    }

    /*
     * A click on a legend that types a mode first: the extended and the graphics legends. Returns whether it
     * holds keys until the button goes up.
     */
    private protected virtual bool PressMode(KeyArea area, KeyZone zone, bool right)
    {
        var code = (int)area.Code;
        switch (zone)
        {
            case KeyZone.Extended:
                Keys.Type([
                    new(0, 2, [(int)CShift, (int)SShift]),
                    new(3, 2, right && ExtendedTakesCapsShift ? [code, (int)CShift] : [code]),
                ]);
                return false;
            case KeyZone.ExtendedShifted:
                Keys.Type([new(0, 2, [(int)CShift, (int)SShift]), new(3, 2, [code, (int)SShift])]);
                return false;
            case KeyZone.Graphics:
                Keys.Type(
                    [
                        new(0, 2, [(int)N9, (int)CShift]),
                        new(3, 2, right ? [code, (int)CShift] : [code]),
                        new(GraphicsCloseDelay, 2, [(int)N9, (int)CShift]),
                    ],
                    machine => (machine.ReadMemory(ModeAddress) & 0x02) == 0);
                return false;
            default:
                return false;
        }
    }

    /* The key's ground, and its raised face if it has one; `pressed` is the pressed key's brush */
    private protected abstract void DrawKey(DrawingContext context, KeyArea area, IBrush? pressed);

    /* The graphics block of 1-8 in `bounds`; `pressed` as for the key */
    private protected abstract void DrawGlyph(DrawingContext context, KeyArea area, Rect bounds, IBrush ink, IBrush? pressed);

    /* The legends of the key at `index`, through AddText and AddArea */
    private protected abstract void AddLegends(int index, KeyArea area);

    /* A legend's text, placed by its anchor and baseline as SVG places it */
    private protected void AddText(
        int index, string text, double size, double anchorX, double baseline, TextAnchor anchor, KeyZone zone, string color,
        bool hoverWithKey = false)
    {
        var formatted = Format(text, size, Brushes.White);
        var left = anchor switch
        {
            TextAnchor.End => anchorX - formatted.WidthIncludingTrailingWhitespace,
            TextAnchor.Middle => anchorX - formatted.WidthIncludingTrailingWhitespace / 2,
            _ => anchorX,
        };
        var bounds = new Rect(left, baseline - formatted.Baseline, formatted.WidthIncludingTrailingWhitespace, formatted.Height);
        _legends.Add(new Legend(index, zone, color, bounds, new LegendText(text, size))
        {
            HoverWithKey = hoverWithKey || zone == KeyZone.Key,
        });
    }

    /* A place to click with no text of its own: the graphics block, a wider symbol word */
    private protected void AddArea(int index, KeyZone zone, Rect bounds, string color) =>
        _legends.Add(new Legend(index, zone, color, bounds, null));

    /* A legend that is a drawing: the ZX81's outlined arrows and the graphics of its keys and the ZX80's */
    private protected void AddDrawing(int index, KeyZone zone, Rect bounds, string color, Action<DrawingContext, Rect, IBrush> draw) =>
        _legends.Add(new Legend(index, zone, color, bounds, null) { Draw = draw });

    private protected IBrush Brush(string token) =>
        this.TryFindResource(token, ActualThemeVariant, out var value) && value is IBrush brush ? brush : Brushes.Gray;

    private bool Press(KeyArea area, KeyZone zone, bool right)
    {
        var key = area.Code;
        switch (zone)
        {
            case KeyZone.Key:
                // A key that stands for two is one key: it latches nothing.
                return area.With is { } with && !right
                    ? Keys.Click([key, with], latch: false)
                    : Keys.Click(right ? [key, CShift] : [key]);
            case KeyZone.Symbol:
                return Keys.Click([key, SShift]);
            case KeyZone.Shifted:
                return Keys.Click([key, CShift]);
            default:
                return PressMode(area, zone, right);
        }
    }

    /* A key is down when its keys are: both of a key that stands for two */
    private bool IsPressed(KeyArea area) =>
        Keys.IsPressed(area.Code) && (area.With is not { } with || Keys.IsPressed(with));

    /* A key's own legends light up with it, and with the other places of the same key (the 128K's ENTER) */
    private bool IsHovered(Legend legend)
    {
        if (_hover is not { } hover)
        {
            return false;
        }
        if (hover == (legend.Key, legend.Zone))
        {
            return true;
        }
        if (!legend.HoverWithKey || hover.Zone != KeyZone.Key)
        {
            return false;
        }
        var (over, own) = (Areas[hover.Key], Areas[legend.Key]);
        return hover.Key == legend.Key || (over.Code == own.Code && over.With == own.With && over.Joined && own.Joined);
    }

    private int IndexOf(SpectrumKey key, SpectrumKey? with)
    {
        var areas = Areas;
        for (var i = 0; i < areas.Count; i++)
        {
            if (areas[i].Code == key && areas[i].With == with)
            {
                return i;
            }
        }
        throw new ArgumentException($"The keyboard has no {key}{(with is null ? "" : $" with {with}")}.", nameof(key));
    }

    private void Hover((int Key, KeyZone Zone)? hover)
    {
        if (hover == _hover)
        {
            return;
        }
        _hover = hover;
        // The style gives the place to click the hand cursor.
        Classes.Set("overZone", hover is not null);
        InvalidateVisual();
    }

    /* The legend on top wins, as the SVG's last element does; then the key's ground */
    private (int Key, KeyZone Zone)? Hit(Point point)
    {
        EnsureLegends();
        var (scale, origin) = Placement;
        var p = new Point((point.X - origin.X) / scale, (point.Y - origin.Y) / scale);
        for (var i = _legends.Count - 1; i >= 0; i--)
        {
            if (_legends[i].Bounds.Contains(p))
            {
                return (_legends[i].Key, _legends[i].Zone);
            }
        }
        var areas = Areas;
        for (var i = 0; i < areas.Count; i++)
        {
            if (areas[i].Ground.Contains(p))
            {
                return (i, KeyZone.Key);
            }
        }
        return null;
    }

    private FormattedText Format(string text, double size, IBrush brush) =>
        new(text, CultureInfo.InvariantCulture, FlowDirection.LeftToRight,
            new Typeface(_legendFont ?? FontFamily.Default, FontStyle.Normal, FontWeight.Bold), size, brush);

    /* The legends' places, measured in the keyboard's font; again when the font changes */
    private void EnsureLegends()
    {
        var font = GetValue(TextElement.FontFamilyProperty);
        if (_legends.Count > 0 && Equals(font, _legendFont))
        {
            return;
        }
        _legendFont = font;
        _legends.Clear();
        var areas = Areas;
        for (var i = 0; i < areas.Count; i++)
        {
            AddLegends(i, areas[i]);
        }
    }

    /// <summary>Where a text's anchor is, as SVG's <c>text-anchor</c>.</summary>
    private protected enum TextAnchor
    {
        Start,
        Middle,
        End,
    }

    /// <summary>
    /// A key in the keyboard's units: <see cref="Ground"/> takes the clicks no legend takes,
    /// <see cref="Mark"/> is a point of it no legend covers. A key that stands for two presses
    /// <see cref="Code"/> with <see cref="With"/>; a key drawn in parts is <see cref="Joined"/>.
    /// </summary>
    private protected record KeyArea(SpectrumKey Code, Rect Ground, Point Mark)
    {
        public SpectrumKey? With { get; init; }

        public int Glyph { get; init; }

        public bool Joined { get; init; }
    }

    private sealed record LegendText(string Text, double Size);

    /* A legend in the keyboard's units, or a place to click with no text of its own (Text null) */
    private sealed record Legend(int Key, KeyZone Zone, string Color, Rect Bounds, LegendText? Text)
    {
        public bool HoverWithKey { get; init; }

        public Action<DrawingContext, Rect, IBrush>? Draw { get; init; }
    }
}
