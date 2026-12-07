using System.Globalization;
using System.Xml;
using System.Xml.Linq;
using Avalonia;
using Avalonia.Media;

namespace Klive.Theming.Icons;

/// <summary>An SVG the icon parser does not take (icons plan, I6).</summary>
public sealed class SvgIconException(string message) : Exception(message);

/// <summary>
/// Reads an icon SVG into an <see cref="IconDrawing"/> (icons plan, I6). It takes Lucide's subset:
/// <c>path</c>, <c>circle</c>, <c>ellipse</c>, <c>rect</c>, <c>line</c>, <c>polyline</c>,
/// <c>polygon</c> and <c>g</c>, painted with <c>currentColor</c> or <c>none</c>. Anything else (a
/// mask, a gradient, a style, a transform, a concrete colour) is refused with an
/// <see cref="SvgIconException"/>, so an icon never draws differently from its file without a
/// test noticing. Every shape becomes SVG path data for Avalonia's path parser.
/// </summary>
public static class SvgIconParser
{
    private static readonly HashSet<string> _paintAttributes =
    [
        "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
        "fill-rule", "opacity", "class", "id",
    ];

    private static readonly Dictionary<string, string[]> _shapeAttributes = new(StringComparer.Ordinal)
    {
        ["svg"] = ["xmlns", "width", "height", "viewBox"],
        ["g"] = [],
        ["path"] = ["d"],
        ["circle"] = ["cx", "cy", "r"],
        ["ellipse"] = ["cx", "cy", "rx", "ry"],
        ["rect"] = ["x", "y", "width", "height", "rx", "ry"],
        ["line"] = ["x1", "y1", "x2", "y2"],
        ["polyline"] = ["points"],
        ["polygon"] = ["points"],
    };

    /// <summary>Elements that carry no drawing and are skipped.</summary>
    private static readonly HashSet<string> _ignored = ["title", "desc"];

    /// <summary>Reads the SVG <paramref name="text"/> of the icon <paramref name="name"/>.</summary>
    public static IconDrawing Parse(string name, string text)
    {
        XElement root;
        try
        {
            // XDocument, not XElement: Lucide's files start with a licence comment.
            root = XDocument.Parse(text).Root!;
        }
        catch (XmlException e)
        {
            throw new SvgIconException($"{name}: not well-formed XML ({e.Message}).");
        }

        if (root.Name.LocalName != "svg")
        {
            throw new SvgIconException($"{name}: the root element is <{root.Name.LocalName}>, not <svg>.");
        }

        var viewBox = ViewBox(name, root);
        // SVG's own defaults; Lucide's root sets fill="none" and stroke="currentColor".
        var paint = new Paint(Filled: true, Stroked: false, StrokeWidth: 1, PenLineCap.Flat, PenLineJoin.Miter, [], true, 1);
        var parts = new List<IconPart>();
        Walk(name, root, paint, parts);
        return new IconDrawing(name, viewBox, parts);
    }

