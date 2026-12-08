using Avalonia;
using Avalonia.Media;
using Klive.Emulation.Spectrum;
using Klive.Theming;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// The ZX Spectrum 128K's virtual keyboard (ZX Spectrum 128K plan, K2), drawn as the current Klive
/// IDE's <c>Sp128Keyboard.tsx</c>, <c>Sp128Key.tsx</c> and its two ENTER halves draw it, in the
/// same units, scaled to fit.
/// </summary>
/// <remarks>
/// <para>
/// The 128K's keyboard has the 48K's 40 keys and 18 more, each of which presses two of the 40:
/// INV VIDEO is Caps Shift and 4, the arrows are Caps Shift and 5-8, the punctuation keys are
/// Symbol Shift and a letter. It has two Caps Shifts and two Symbol Shifts, and ENTER is drawn in
/// two parts, which light up together. Its legends are printed in one colour.
/// </para>
/// <para>
/// The places to click are the 48K's (<see cref="SpectrumKeyboard"/>), with the current Klive
/// IDE's differences: the right button on a legend above a key adds Caps Shift, and the graphics
/// block's closing keystroke comes six frames after the key, not ten. The legend on 0 is an
/// underscore, as the IDE's font has no full-width one.
/// </para>
/// </remarks>
public sealed class ZxSpectrum128Keyboard : SpectrumKeyboard
{
    /// <summary>The keyboard's width in its own units: the widest row.</summary>
    public const double KeyboardWidth = 9 * Advance + 172 + 172;

    /// <summary>The keyboard's height in its own units: five rows, the second as tall as ENTER's top half.</summary>
    public const double KeyboardHeight = 4 * RowHeight + EnterTopHeight + Gap;

    private const double KeyWidth = 75;
    private const double KeyHeight = 73;
    private const double EnterTopHeight = 76;
    private const double EnterBottomWidth = 132;
    private const double Gap = 2;
    private const double Advance = KeyWidth + Gap;
    private const double RowHeight = KeyHeight + Gap;

    /* The raised face is the circle of Sp128Key; the band above it is the key's ground */
    private const double Radius = 32;
    private const double Band = 24;

    private static readonly List<KeyFace> _faces = Layout();

    /// <summary>Creates the keyboard that presses <paramref name="keys"/>.</summary>
    public ZxSpectrum128Keyboard(MachineKeys keys)
        : base(keys)
    {
    }

    /// <inheritdoc/>
    public override double LogicalWidth => KeyboardWidth;

    /// <inheritdoc/>
    public override double LogicalHeight => KeyboardHeight;

    private protected override IReadOnlyList<KeyArea> Areas => _faces;

    private protected override bool ExtendedTakesCapsShift => true;

    private protected override int GraphicsCloseDelay => 6;

    /* The SVG's shapes in its order: the ground, the raised face, and the ground's band over its top */
    private protected override void DrawKey(DrawingContext context, KeyArea area, IBrush? pressed)
    {
        var face = (KeyFace)area;
        var ground = Brush(TokenKeys.DeviceKey128);
        var raise = pressed ?? Brush(TokenKeys.DeviceKeyRaise);
        var (x, y, width) = (face.X, face.Y, face.Width);
        context.DrawRectangle(ground, null, face.Ground);
        var centre = KeyWidth / 2;
        context.DrawEllipse(raise, null, new Point(x + centre, y + centre), Radius, Radius);
        switch (face.Part)
        {
            case Part.EnterTop:
                context.DrawRectangle(raise, null, new Rect(x + 5.5, y + 36, 64, 40));
                context.DrawRectangle(ground, null, new Rect(x, y, width, Band));
                break;
            case Part.EnterBottom:
                context.DrawEllipse(raise, null, new Point(x + centre + width - KeyWidth, y + centre), Radius, Radius);
                context.DrawRectangle(raise, null, new Rect(x + centre, y + 6, width - KeyWidth, 63.5));
                context.DrawRectangle(raise, null, new Rect(x + 62.5, y, 64, 36));
                // The top half comes down into it on the right: the band covers the left only.
                context.DrawRectangle(ground, null, new Rect(x, y, 62.5, Band));
                break;
            default:
                if (width > KeyWidth)
                {
                    context.DrawEllipse(raise, null, new Point(x + centre + width - KeyWidth, y + centre), Radius, Radius);
                    context.DrawRectangle(raise, null, new Rect(x + centre, y + 6, width - KeyWidth, 63.5));
                }
                context.DrawRectangle(ground, null, new Rect(x, y, width, Band));
                break;
        }
    }

