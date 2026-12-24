using System.Collections.ObjectModel;
using Avalonia;
using Avalonia.Media;
using Klive.Emulation.Spectrum;
using Klive.Theming;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// The virtual keyboard of the ZX80 with its own ROM (ZX80 and ZX81 plan, K2), drawn as the current Klive IDE's
/// <c>Zx80Keyboard.tsx</c> and <c>Zx80Key.tsx</c> draw it, in the same units, scaled to fit.
/// </summary>
/// <remarks>
/// The ZX80 has no function and no graphics mode: the key and the keyword above it press the key (the right button
/// adds SHIFT), and the amber legends and graphics press it with SHIFT. Every legend is bold, as on the Spectrum's
/// keyboards.
/// </remarks>
public sealed class Zx80Keyboard : SpectrumKeyboard
{
    /// <summary>The keyboard's width in its own units: the widest row and the case around it.</summary>
    public const double KeyboardWidth = 1382;

    /// <summary>The keyboard's height in its own units.</summary>
    public const double KeyboardHeight = (2 * Zx8081KeyShapes.Margin) + (3 * RowHeight) + 24 + Zx8081KeyShapes.KeyHeight;

    private const double RowHeight = 114;

    /* The quarters of the ROM's block graphics $02-$0B, as the ZX81's (Zx81Keyboard) */
    private static readonly ReadOnlyCollection<string> _graphics =
        ["ipip", "ppii", "ippp", "pipp", "ppip", "pppi", "piip", "gggg", "ppgg", "ggpp"];

    private static readonly List<KeyFace> _faces = Layout();

    /// <summary>Creates the keyboard that presses <paramref name="keys"/>.</summary>
    public Zx80Keyboard(MachineKeys keys)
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
        Zx8081KeyShapes.DrawKey(context, area.Ground, Brush(TokenKeys.DeviceKeyZx80), pressed is null ? null : Brush(TokenKeys.AccentSolid));

    /* The graphics are drawings of their own, with their legends */
    private protected override void DrawGlyph(DrawingContext context, KeyArea area, Rect bounds, IBrush ink, IBrush? pressed)
    {
    }

    /* The current Klive IDE's Zx80Key: each text at its baseline, the face 24 units below the cell's top */
    private protected override void AddLegends(int index, KeyArea area)
    {
        var face = (KeyFace)area;
        var (x, y) = (face.Ground.X, face.Ground.Y);
        AddLegendAbove(index, face, x, y);
        AddMainLegend(index, face, x, y);
        if (face.Glyph != 0)
        {
            AddDrawing(index, KeyZone.Shifted, new Rect(x + 62, y + 10, 26, 26), TokenKeys.DeviceLegendZx80Shift,
                (context, bounds, brush) => Zx8081KeyShapes.DrawGraphic(context, bounds, _graphics[face.Glyph - 2], brush, new Pen(brush, 2)));
        }
        else if (face.Shifted is { } shifted)
        {
            var isSpace = face.Code == Space;
            AddArea(index, KeyZone.Shifted, new Rect(x + (isSpace ? 55 : 45), y + 2, isSpace ? 42 : 52, 34), TokenKeys.DeviceLegendZx80Shift);
            var (size, anchorX, baseline, anchor) = (isSpace, shifted) switch
            {
                (true, _) => (22.0, 76.0, 28.0, TextAnchor.Middle),
                (_, "OR") => (17, 88, 28, TextAnchor.End),
                _ => (26, 88, 34, TextAnchor.End),
            };
            AddText(index, shifted, size, x + anchorX, y + baseline, anchor, KeyZone.Shifted, TokenKeys.DeviceLegendZx80Shift);
        }
    }

    /* In the band above the key: an arrow or an amber word, which SHIFT gives, or the keyword */
    private void AddLegendAbove(int index, KeyFace face, double x, double y)
    {
        if (face.Arrow is { } arrow)
        {
            AddDrawing(index, KeyZone.Shifted, new Rect(x + 20, y - 24, 60, 22), TokenKeys.DeviceLegendZx80Shift,
                (context, bounds, brush) => Zx8081KeyShapes.DrawArrow(context, arrow, bounds.TopLeft + new Point(12, 1), brush));
        }
        else if (face.Above is { } above)
        {
            var (zone, color) = (face.IsShifted, face.Code) switch
            {
                (true, _) => (KeyZone.Shifted, TokenKeys.DeviceLegendZx80Shift),
                (_, Space) => (KeyZone.Key, TokenKeys.DeviceLegendZx80Dim),
                _ => (KeyZone.Key, TokenKeys.DeviceLegendMain),
            };
            AddArea(index, zone, new Rect(x, y - 24, 100, 22), color);
            AddText(index, above, 15, x + 50, y - 6, TextAnchor.Middle, zone, color);
        }
    }

