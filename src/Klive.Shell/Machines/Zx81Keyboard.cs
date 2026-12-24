using System.Collections.ObjectModel;
using Avalonia;
using Avalonia.Media;
using Klive.Emulation.Spectrum;
using Klive.Theming;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// The ZX81's virtual keyboard (ZX80 and ZX81 plan, K2), drawn as the current Klive IDE's
/// <c>Zx81Keyboard.tsx</c> and <c>Zx81Key.tsx</c> draw it, in the same units, scaled to fit. A ZX80 with the 8K
/// ROM has it too.
/// </summary>
/// <remarks>
/// <para>
/// Each legend is a place to click, as in the current Klive IDE. The key, its letter and the keyword above it
/// press the key (the right button adds SHIFT); the red legend presses it with SHIFT; the function below it types
/// the function mode first; the graphic types the graphics mode around SHIFT and the key.
/// </para>
/// <para>
/// PI is written out, as the IDE's font has no Greek letters, and every legend is bold, as on the Spectrum's
/// keyboards.
/// </para>
/// </remarks>
public sealed class Zx81Keyboard : SpectrumKeyboard
{
    /// <summary>The keyboard's width in its own units: the widest row and the case around it.</summary>
    public const double KeyboardWidth = 1382;

    /// <summary>The keyboard's height in its own units.</summary>
    public const double KeyboardHeight = (2 * Zx8081KeyShapes.Margin) + (3 * RowHeight) + 24 + Zx8081KeyShapes.KeyHeight + 24;

    private const double RowHeight = 124.6;

    /*
     * The ROM ignores a key that comes less than four frames after the last one, its debounce, so the modes'
     * keystrokes take longer than the Spectrum's.
     */
    private const int Hold = 4;
    private const int Delay = 6;

    /* The quarters of the block graphics $01-$0A, top left, top right, bottom left, bottom right: ink, paper, grey */
    private static readonly ReadOnlyCollection<string> _graphics =
        ["pppp", "ippp", "pipp", "iipp", "ppip", "ipip", "piip", "iiip", "gggg", "ppgg", "ggpp"];

    private static readonly List<KeyFace> _faces = Layout();

    /// <summary>Creates the keyboard that presses <paramref name="keys"/>.</summary>
    public Zx81Keyboard(MachineKeys keys)
        : base(keys)
    {
    }

    /// <inheritdoc/>
    public override double LogicalWidth => KeyboardWidth;

    /// <inheritdoc/>
    public override double LogicalHeight => KeyboardHeight;

    private protected override IReadOnlyList<KeyArea> Areas => _faces;

    private protected override void DrawBody(DrawingContext context) =>
        context.DrawRectangle(Brush(TokenKeys.DeviceBodyZx81), null, new Rect(0, 0, KeyboardWidth, KeyboardHeight), 6, 6);

    private protected override void DrawKey(DrawingContext context, KeyArea area, IBrush? pressed) =>
        Zx8081KeyShapes.DrawKey(context, area.Ground, Brush(TokenKeys.DeviceKeyZx81), pressed is null ? null : Brush(TokenKeys.AccentSolid));

    /* The graphics are drawings of their own, with their legends */
    private protected override void DrawGlyph(DrawingContext context, KeyArea area, Rect bounds, IBrush ink, IBrush? pressed)
    {
    }

    private protected override bool PressMode(KeyArea area, KeyZone zone, bool right)
    {
        var code = (int)area.Code;
        switch (zone)
        {
            case KeyZone.Extended:
                // FUNCTION is SHIFT and NEW LINE.
                Keys.Type([new(0, Hold, [(int)Enter, (int)CShift]), new(Delay, Hold, [code])]);
                break;
            case KeyZone.Graphics:
                // GRAPHICS is SHIFT and 9, on and off; a graphic is a shifted key.
                Keys.Type(
                [
                    new(0, Hold, [(int)N9, (int)CShift]),
                    new(Delay, Hold, [code, (int)CShift]),
                    new(Delay, Hold, [(int)N9, (int)CShift]),
                ]);
                break;
        }
        return false;
    }