    /* An outline with the quarters of the glyph's bits filled, as Sp128Key draws it */
    private protected override void DrawGlyph(DrawingContext context, KeyArea area, Rect bounds, IBrush ink, IBrush? pressed)
    {
        context.DrawRectangle(null, new Pen(ink, 1), bounds);
        var (x, y) = (bounds.X, bounds.Y);
        if ((area.Glyph & 0x01) != 0)
        {
            context.DrawRectangle(ink, null, new Rect(x + 8.5, y + 0.5, 7, 7));
        }
        if ((area.Glyph & 0x02) != 0)
        {
            context.DrawRectangle(ink, null, new Rect(x + 0.5, y + 0.5, 7, 7));
        }
        if ((area.Glyph & 0x04) != 0)
        {
            context.DrawRectangle(ink, null, new Rect(x + 8.5, y + 8.5, 7, 7));
        }
    }

    /* Sp128Key's texts at their baselines, in the SVG's order, all in one colour */
    private protected override void AddLegends(int index, KeyArea area)
    {
        var face = (KeyFace)area;
        var (x, y) = (face.X, face.Y);
        var middle = x + face.Width / 2;
        const string color = TokenKeys.DeviceLegendMain;
        if (face.Main is { } main)
        {
            AddText(index, main, 18, middle, y + (face.CenterMode ? 48 : 64), TextAnchor.Middle, KeyZone.Key, color);
        }
        if (face.Keyword is { } keyword)
        {
            AddText(index, keyword, 10, middle, y + 35, TextAnchor.Middle, KeyZone.Key, color);
        }
        if (face.Symbol is { } symbol)
        {
            AddText(index, symbol, face.NumMode ? 16 : 12, x + 62, y + (face.NumMode ? 42 : 48), TextAnchor.End,
                KeyZone.Symbol, color);
        }
        if (face.SymbolWord is { } symbolWord)
        {
            // On a key with no Symbol Shift meaning (INV VIDEO, CAPS SHIFT), the second word is the key's.
            AddText(index, symbolWord, 10, middle, y + 46, TextAnchor.Middle, face.CleanMode ? KeyZone.Key : KeyZone.Symbol,
                color);
        }
        if (face.Center is { } center)
        {
            AddText(index, center, 10, middle, y + 50, TextAnchor.Middle, KeyZone.Key, color);
        }
        if (face.Above is { } above)
        {
            AddText(index, above, 10, middle, y + 10, TextAnchor.Middle, KeyZone.Extended, color);
        }
        if (face.Below is { } below)
        {
            AddText(index, below, 10, middle, y + 20, TextAnchor.Middle, KeyZone.ExtendedShifted, color);
        }
        if (face.Glyph != 0)
        {
            AddArea(index, KeyZone.Graphics, new Rect(x + 18, y + 30, 16, 16), color);
        }
    }

