using Avalonia;
using Avalonia.Media;

namespace Klive.Theming.Icons;

/// <summary>
/// One shape of an icon (icons plan, I6): its geometry in the icon's view box and how it is
/// painted. Every painted part takes the icon's foreground: there are no concrete colours.
/// </summary>
/// <param name="Geometry">The shape, in view-box units.</param>
/// <param name="Stroked">Whether its outline is drawn.</param>
/// <param name="Filled">Whether its inside is painted.</param>
/// <param name="StrokeWidth">The outline's width, in view-box units (Lucide: 2).</param>
/// <param name="LineCap">The ends of open lines.</param>
/// <param name="LineJoin">The corners.</param>
/// <param name="Dashes">The dash pattern in view-box units, as SVG writes it; none when empty.</param>
/// <param name="Opacity">The part's opacity, 0 to 1.</param>
public sealed record IconPart(
    Geometry Geometry,
    bool Stroked,
    bool Filled,
    double StrokeWidth,
    PenLineCap LineCap,
    PenLineJoin LineJoin,
    IReadOnlyList<double> Dashes,
    double Opacity);

/// <summary>An icon read from an SVG file: its view box and its parts, drawn in order.</summary>
/// <param name="Name">The icon's id: its file name.</param>
/// <param name="ViewBox">The SVG's view box (Lucide: 0 0 24 24).</param>
/// <param name="Parts">The shapes, in document order.</param>
public sealed record IconDrawing(string Name, Rect ViewBox, IReadOnlyList<IconPart> Parts);