    /* The current Klive IDE's Zx81Key: each text at its baseline, the face 24 units below the cell's top */
    private protected override void AddLegends(int index, KeyArea area)
    {
        var face = (KeyFace)area;
        var (x, y) = (face.Ground.X, face.Ground.Y);
        if (face.Keyword is { } keyword)
        {
            AddArea(index, KeyZone.Key, new Rect(x, y - 24, 100, 22), TokenKeys.DeviceLegendMain);
            AddText(index, keyword, 17, x + 6, y - 6, TextAnchor.Start, KeyZone.Key, TokenKeys.DeviceLegendMain);
        }
        if (face.Function is { } function)
        {
            AddArea(index, KeyZone.Extended, new Rect(x, face.Ground.Bottom + 2, 100, 22), TokenKeys.DeviceLegendMain);
            AddText(index, function, 17, x + 6, face.Ground.Bottom + 19, TextAnchor.Start, KeyZone.Extended, TokenKeys.DeviceLegendMain);
        }
        AddMainLegend(index, face, x, y);
        if (face.Arrow is { } arrow)
        {
            AddDrawing(index, KeyZone.Shifted, new Rect(x + 48, y + 2, 46, 26), TokenKeys.DeviceLegendZx81Shift,
                (context, bounds, brush) => Zx8081KeyShapes.DrawArrow(context, arrow, bounds.TopLeft + new Point(6, 2), brush));
        }
        else if (face.Shifted is { } shifted)
        {
            var wide = face.Code is Enter or Space;
            AddArea(index, KeyZone.Shifted, new Rect(x + (wide ? 15 : 40), y + 2, wide ? 70 : 57, 26), TokenKeys.DeviceLegendZx81Shift);
            var (size, anchorX, baseline, anchor) = (face.Code, face.IsSymbol, shifted.Length) switch
            {
                (Enter, _, _) => (12.0, 50.0, 19.0, TextAnchor.Middle),
                (Space, _, _) => (24, 50, 30, TextAnchor.Middle),
                (_, true, > 1) => (28, 93, 27, TextAnchor.End),
                (_, true, _) => (31, 88, 33, TextAnchor.End),
                (_, _, <= 4) => (18, 92, 21, TextAnchor.End),
                (_, _, <= 6) => (16, 92, 21, TextAnchor.End),
                _ => (11.5, 92, 21, TextAnchor.End),
            };
            AddText(index, shifted, size, x + anchorX, y + baseline, anchor, KeyZone.Shifted, TokenKeys.DeviceLegendZx81Shift);
        }
        if (face.Glyph != 0)
        {
            AddDrawing(index, KeyZone.Graphics, new Rect(x + 60, y + 32, 29, 29), TokenKeys.DeviceLegendZx81Frame,
                (context, bounds, brush) => Zx8081KeyShapes.DrawGraphic(
                    context, bounds, Quarters(face.Glyph), Brush(TokenKeys.DeviceLegendZx81), new Pen(brush, 1.4)));
        }
    }

    private void AddMainLegend(int index, KeyFace face, double x, double y)
    {
        switch (face.Code)
        {
            case CShift:
                AddText(index, "SHIFT", 23, x + 50, y + 47, TextAnchor.Middle, KeyZone.Key, TokenKeys.DeviceLegendZx81Shift);
                break;
            case Enter:
                AddText(index, "NEW", 15, x + 50, y + 48, TextAnchor.Middle, KeyZone.Key, TokenKeys.DeviceLegendZx81);
                AddText(index, "LINE", 15, x + 50, y + 64, TextAnchor.Middle, KeyZone.Key, TokenKeys.DeviceLegendZx81);
                break;
            case Space:
                AddText(index, "SPACE", 14, x + 50, y + 64, TextAnchor.Middle, KeyZone.Key, TokenKeys.DeviceLegendZx81);
                break;
            default:
                AddText(index, face.Main, 46, x + 10, y + 64, TextAnchor.Start, KeyZone.Key, TokenKeys.DeviceLegendZx81);
                break;
        }
    }

    /* Bit 7 of a graphic's code swaps ink and paper; the grey stays */
    private static string Quarters(int code)
    {
        var quarters = _graphics[code & 0x7f];
        return (code & 0x80) == 0 ? quarters : string.Concat(quarters.Select(q => q switch { 'i' => 'p', 'p' => 'i', _ => q }));
    }

