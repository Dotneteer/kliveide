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
/// The ZX Spectrum 48K's virtual keyboard (ZX Spectrum 48K plan, K3), drawn as the current Klive
/// IDE's <c>Sp48Keyboard.tsx</c> and <c>Sp48Key.tsx</c> draw it, in the same units, scaled to fit.
/// </summary>
/// <remarks>
/// <para>
/// Each legend is a place to click, as in the current Klive IDE. The key, its letter and keyword
/// press the key (the right button adds Caps Shift); the red Symbol Shift legend presses the key
/// with Symbol Shift; the white legend above a number key presses it with Caps Shift; the green
/// legend above a key and the red one below it type the extended mode first; a graphics block
/// types the graphics mode around the key (the right button adds Caps Shift), unless the machine
/// is in the graphics mode already. A key goes down with the button and up with it, so a long
/// press holds it. A click on Caps Shift or Symbol Shift latches it (<see cref="MachineKeys.Click"/>).
/// </para>
/// <para>
/// Two legends differ from the current Klive IDE's, whose characters the IDE's font does not have:
/// the arrows on 5-8 and the underscore on 0.
/// </para>
/// </remarks>
public sealed class ZxSpectrum48Keyboard : Control
{
    /// <summary>The keyboard's width in its own units: the widest row.</summary>
    public const double LogicalWidth = 1150;

    /// <summary>The keyboard's height in its own units: the number row and three others.</summary>
    public const double LogicalHeight = NumberRowHeight + 3 * RowHeight;

    private const double KeyWidth = 100;
    private const double Gap = 4;
    private const double RowHeight = 128;
    private const double NumberRowHeight = 148;

    /* The extended mode: both shifts; the graphics mode: Caps Shift and 9 (the ROM's MODE variable, bit 1) */
    private const int ModeAddress = 0x5C41;

    private static readonly List<KeyFace> _faces = Layout();

    private readonly List<Legend> _legends = [];
    private FontFamily? _legendFont;
    private (int Key, KeyZone Zone)? _hover;

    /// <summary>Creates the keyboard that presses <paramref name="keys"/>.</summary>
    public ZxSpectrum48Keyboard(MachineKeys keys)
    {
        Keys = keys ?? throw new ArgumentNullException(nameof(keys));
        ClipToBounds = true;
        keys.Changed += (_, _) => InvalidateVisual();
        ActualThemeVariantChanged += (_, _) => InvalidateVisual();
    }

    /// <summary>The keys the clicks press.</summary>
    public MachineKeys Keys { get; }

    /// <summary>What a click does, by the place clicked.</summary>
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

    /// <summary>
    /// The centre of the place to click for <paramref name="key"/>'s <paramref name="zone"/>, in
    /// the control's coordinates; <see langword="null"/> when the key has no such place.
    /// </summary>
    public Point? PointOf(SpectrumKey key, KeyZone zone)
    {
        EnsureLegends();
        var (scale, origin) = Placement;
        var index = _faces.FindIndex(f => f.Code == key);
        // Every key has a legend of its own zone: its letter, or its name.
        var legend = _legends.FirstOrDefault(l => l.Key == index && l.Zone == zone);
        return legend is null ? null : origin + legend.Bounds.Center * scale;
    }

    /// <summary>
    /// A point on <paramref name="key"/>'s ground that no legend covers, near its bottom left corner,
    /// in the control's coordinates: where it shows whether the key is down.
    /// </summary>
    public Point GroundOf(SpectrumKey key)
    {
        var (scale, origin) = Placement;
        var rect = _faces.Find(f => f.Code == key)!.KeyRect;
        return origin + new Point(rect.X + 6, rect.Bottom - 4) * scale;
    }

    /// <summary>The key and zone under <paramref name="point"/>, in the control's coordinates.</summary>
    public (SpectrumKey Key, KeyZone Zone)? HitTest(Point point) =>
        Hit(point) is { } hit ? (_faces[hit.Key].Code, hit.Zone) : null;

