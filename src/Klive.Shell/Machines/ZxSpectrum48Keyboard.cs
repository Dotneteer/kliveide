using Avalonia;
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
/// Each legend is a place to click, as in the current Klive IDE (<see cref="SpectrumKeyboard"/>).
/// The key, its letter and keyword press the key (the right button adds Caps Shift); the red
/// Symbol Shift legend presses the key with Symbol Shift; the white legend above a number key
/// presses it with Caps Shift; the green legend above a key and the red one below it type the
/// extended mode first; a graphics block types the graphics mode around the key (the right button
/// adds Caps Shift), unless the machine is in the graphics mode already.
/// </para>
/// <para>
/// Two legends differ from the current Klive IDE's, whose characters the IDE's font does not have:
/// the arrows on 5-8 and the underscore on 0.
/// </para>
/// </remarks>
public sealed class ZxSpectrum48Keyboard : SpectrumKeyboard
{
    /// <summary>The keyboard's width in its own units: the widest row.</summary>
    public const double KeyboardWidth = 1150;

    /// <summary>The keyboard's height in its own units: the number row and three others.</summary>
    public const double KeyboardHeight = NumberRowHeight + 3 * RowHeight;

    private const double KeyWidth = 100;
    private const double Gap = 4;
    private const double RowHeight = 128;
    private const double NumberRowHeight = 148;

    private static readonly List<KeyFace> _faces = Layout();

    /// <summary>Creates the keyboard that presses <paramref name="keys"/>.</summary>
    public ZxSpectrum48Keyboard(MachineKeys keys)
        : base(keys)
    {
    }

    /// <inheritdoc/>
    public override double LogicalWidth => KeyboardWidth;

    /// <inheritdoc/>
    public override double LogicalHeight => KeyboardHeight;

    private protected override IReadOnlyList<KeyArea> Areas => _faces;

    private protected override void DrawKey(DrawingContext context, KeyArea area, IBrush? pressed) =>
        context.DrawRectangle(pressed ?? Brush(TokenKeys.DeviceKey), null, ((KeyFace)area).KeyRect, 8, 8);

    private protected override void DrawGlyph(DrawingContext context, KeyArea area, Rect bounds, IBrush ink, IBrush? pressed)
    {
        var ground = pressed ?? Brush(TokenKeys.DeviceKey);
        var block = bounds.Deflate(1.5);
        context.DrawRectangle(ink, new Pen(ink, 3), block);
        var glyph = area.Glyph;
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

    /* The current Klive IDE's Sp48Key: each text at its baseline, in the SVG's order */
    private protected override void AddLegends(int index, KeyArea area)
    {
        var face = (KeyFace)area;
        var x = face.X;
        var y = face.Y;
        var offset = face.TopNum is null ? 0 : 20;
        var width = face.Width;
        if (face.Main is { } main)
        {
            AddText(index, main, 36, x + 12, y + 70 + offset, TextAnchor.Start, KeyZone.Key, TokenKeys.DeviceLegendMain);
        }
        if (face.Keyword is { } keyword)
        {
            AddText(index, keyword, 22, x + 88, y + 92 + offset, TextAnchor.End, KeyZone.Key, TokenKeys.DeviceLegendMain);
        }
        if (face.SymbolWord is not null)
        {
            // The symbol word's place to click is wider than its text.
            AddArea(index, KeyZone.Symbol, new Rect(x + 44, y + 34 + offset, 54, 40), TokenKeys.DeviceLegendSymbol);
        }
        if (face.Symbol is { } symbol)
        {
            var size = face.TopNum is null ? 28 : 24;
            AddText(index, symbol, size, x + 64, y + (face.TopNum is null ? 64 : 90) + offset, TextAnchor.Middle, KeyZone.Symbol,
                TokenKeys.DeviceLegendSymbol);
        }
        if (face.SymbolWord is { } symbolWord)
        {
            AddText(index, symbolWord, 18, x + 92, y + 58 + offset, TextAnchor.End, KeyZone.Symbol, TokenKeys.DeviceLegendSymbol);
        }
        if (face.Above is { } above)
        {
            // Above a number key, the white legend is the key with Caps Shift (EDIT, CAPS LOCK...).
            AddText(index, above, 20, x, y + 20 + offset, TextAnchor.Start,
                face.TopNum is null ? KeyZone.Extended : KeyZone.Shifted,
                face.TopNum is null ? TokenKeys.DeviceLegendAbove : TokenKeys.DeviceLegendMain);
        }
        if (face.Below is { } below)
        {
            AddText(index, below, 20, x, y + 124 + offset, TextAnchor.Start, KeyZone.ExtendedShifted, TokenKeys.DeviceLegendBelow);
        }
        if (face.Center is { } center)
        {
            AddText(index, center, 28, x + width / 2, y + (face.Top is null ? 74 : 86) + offset, TextAnchor.Middle, KeyZone.Key,
                TokenKeys.DeviceLegendMain);
        }
        var shiftColor = face.SymbolColor ? TokenKeys.DeviceLegendSymbol : TokenKeys.DeviceLegendMain;
        if (face.Top is { } top)
        {
            AddText(index, top, 20, x + width / 2, y + 62 + offset, TextAnchor.Middle, KeyZone.Key, shiftColor);
        }
        if (face.Bottom is { } bottom)
        {
            AddText(index, bottom, 20, x + width / 2, y + 84 + offset, TextAnchor.Middle, KeyZone.Key, shiftColor);
        }
        if (face.TopNum is { } topNum)
        {
            AddText(index, topNum, 20, x, y + 18, TextAnchor.Start, KeyZone.Extended, face.Ink ?? TokenKeys.DeviceLegendMain);
        }
        if (face.Glyph != 0)
        {
            AddArea(index, KeyZone.Graphics, new Rect(x + 50 - 1.5, y + 62 - 1.5, 27, 27), TokenKeys.DeviceLegendMain);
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
                var placed = face with { X = x, Y = y };
                faces.Add(placed with { Ground = placed.KeyRect, Mark = new Point(placed.KeyRect.X + 6, placed.KeyRect.Bottom - 4) });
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

    /* A key and its legends, as Sp48Key's properties give them; X and Y are its place */
    private sealed record KeyFace(SpectrumKey Code) : KeyArea(Code, default, default)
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

        public bool SymbolColor { get; init; }

        public Rect KeyRect => new(X, Y + 30 + (TopNum is null ? 0 : 20), Width, 70);
    }
}