    /* The keys as Zx81Keyboard.tsx lays them out, their legends the ROM's key tables */
    private static List<KeyFace> Layout()
    {
        KeyFace[][] rows =
        [
            [
                Digit(N1, "1", "EDIT", 0x01), Digit(N2, "2", "AND", 0x02), Digit(N3, "3", "THEN", 0x87), Digit(N4, "4", "TO", 0x04),
                Digit(N5, "5", KeyArrow.Left, 0x05), Digit(N6, "6", KeyArrow.Down, 0x83),
                Digit(N7, "7", KeyArrow.Up, 0x03), Digit(N8, "8", KeyArrow.Right, 0x85),
                Digit(N9, "9", "GRAPHICS", 0), Digit(N0, "Ø", "RUBOUT", 0),
            ],
            [
                Symbol(Q, "Q", "\"\"", "PLOT", "SIN", 0x81), Letter(W, "W", "OR", "UNPLOT", "COS", 0x82),
                Letter(E, "E", "STEP", "REM", "TAN", 0x07), Symbol(R, "R", "<=", "RUN", "INT", 0x84),
                Symbol(T, "T", "<>", "RAND", "RND", 0x06), Symbol(Y, "Y", ">=", "RETURN", "STR$", 0x86),
                Symbol(U, "U", "$", "IF", "CHR$"), Symbol(I, "I", "(", "INPUT", "CODE"),
                Symbol(O, "O", ")", "POKE", "PEEK"), Symbol(P, "P", "\"", "PRINT", "TAB"),
            ],
            [
                Letter(A, "A", "STOP", "NEW", "ARCSIN", 0x08), Letter(S, "S", "LPRINT", "SAVE", "ARCCOS", 0x0a),
                Letter(D, "D", "SLOW", "DIM", "ARCTAN", 0x09), Letter(F, "F", "FAST", "FOR", "SGN", 0x8a),
                Letter(G, "G", "LLIST", "GOTO", "ABS", 0x89), Symbol(H, "H", "**", "GOSUB", "SQR", 0x88),
                Symbol(J, "J", "−", "LOAD", "VAL"), Symbol(K, "K", "+", "LIST", "LEN"), Symbol(L, "L", "=", "LET", "USR"),
                new KeyFace(Enter, "") { Shifted = "FUNCTION" },
            ],
            [
                new KeyFace(CShift, ""), Symbol(Z, "Z", ":", "COPY", "LN"), Symbol(X, "X", ";", "CLEAR", "EXP"),
                Symbol(C, "C", "?", "CONT", "AT"), Symbol(V, "V", "/", "CLS", null), Symbol(B, "B", "*", "SCROLL", "INKEY$"),
                Symbol(N, "N", "<", "NEXT", "NOT"), Symbol(M, "M", ">", "PAUSE", "PI"), Symbol(SShift, ".", ",", null, null),
                Symbol(Space, "", "£", "BREAK", null),
            ],
        ];
        return [.. rows.SelectMany((row, r) => row.Select((face, c) =>
        {
            var ground = Zx8081KeyShapes.KeyRect(r, c, RowHeight);
            return face with { Ground = ground, Mark = new Point(ground.X + 50, ground.Bottom - 5) };
        }))];

        static KeyFace Digit(SpectrumKey code, string main, object shifted, int glyph) => new(code, main)
        {
            Shifted = shifted as string,
            Arrow = shifted as KeyArrow?,
            Glyph = glyph,
        };

        static KeyFace Letter(SpectrumKey code, string main, string shifted, string? keyword, string? function, int glyph = 0) =>
            new(code, main) { Shifted = shifted, Keyword = keyword, Function = function, Glyph = glyph };

        static KeyFace Symbol(SpectrumKey code, string main, string shifted, string? keyword, string? function, int glyph = 0) =>
            Letter(code, main, shifted, keyword, function, glyph) with { IsSymbol = true };
    }

    /* A key and its legends, as Zx81Key's definition gives them */
    private sealed record KeyFace(SpectrumKey Code, string Main) : KeyArea(Code, default, default)
    {
        /* The red legend, a word or a symbol, or an arrow in its place */
        public string? Shifted { get; init; }

        public bool IsSymbol { get; init; }

        public KeyArrow? Arrow { get; init; }

        /* Above the key */
        public string? Keyword { get; init; }

        /* Below it */
        public string? Function { get; init; }
    }
}