    /// <inheritdoc/>
    public override void Render(DrawingContext context)
    {
        EnsureLegends();
        var (scale, origin) = Placement;
        using var transform = context.PushTransform(Matrix.CreateScale(scale, scale) * Matrix.CreateTranslation(origin.X, origin.Y));
        var keyBrush = Brush(TokenKeys.DeviceKey);
        var pressedBrush = Brush(TokenKeys.AccentSubtle);
        for (var i = 0; i < _faces.Count; i++)
        {
            var face = _faces[i];
            context.DrawRectangle(Keys.IsPressed(face.Code) ? pressedBrush : keyBrush, null, face.KeyRect, 8, 8);
        }

        var highlight = Brush(TokenKeys.AccentSolid);
        foreach (var legend in _legends)
        {
            var hovered = _hover == (legend.Key, legend.Zone)
                || (legend.HoverWithKey && _hover == (legend.Key, KeyZone.Key));
            var brush = hovered ? highlight : Brush(legend.Color);
            if (legend.Text is { } text)
            {
                var formatted = Format(text.Text, text.Size, brush);
                context.DrawText(formatted, legend.Bounds.TopLeft);
            }
            else if (legend.Zone == KeyZone.Graphics)
            {
                DrawGlyph(context, legend, brush, Keys.IsPressed(_faces[legend.Key].Code) ? pressedBrush : keyBrush);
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
        if ((!point.Properties.IsLeftButtonPressed && !right) || HitTest(point.Position) is not { } hit)
        {
            return;
        }
        if (Press(hit.Key, hit.Zone, right))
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
    internal bool Press(SpectrumKey key, KeyZone zone, bool right)
    {
        var code = (int)key;
        switch (zone)
        {
            case KeyZone.Key:
                return Keys.Click(right ? [key, CShift] : [key]);
            case KeyZone.Symbol:
                return Keys.Click([key, SShift]);
            case KeyZone.Shifted:
                return Keys.Click([key, CShift]);
            case KeyZone.Extended:
                Keys.Type([new(0, 2, [(int)CShift, (int)SShift]), new(3, 2, [code])]);
                return false;
            case KeyZone.ExtendedShifted:
                Keys.Type([new(0, 2, [(int)CShift, (int)SShift]), new(3, 2, [code, (int)SShift])]);
                return false;
            case KeyZone.Graphics:
                Keys.Type(
                    [
                        new(0, 2, [(int)N9, (int)CShift]),
                        new(3, 2, right ? [code, (int)CShift] : [code]),
                        new(10, 2, [(int)N9, (int)CShift]),
                    ],
                    machine => (machine.ReadMemory(ModeAddress) & 0x02) == 0);
                return false;
            default:
                return false;
        }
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
        for (var i = 0; i < _faces.Count; i++)
        {
            if (_faces[i].KeyRect.Contains(p))
            {
                return (i, KeyZone.Key);
            }
        }
        return null;
    }

    private static void DrawGlyph(DrawingContext context, Legend legend, IBrush ink, IBrush ground)
    {
        var block = legend.Bounds.Deflate(1.5);
        context.DrawRectangle(ink, new Pen(ink, 3), block);
        var glyph = _faces[legend.Key].Glyph;
        // The quarters left blank, as the current Klive IDE draws them.
        if ((glyph & 0x01) != 0)
        {
            context.DrawRectangle(ground, null, new Rect(block.X + 11, block.Y, 12, 12));
        }
        if ((glyph & 0x02) != 0)
        {
            context.DrawRectangle(ground, null, new Rect(block.X, block.Y, 12, 12));
        }
        if ((glyph & 0x04) != 0)
        {
            context.DrawRectangle(ground, null, new Rect(block.X + 11, block.Y + 11, 12, 12));
        }
    }

    private IBrush Brush(string token) =>
        this.TryFindResource(token, ActualThemeVariant, out var value) && value is IBrush brush ? brush : Brushes.Gray;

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
        for (var i = 0; i < _faces.Count; i++)
        {
            AddLegends(i, _faces[i]);
        }
    }

    /* The current Klive IDE's Sp48Key: each text at its baseline, in the SVG's order */
    private void AddLegends(int index, KeyFace face)
    {
        var x = face.X;
        var y = face.Y;
        var offset = face.TopNum is null ? 0 : 20;
        var width = face.Width;
        if (face.Main is { } main)
        {
            Text(main, 36, x + 12, y + 70 + offset, Anchor.Start, KeyZone.Key, TokenKeys.DeviceLegendMain);
        }
        if (face.Keyword is { } keyword)
        {
            Text(keyword, 22, x + 88, y + 92 + offset, Anchor.End, KeyZone.Key, TokenKeys.DeviceLegendMain);
        }
        if (face.SymbolWord is not null)
        {
            // The symbol word's place to click is wider than its text.
            _legends.Add(new Legend(index, KeyZone.Symbol, TokenKeys.DeviceLegendSymbol,
                new Rect(x + 44, y + 34 + offset, 54, 40), null));
        }
        if (face.Symbol is { } symbol)
        {
            var size = face.TopNum is null ? 28 : 24;
            Text(symbol, size, x + 64, y + (face.TopNum is null ? 64 : 90) + offset, Anchor.Middle, KeyZone.Symbol,
                TokenKeys.DeviceLegendSymbol);
        }
        if (face.SymbolWord is { } symbolWord)
        {
            Text(symbolWord, 18, x + 92, y + 58 + offset, Anchor.End, KeyZone.Symbol, TokenKeys.DeviceLegendSymbol);
        }
        if (face.Above is { } above)
        {
            // Above a number key, the white legend is the key with Caps Shift (EDIT, CAPS LOCK...).
            Text(above, 20, x, y + 20 + offset, Anchor.Start,
                face.TopNum is null ? KeyZone.Extended : KeyZone.Shifted,
                face.TopNum is null ? TokenKeys.DeviceLegendAbove : TokenKeys.DeviceLegendMain);
        }
        if (face.Below is { } below)
        {
            Text(below, 20, x, y + 124 + offset, Anchor.Start, KeyZone.ExtendedShifted, TokenKeys.DeviceLegendBelow);
        }
        if (face.Center is { } center)
        {
            Text(center, 28, x + width / 2, y + (face.Top is null ? 74 : 86) + offset, Anchor.Middle, KeyZone.Key,
                TokenKeys.DeviceLegendMain);
        }
        var shiftColor = face.SymbolColor ? TokenKeys.DeviceLegendSymbol : TokenKeys.DeviceLegendMain;
        if (face.Top is { } top)
        {
            Text(top, 20, x + width / 2, y + 62 + offset, Anchor.Middle, KeyZone.Key, shiftColor);
        }
        if (face.Bottom is { } bottom)
        {
            Text(bottom, 20, x + width / 2, y + 84 + offset, Anchor.Middle, KeyZone.Key, shiftColor);
        }
        if (face.TopNum is { } topNum)
        {
            Text(topNum, 20, x, y + 18, Anchor.Start, KeyZone.Extended, face.Ink ?? TokenKeys.DeviceLegendMain);
        }
        if (face.Glyph != 0)
        {
            _legends.Add(new Legend(index, KeyZone.Graphics, TokenKeys.DeviceLegendMain,
                new Rect(x + 50 - 1.5, y + 62 - 1.5, 27, 27), null));
        }

        void Text(string text, double size, double anchorX, double baseline, Anchor anchor, KeyZone zone, string color)
        {
            var formatted = Format(text, size, Brushes.White);
            var left = anchor switch
            {
                Anchor.End => anchorX - formatted.WidthIncludingTrailingWhitespace,
                Anchor.Middle => anchorX - formatted.WidthIncludingTrailingWhitespace / 2,
                _ => anchorX,
            };
            var bounds = new Rect(left, baseline - formatted.Baseline, formatted.WidthIncludingTrailingWhitespace, formatted.Height);
            _legends.Add(new Legend(index, zone, color, bounds, new LegendText(text, size))
            {
                HoverWithKey = zone == KeyZone.Key,
            });
        }
    }

    /* The keys as Sp48Keyboard.tsx lays them out: four rows, the second and third shifted right */
    private static List<KeyFace> Layout()
    {
        var faces = new List<KeyFace>();
        Row(0, 0,
        [
            Number(N1, "1", "  !  ", "EDIT", "DEF FN", "BLUE", TokenKeys.DeviceInkBlue, 1),
            Number(N2, "2", " @ ", "CAPS LOCK", "FN", "RED", TokenKeys.DeviceInkRed, 2),
            Number(N3, "3", " # ", "TRUE VID", "LINE", "MAGENTA", TokenKeys.DeviceInkMagenta, 3),
            Number(N4, "4", " $ ", "INV.VIDEO", "OPEN", "GREEN", TokenKeys.DeviceInkGreen, 4),
            Number(N5, "5", " % ", "←", "CLOSE", "CYAN", TokenKeys.DeviceInkCyan, 5),
            Number(N6, "6", " & ", "↓", "MOVE", "YELLOW", TokenKeys.DeviceInkYellow, 6),
            Number(N7, "7", "  '  ", "↑", "ERASE", "WHITE", TokenKeys.DeviceInkWhite, 7),
            Number(N8, "8", "  (  ", "→", "POINT", "UNBRIGHT", TokenKeys.DeviceInkGrey, 16),
            Number(N9, "9", "  )  ", "GRAPHICS", "CAT", "BRIGHT", null, 0),
            Number(N0, "0", " _ ", "DELETE", "FORMAT", "BLACK", TokenKeys.DeviceInkGreyDark, 0),
        ]);
        Row(80, NumberRowHeight,
        [
            Letter(Q, "Q", "PLOT", "<=", null, "SIN", "ASN"),
            Letter(W, "W", "DRAW", "<>", null, "COS", "ACS"),
            Letter(E, "E", "REM", ">=", null, "TAN", "ATB"),
            Letter(R, "R", "RUN", " < ", null, "INT", "VERIFY"),
            Letter(T, "T", "RAND", " > ", null, "RND", "MERGE"),
            Letter(Y, "Y", "RETURN", null, "AND", "STR$", "["),
            Letter(U, "U", "IF", null, "OR", "CHR$", "]"),
            Letter(I, "I", "INPUT", null, "AT", "CODE", "IN"),
            Letter(O, "O", "POKE", "  ;  ", null, "PEEK", "OUT"),
            Letter(P, "P", "PRINT", "  \"  ", null, "TAB", "(C)"),
        ]);
        Row(110, NumberRowHeight + RowHeight,
        [
            Letter(A, "A", "NEW", null, "STOP", "READ", "  ~  "),
            Letter(S, "S", "SAVE", null, "NOT", "RESTORE", "  |  "),
            Letter(D, "D", "DIM", null, "STEP", "DATA", "  \\  "),
            Letter(F, "F", "FOR", null, "TO", "SGN", "  {  "),
            Letter(G, "G", "GOTO", null, "THEN", "ABS", "  }  "),
            Letter(H, "H", "GOSUB", " ↑ ", null, "SQR", "CIRCLE"),
            Letter(J, "J", "LOAD", " − ", null, "VAL", "VAL$"),
            Letter(K, "K", "LIST", " + ", null, "LEN", "SCREEN$"),
            Letter(L, "L", "LET", " = ", null, "USR", "ATTR"),
            new KeyFace(Enter) { Center = "ENTER" },
        ]);
        Row(0, NumberRowHeight + 2 * RowHeight,
        [
            new KeyFace(CShift) { Width = 130, Top = "CAPS", Bottom = "SHIFT" },
            Letter(Z, "Z", "COPY", "  :  ", null, "LN", "BEEP"),
            Letter(X, "X", "CLEAR", " £ ", null, "EXP", "INK"),
            Letter(C, "C", "CONT", " ? ", null, "LPRINT", "PAPER"),
            Letter(V, "V", "CLS", " / ", null, "LLIST", "FLASH"),
            Letter(B, "B", "BORDER", " * ", null, "BIN", "BRIGHT"),
            Letter(N, "N", "NEXT", "  ,  ", null, "INKEY$", "OVER"),
            Letter(M, "M", "PAUSE", "  .  ", null, "INVERSE", "PI"),
            new KeyFace(SShift) { Top = "SYMBOL", Bottom = "SHIFT", SymbolColor = true },
            new KeyFace(Space) { Width = 180, Top = "BREAK", Center = "SPACE" },
        ]);
        return faces;

        void Row(double x, double y, KeyFace[] row)
        {
            foreach (var face in row)
            {
                faces.Add(face with { X = x, Y = y });
                x += face.Width + Gap;
            }
        }

        static KeyFace Number(SpectrumKey code, string main, string symbol, string above, string below, string topNum,
            string? ink, int glyph) =>
            new(code) { Main = main, Symbol = symbol, Above = above, Below = below, TopNum = topNum, Ink = ink, Glyph = glyph };

        static KeyFace Letter(SpectrumKey code, string main, string keyword, string? symbol, string? symbolWord,
            string above, string below) =>
            new(code) { Main = main, Keyword = keyword, Symbol = symbol, SymbolWord = symbolWord, Above = above, Below = below };
    }

    private enum Anchor
    {
        Start,
        Middle,
        End,
    }

    /* A key and its legends, as Sp48Key's properties give them; X and Y are its place */
    private sealed record KeyFace(SpectrumKey Code)
    {
        public double X { get; init; }

        public double Y { get; init; }

        public double Width { get; init; } = KeyWidth;

        public string? Main { get; init; }

        public string? Keyword { get; init; }

        public string? Symbol { get; init; }

        public string? SymbolWord { get; init; }

        public string? Above { get; init; }

        public string? Below { get; init; }

        public string? Center { get; init; }

        public string? Top { get; init; }

        public string? Bottom { get; init; }

        public string? TopNum { get; init; }

        public string? Ink { get; init; }

        public int Glyph { get; init; }

        public bool SymbolColor { get; init; }

        public Rect KeyRect => new(X, Y + 30 + (TopNum is null ? 0 : 20), Width, 70);
    }

    private sealed record LegendText(string Text, double Size);

    /* A legend in the keyboard's units, or a place to click with no text of its own (Text null) */
    private sealed record Legend(int Key, KeyZone Zone, string Color, Rect Bounds, LegendText? Text)
    {
        public bool HoverWithKey { get; init; }
    }
}