    private static void Walk(string name, XElement element, Paint inherited, List<IconPart> parts)
    {
        var tag = element.Name.LocalName;
        if (!_shapeAttributes.TryGetValue(tag, out var own))
        {
            throw new SvgIconException($"{name}: <{tag}> is not supported.");
        }

        foreach (var attribute in element.Attributes())
        {
            if (attribute.IsNamespaceDeclaration)
            {
                continue;
            }

            var attributeName = attribute.Name.LocalName;
            if (!_paintAttributes.Contains(attributeName) && !own.Contains(attributeName))
            {
                throw new SvgIconException($"{name}: <{tag}> has the unsupported attribute {attributeName}.");
            }
        }

        var paint = Apply(name, element, inherited);
        if (tag is "svg" or "g")
        {
            foreach (var child in element.Elements())
            {
                if (!_ignored.Contains(child.Name.LocalName))
                {
                    Walk(name, child, paint, parts);
                }
            }

            return;
        }

        if (element.HasElements)
        {
            throw new SvgIconException($"{name}: <{tag}> has child elements.");
        }

        var data = tag switch
        {
            "path" => Text(name, element, "d"),
            "circle" => Ellipse(Number(name, element, "cx", 0), Number(name, element, "cy", 0),
                Number(name, element, "r"), Number(name, element, "r")),
            "ellipse" => Ellipse(Number(name, element, "cx", 0), Number(name, element, "cy", 0),
                Number(name, element, "rx"), Number(name, element, "ry")),
            "rect" => Rectangle(name, element),
            "line" => Join("M", Number(name, element, "x1", 0), Number(name, element, "y1", 0),
                "L", Number(name, element, "x2", 0), Number(name, element, "y2", 0)),
            _ => Points(name, element, closed: tag == "polygon"),
        };

        // "F1" makes the geometry fill nonzero, as SVG does; Avalonia's default is even-odd.
        // Avalonia's path parser reads SVG's compact forms (".5.5", arc flags written together,
        // implicit repeats) as SVG does; IconTests holds it to that.
        Geometry geometry;
        try
        {
            geometry = StreamGeometry.Parse((paint.NonZero ? "F1 " : "F0 ") + data);
        }
        catch (Exception e) when (e is FormatException or InvalidDataException or ArgumentException)
        {
            throw new SvgIconException($"{name}: <{tag}> has path data Avalonia cannot read ({e.Message}).");
        }
        parts.Add(new IconPart(geometry, paint.Stroked, paint.Filled, paint.StrokeWidth, paint.LineCap,
            paint.LineJoin, paint.Dashes, paint.Opacity));
    }

    private sealed record Paint(
        bool Filled,
        bool Stroked,
        double StrokeWidth,
        PenLineCap LineCap,
        PenLineJoin LineJoin,
        IReadOnlyList<double> Dashes,
        bool NonZero,
        double Opacity);

    private static Paint Apply(string name, XElement element, Paint paint)
    {
        string? Value(string attribute) => element.Attribute(attribute)?.Value.Trim();

        if (Value("fill") is { } fill)
        {
            paint = paint with { Filled = Colour(name, "fill", fill) };
        }

        if (Value("stroke") is { } stroke)
        {
            paint = paint with { Stroked = Colour(name, "stroke", stroke) };
        }

        if (element.Attribute("stroke-width") != null)
        {
            paint = paint with { StrokeWidth = Number(name, element, "stroke-width") };
        }

        if (Value("stroke-linecap") is { } cap)
        {
            paint = paint with
            {
                LineCap = cap switch
                {
                    "round" => PenLineCap.Round,
                    "square" => PenLineCap.Square,
                    "butt" => PenLineCap.Flat,
                    _ => throw new SvgIconException($"{name}: stroke-linecap=\"{cap}\" is not supported."),
                },
            };
        }

        if (Value("stroke-linejoin") is { } join)
        {
            paint = paint with
            {
                LineJoin = join switch
                {
                    "round" => PenLineJoin.Round,
                    "bevel" => PenLineJoin.Bevel,
                    "miter" => PenLineJoin.Miter,
                    _ => throw new SvgIconException($"{name}: stroke-linejoin=\"{join}\" is not supported."),
                },
            };
        }

        if (Value("stroke-dasharray") is { } dashes)
        {
            paint = paint with
            {
                Dashes = dashes == "none" ? [] : [.. NumberList(name, dashes)],
            };
        }

        if (Value("fill-rule") is { } rule)
        {
            paint = paint with
            {
                NonZero = rule switch
                {
                    "nonzero" => true,
                    "evenodd" => false,
                    _ => throw new SvgIconException($"{name}: fill-rule=\"{rule}\" is not supported."),
                },
            };
        }

        if (element.Attribute("opacity") != null)
        {
            paint = paint with { Opacity = paint.Opacity * Math.Clamp(Number(name, element, "opacity"), 0, 1) };
        }

        return paint;
    }

    /// <summary>Whether a fill or stroke paints: only <c>currentColor</c> and <c>none</c> (I12).</summary>
    private static bool Colour(string name, string attribute, string value) => value switch
    {
        "none" => false,
        "currentColor" => true,
        _ => throw new SvgIconException(
            $"{name}: {attribute}=\"{value}\": an icon paints with currentColor or none, not a concrete colour."),
    };

