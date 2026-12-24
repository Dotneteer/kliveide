using System.Collections.ObjectModel;
using Avalonia;
using Avalonia.Media;

namespace Klive.Shell.Machines;

/* The cursor arrows of the ZX80's and the ZX81's keys */
internal enum KeyArrow
{
    Left,
    Right,
    Up,
    Down,
}

/*
 * What the ZX81's and the ZX80's virtual keyboards share, as the current Klive IDE's Zx80Key.tsx takes it from
 * Zx81Key.tsx: where the keys are, their outlined arrows and their block graphics.
 */
internal static class Zx8081KeyShapes
{
    public const double KeyWidth = 100;
    public const double KeyHeight = 74.7;

    /* The case around the keys */
    public const double Margin = 15.4;

    /* From key to key, and how far each row is to the right of the first */
    private const double Pitch = 128.1;
    private static readonly ReadOnlyCollection<double> _rowOffsets = [0, 68.1, 98.9, 37.4];

    /* The band above a key, which has its keyword */
    private const double Band = 24;

    private static readonly ReadOnlyCollection<Point[]> _arrows =
    [
        Outline("0,9 11,0 11,5 36,5 36,13 11,13 11,18"),
        Outline("36,9 25,0 25,5 0,5 0,13 25,13 25,18"),
        Outline("18,0 4,12 12,12 12,20 24,20 24,12 32,12"),
        Outline("18,20 4,8 12,8 12,0 24,0 24,8 32,8"),
    ];

    public static Rect KeyRect(int row, int column, double rowHeight) =>
        new(Margin + _rowOffsets[row] + (column * Pitch), Margin + (row * rowHeight) + Band, KeyWidth, KeyHeight);

    /* A pressed key is tinted with the accent, so its legends stay readable on a light key and a dark one */
    public static void DrawKey(DrawingContext context, Rect key, IBrush face, IBrush? tint)
    {
        context.DrawRectangle(face, null, key, 8, 8);
        if (tint is not null)
        {
            using var opacity = context.PushOpacity(0.45);
            context.DrawRectangle(tint, null, key, 8, 8);
        }
    }

    public static void DrawArrow(DrawingContext context, KeyArrow arrow, Point at, IBrush brush)
    {
        var points = _arrows[(int)arrow];
        var outline = new StreamGeometry();
        using (var figure = outline.Open())
        {
            figure.BeginFigure(points[0] + at, isFilled: false);
            foreach (var point in points.Skip(1))
            {
                figure.LineTo(point + at);
            }
            figure.EndFigure(isClosed: true);
        }
        context.DrawGeometry(null, new Pen(brush, 2.2), outline);
    }

    /* Four quarters, in reading order: `i` in ink, `g` chequered, `p` left as the key */
    public static void DrawGraphic(DrawingContext context, Rect bounds, string quarters, IBrush ink, IPen frame)
    {
        var (width, height) = (bounds.Width / 2, bounds.Height / 2);
        for (var i = 0; i < quarters.Length; i++)
        {
            var quarter = new Rect(bounds.X + (i % 2 * width), bounds.Y + (i / 2 * height), width, height);
            if (quarters[i] == 'i')
            {
                context.DrawRectangle(ink, null, quarter);
            }
            else if (quarters[i] == 'g')
            {
                DrawChequer(context, quarter, ink);
            }
        }
        context.DrawRectangle(null, frame, bounds);
    }

    private static void DrawChequer(DrawingContext context, Rect quarter, IBrush ink)
    {
        const int Squares = 8;
        var (width, height) = (quarter.Width / Squares, quarter.Height / Squares);
        for (var y = 0; y < Squares; y++)
        {
            for (var x = y % 2; x < Squares; x += 2)
            {
                context.DrawRectangle(ink, null, new Rect(quarter.X + (x * width), quarter.Y + (y * height), width, height));
            }
        }
    }

    private static Point[] Outline(string points) => [.. points.Split(' ').Select(Point.Parse)];
}