    private void AddMainLegend(int index, KeyFace face, double x, double y)
    {
        var (size, anchorX, baseline, anchor) = face.Code switch
        {
            CShift => (17.0, 50.0, 44.0, TextAnchor.Middle),
            Space => (17, 50, 56, TextAnchor.Middle),
            SShift => (30, 28, 54, TextAnchor.Start),
            _ when char.IsDigit(face.Main, 0) => (30, 50, 50, TextAnchor.Middle),
            _ => (30, 15, 60, TextAnchor.Start),
        };
        if (face.Code == Enter)
        {
            AddText(index, "NEW", 16, x + 50, y + 34, TextAnchor.Middle, KeyZone.Key, TokenKeys.DeviceLegendMain);
            AddText(index, "LINE", 16, x + 50, y + 52, TextAnchor.Middle, KeyZone.Key, TokenKeys.DeviceLegendMain);
            return;
        }
        AddText(index, face.Main, size, x + anchorX, y + baseline, anchor, KeyZone.Key,
            face.Code == CShift ? TokenKeys.DeviceLegendZx80Shift : TokenKeys.DeviceLegendMain);
    }

    /* The keys as Zx80Keyboard.tsx lays them out, their legends the ROM's key tables */
    private static List<KeyFace> Layout()
    {
        KeyFace[][] rows =
        [
            [
                Digit(N1, "1", "NOT"), Digit(N2, "2", "AND"), Digit(N3, "3", "THEN"), Digit(N4, "4", "TO"),
                Cursor(N5, "5", KeyArrow.Left), Cursor(N6, "6", KeyArrow.Down), Cursor(N7, "7", KeyArrow.Up), Cursor(N8, "8", KeyArrow.Right),
                Digit(N9, "9", "HOME"), Digit(N0, "0", "RUBOUT"),
            ],
            [
                Graphic(Q, "Q", "NEW", 0x02), Graphic(W, "W", "LOAD", 0x03), Graphic(E, "E", "SAVE", 0x04), Graphic(R, "R", "RUN", 0x05),
                Graphic(T, "T", "CONT", 0x0a), Letter(Y, "Y", "REM", "\""), Letter(U, "U", "IF", "$"), Letter(I, "I", "INPUT", "("),
                Letter(O, "O", "PRINT", ")"), Letter(P, "P", null, "*"),
            ],
            [
                Graphic(A, "A", "LIST", 0x09), Graphic(S, "S", "STOP", 0x08), Graphic(D, "D", "DIM", 0x06), Graphic(F, "F", "FOR", 0x07),
                Graphic(G, "G", "GOTO", 0x0b), Letter(H, "H", "POKE", "**"), Letter(J, "J", "RAND", "−"), Letter(K, "K", "LET", "+"),
                Letter(L, "L", null, "="), Digit(Enter, "NEW LINE", "EDIT"),
            ],
            [
                new KeyFace(CShift, "SHIFT"), Letter(Z, "Z", null, ":"), Letter(X, "X", "CLEAR", ";"), Letter(C, "C", "CLS", "?"),
                Letter(V, "V", "GOSUB", "/"), Letter(B, "B", "RET", "OR"), Letter(N, "N", "NEXT", "<"), Letter(M, "M", null, ">"),
                Letter(SShift, ".", null, ","), Letter(Space, "SPACE", "BREAK", "£"),
            ],
        ];
        return [.. rows.SelectMany((row, r) => row.Select((face, c) =>
        {
            var ground = Zx8081KeyShapes.KeyRect(r, c, RowHeight);
            return face with { Ground = ground, Mark = new Point(ground.X + 50, ground.Bottom - 5) };
        }))];

        static KeyFace Digit(SpectrumKey code, string main, string above) => new(code, main) { Above = above, IsShifted = true };

        static KeyFace Cursor(SpectrumKey code, string main, KeyArrow arrow) => new(code, main) { Arrow = arrow };

        static KeyFace Letter(SpectrumKey code, string main, string? keyword, string shifted) => new(code, main) { Above = keyword, Shifted = shifted };

        static KeyFace Graphic(SpectrumKey code, string main, string keyword, int glyph) => new(code, main) { Above = keyword, Glyph = glyph };
    }

    /* A key and its legends, as Zx80Key's definition gives them */
    private sealed record KeyFace(SpectrumKey Code, string Main) : KeyArea(Code, default, default)
    {
        /* The amber symbol on the key, or OR */
        public string? Shifted { get; init; }

        /* The band above the key: an arrow, or a word, which is amber when SHIFT gives it */
        public KeyArrow? Arrow { get; init; }

        public string? Above { get; init; }

        public bool IsShifted { get; init; }
    }
}