    private static Rect ViewBox(string name, XElement root)
    {
        var text = root.Attribute("viewBox")?.Value
            ?? throw new SvgIconException($"{name}: the <svg> has no viewBox.");
        var values = NumberList(name, text);
        if (values.Count != 4 || values[2] <= 0 || values[3] <= 0)
        {
            throw new SvgIconException($"{name}: viewBox=\"{text}\" is not a box.");
        }

        return new Rect(values[0], values[1], values[2], values[3]);
    }

    private static string Ellipse(double cx, double cy, double rx, double ry) =>
        Join("M", cx - rx, cy, "A", rx, ry, 0, 1, 0, cx + rx, cy, "A", rx, ry, 0, 1, 0, cx - rx, cy, "Z");

    private static string Rectangle(string name, XElement element)
    {
        var x = Number(name, element, "x", 0);
        var y = Number(name, element, "y", 0);
        var width = Number(name, element, "width");
        var height = Number(name, element, "height");
        // SVG: a missing radius takes the other one; both are at most half the side.
        var rxAttribute = element.Attribute("rx");
        var ryAttribute = element.Attribute("ry");
        var rx = rxAttribute != null ? Number(name, element, "rx") : ryAttribute != null ? Number(name, element, "ry") : 0;
        var ry = ryAttribute != null ? Number(name, element, "ry") : rx;
        rx = Math.Min(rx, width / 2);
        ry = Math.Min(ry, height / 2);
        if (rx <= 0 || ry <= 0)
        {
            return Join("M", x, y, "H", x + width, "V", y + height, "H", x, "Z");
        }

        return Join(
            "M", x + rx, y, "H", x + width - rx, "A", rx, ry, 0, 0, 1, x + width, y + ry,
            "V", y + height - ry, "A", rx, ry, 0, 0, 1, x + width - rx, y + height,
            "H", x + rx, "A", rx, ry, 0, 0, 1, x, y + height - ry,
            "V", y + ry, "A", rx, ry, 0, 0, 1, x + rx, y, "Z");
    }

    private static string Points(string name, XElement element, bool closed)
    {
        var values = NumberList(name, Text(name, element, "points"));
        if (values.Count < 4 || values.Count % 2 != 0)
        {
            throw new SvgIconException($"{name}: <{element.Name.LocalName}> needs pairs of points.");
        }

        var parts = new List<object> { "M", values[0], values[1] };
        for (var i = 2; i < values.Count; i += 2)
        {
            parts.AddRange(["L", values[i], values[i + 1]]);
        }

        if (closed)
        {
            parts.Add("Z");
        }

        return Join([.. parts]);
    }

    private static string Text(string name, XElement element, string attribute) =>
        element.Attribute(attribute)?.Value
        ?? throw new SvgIconException($"{name}: <{element.Name.LocalName}> has no {attribute}.");

    private static double Number(string name, XElement element, string attribute, double? fallback = null)
    {
        var text = element.Attribute(attribute)?.Value;
        if (text == null)
        {
            return fallback
                ?? throw new SvgIconException($"{name}: <{element.Name.LocalName}> has no {attribute}.");
        }

        return double.TryParse(text.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
            ? value
            : throw new SvgIconException($"{name}: {attribute}=\"{text}\" is not a number.");
    }

    private static List<double> NumberList(string name, string text)
    {
        var values = new List<double>();
        foreach (var item in text.Split([' ', ',', '\t', '\n', '\r'], StringSplitOptions.RemoveEmptyEntries))
        {
            values.Add(double.TryParse(item, NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
                ? value
                : throw new SvgIconException($"{name}: \"{item}\" is not a number."));
        }

        return values;
    }

    private static string Join(params object[] items) =>
        string.Join(' ', items.Select(item => item is double value
            ? value.ToString("R", CultureInfo.InvariantCulture)
            : Convert.ToString(item, CultureInfo.InvariantCulture)));
}