    /* The keys as Sp128Keyboard.tsx lays them out: five rows, each key 2 units from the next */
    private static List<KeyFace> Layout()
    {
        var faces = new List<KeyFace>();
        Row(0,
        [
            Clean(N4, "INV", "VIDEO") with { With = CShift },
            Clean(N3, "TRUE", "VIDEO") with { With = CShift },
            Number(N1, "1", " ! ", "BLUE", "DEF FN", 1),
            Number(N2, "2", " @ ", "RED", "FN", 2),
            Number(N3, "3", " # ", "MAGENTA", "LINE", 3),
            Number(N4, "4", " $ ", "GREEN", "OPEN #", 4),
            Number(N5, "5", " % ", "CYAN", "CLOSE #", 5),
            Number(N6, "6", " & ", "YELLOW", "MOVE", 6),
            Number(N7, "7", "  '  ", "WHITE", "ERASE", 7),
            Number(N8, "8", "  (  ", null, "POINT", 16),
            Number(N9, "9", "  )  ", null, "CAT", 0),
            Number(N0, "0", "_", "BLACK", "FORMAT", 0),
            new KeyFace(Space) { With = CShift, Width = 110, Center = "BREAK" },
        ]);
        Row(RowHeight,
        [
            new KeyFace(N0) { With = CShift, Width = 110, Center = "DELETE" },
            new KeyFace(N9) { With = CShift, Center = "GRAPH" },
            Letter(Q, "Q", "PLOT", "<=", null, "SIN", "ASN"),
            Letter(W, "W", "DRAW", "<>", null, "COS", "ACS"),
            Letter(E, "E", "REM", ">=", null, "TAN", "ATN"),
            Letter(R, "R", "RUN", " < ", null, "INT", "VERIFY"),
            Letter(T, "T", "RAND", " > ", null, "RND", "MERGE"),
            Letter(Y, "Y", "RETURN", null, "AND", "STR$", "["),
            Letter(U, "U", "IF", null, "OR", "CHR$", "]"),
            Letter(I, "I", "INPUT", null, "AT", "CODE", "IN"),
            Letter(O, "O", "POKE", "  ;  ", null, "PEEK", "OUT"),
            Letter(P, "P", "PRINT", "  \"  ", null, "TAB", "(C)"),
            new KeyFace(Enter) { Part = Part.EnterTop, Joined = true },
        ]);
        Row(RowHeight + EnterTopHeight,
        [
            Clean(SShift, "EXTEND", "MODE") with { With = CShift, Width = 110 },
            new KeyFace(N1) { With = CShift, Width = 95, Center = "EDIT" },
            Letter(A, "A", "NEW", null, "STOP", "READ", "  ~  "),
            Letter(S, "S", "SAVE", null, "NOT", "RESTORE", "  |  "),
            Letter(D, "D", "DIM", null, "STEP", "DATA", "  \\  "),
            Letter(F, "F", "FOR", null, "TO", "SGN", "  {  "),
            Letter(G, "G", "GOTO", null, "THEN", "ABS", "  }  "),
            Letter(H, "H", "GOSUB", " ↑ ", null, "SQR", "CIRCLE"),
            Letter(J, "J", "LOAD", " − ", null, "VAL", "VAL$"),
            Letter(K, "K", "LIST", " + ", null, "LEN", "SCREEN$"),
            Letter(L, "L", "LET", " = ", null, "USR", "ATTR"),
            new KeyFace(Enter) { Part = Part.EnterBottom, Width = EnterBottomWidth, Center = "ENTER", Joined = true },
        ]);
        Row(2 * RowHeight + EnterTopHeight,
        [
            Clean(CShift, "CAPS", "SHIFT") with { Width = 170 },
            Clean(N2, "CAPS", "LOCK") with { With = CShift },
            Letter(Z, "Z", "COPY", "  :  ", null, "LN", "BEEP"),
            Letter(X, "X", "CLEAR", " £ ", null, "EXP", "INK"),
            Letter(C, "C", "CONT", " ? ", null, "LPRINT", "PAPER"),
            Letter(V, "V", "CLS", " / ", null, "LLIST", "FLASH"),
            Letter(B, "B", "BORDER", " * ", null, "BIN", "BRIGHT"),
            Letter(N, "N", "NEXT", "  ,  ", null, "INKEY$", "OVER"),
            Letter(M, "M", "PAUSE", "  .  ", null, "PI", "INVERSE"),
            new KeyFace(M) { With = SShift, Main = "." },
            Clean(CShift, "CAPS", "SHIFT") with { Width = 170 },
        ]);
        Row(3 * RowHeight + EnterTopHeight,
        [
            Clean(SShift, "SYMBOL", "SHIFT"),
            Punctuation(O, ";"),
            Punctuation(P, "\""),
            Punctuation(N5, "◀", CShift),
            Punctuation(N8, "▶", CShift),
            new KeyFace(Space) { Width = 342 },
            Punctuation(N7, "▲", CShift),
            Punctuation(N6, "▼", CShift),
            Punctuation(N, ","),
            Clean(SShift, "SYMBOL", "SHIFT"),
        ]);
        return faces;

        void Row(double y, KeyFace[] row)
        {
            var x = 0.0;
            foreach (var face in row)
            {
                var height = face.Part == Part.EnterTop ? EnterTopHeight : KeyHeight;
                var mark = face.Part == Part.EnterTop ? new Point(x + 37, y + 70) : new Point(x + 20, y + 60);
                faces.Add(face with { X = x, Y = y, Ground = new Rect(x, y, face.Width, height), Mark = mark });
                x += face.Width + Gap;
            }
        }

        static KeyFace Number(SpectrumKey code, string main, string symbol, string? above, string below, int glyph) =>
            new(code) { Main = main, Symbol = symbol, Above = above, Below = below, Glyph = glyph, NumMode = true };

        static KeyFace Letter(SpectrumKey code, string main, string keyword, string? symbol, string? symbolWord,
            string above, string below) =>
            new(code) { Main = main, Keyword = keyword, Symbol = symbol, SymbolWord = symbolWord, Above = above, Below = below };

        static KeyFace Clean(SpectrumKey code, string keyword, string word) =>
            new(code) { Keyword = keyword, SymbolWord = word, CleanMode = true };

        static KeyFace Punctuation(SpectrumKey code, string main, SpectrumKey with = SShift) =>
            new(code) { With = with, Main = main, CenterMode = true };
    }

    /* How a key is drawn: a plain one, or one of ENTER's two parts */
    private enum Part
    {
        Key,
        EnterTop,
        EnterBottom,
    }

    /* A key and its legends, as Sp128Key's properties give them; X and Y are its place */
    private sealed record KeyFace(SpectrumKey Code) : KeyArea(Code, default, default)
    {
        public double X { get; init; }

        public double Y { get; init; }

        public double Width { get; init; } = KeyWidth;

        public Part Part { get; init; }

        public string? Main { get; init; }

        public string? Keyword { get; init; }

        public string? Symbol { get; init; }

        public string? SymbolWord { get; init; }

        public string? Above { get; init; }

        public string? Below { get; init; }

        public string? Center { get; init; }

        public bool NumMode { get; init; }

        public bool CenterMode { get; init; }

        public bool CleanMode { get; init; }
    }
}
