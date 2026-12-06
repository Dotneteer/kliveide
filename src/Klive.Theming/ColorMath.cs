using Avalonia.Media;

namespace Klive.Theming;

/// <summary>Color arithmetic for the tokens and for the tests that guard them (rule V6).</summary>
public static class ColorMath
{
    /// <summary><paramref name="color"/> with <paramref name="percent"/> percent opacity.</summary>
    public static Color WithAlpha(Color color, int percent) =>
        Color.FromArgb((byte)Math.Round(percent / 100.0 * 255), color.R, color.G, color.B);

    /// <summary>The WCAG 2 contrast ratio of two opaque colors, from 1 to 21.</summary>
    public static double ContrastRatio(Color a, Color b)
    {
        var la = RelativeLuminance(a);
        var lb = RelativeLuminance(b);
        return (Math.Max(la, lb) + 0.05) / (Math.Min(la, lb) + 0.05);
    }

    /// <summary>The WCAG 2 relative luminance of an opaque color, from 0 to 1.</summary>
    public static double RelativeLuminance(Color c) =>
        0.2126 * Linear(c.R) + 0.7152 * Linear(c.G) + 0.0722 * Linear(c.B);

    /// <summary>
    /// How different two colors look, as CIEDE2000 (ΔE00) in CIELAB under D65: about 2 is barely
    /// visible, 12 is the floor between an accent and a status color, 20 the target.
    /// </summary>
    public static double DeltaE2000(Color a, Color b)
    {
        var (l1, a1, b1) = ToLab(a);
        var (l2, a2, b2) = ToLab(b);
        return DeltaE2000(l1, a1, b1, l2, a2, b2);
    }

    /// <summary>CIEDE2000 of two CIELAB colors; separate so it can be tested on published data.</summary>
    internal static double DeltaE2000(double l1, double a1, double b1, double l2, double a2, double b2)
    {
        var c1 = Math.Sqrt(a1 * a1 + b1 * b1);
        var c2 = Math.Sqrt(a2 * a2 + b2 * b2);
        var cMean = (c1 + c2) / 2;
        var cMean7 = Math.Pow(cMean, 7);
        var g = 0.5 * (1 - Math.Sqrt(cMean7 / (cMean7 + Math.Pow(25, 7))));
        var a1p = (1 + g) * a1;
        var a2p = (1 + g) * a2;
        var c1p = Math.Sqrt(a1p * a1p + b1 * b1);
        var c2p = Math.Sqrt(a2p * a2p + b2 * b2);
        var h1p = Hue(b1, a1p);
        var h2p = Hue(b2, a2p);

        var dLp = l2 - l1;
        var dCp = c2p - c1p;
        var dhp = c1p * c2p == 0 ? 0 : h2p - h1p;
        if (dhp > 180)
        {
            dhp -= 360;
        }
        else if (dhp < -180)
        {
            dhp += 360;
        }

        var dHp = 2 * Math.Sqrt(c1p * c2p) * Math.Sin(Radians(dhp / 2));

        var lpMean = (l1 + l2) / 2;
        var cpMean = (c1p + c2p) / 2;
        double hpMean;
        if (c1p * c2p == 0)
        {
            hpMean = h1p + h2p;
        }
        else if (Math.Abs(h1p - h2p) <= 180)
        {
            hpMean = (h1p + h2p) / 2;
        }
        else
        {
            hpMean = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
        }

        var t = 1 - 0.17 * Math.Cos(Radians(hpMean - 30)) + 0.24 * Math.Cos(Radians(2 * hpMean))
            + 0.32 * Math.Cos(Radians(3 * hpMean + 6)) - 0.20 * Math.Cos(Radians(4 * hpMean - 63));
        var dTheta = 30 * Math.Exp(-Math.Pow((hpMean - 275) / 25, 2));
        var cpMean7 = Math.Pow(cpMean, 7);
        var rc = 2 * Math.Sqrt(cpMean7 / (cpMean7 + Math.Pow(25, 7)));
        var lMinus50 = (lpMean - 50) * (lpMean - 50);
        var sl = 1 + 0.015 * lMinus50 / Math.Sqrt(20 + lMinus50);
        var sc = 1 + 0.045 * cpMean;
        var sh = 1 + 0.015 * cpMean * t;
        var rt = -Math.Sin(Radians(2 * dTheta)) * rc;

        return Math.Sqrt(
            Math.Pow(dLp / sl, 2) + Math.Pow(dCp / sc, 2) + Math.Pow(dHp / sh, 2)
            + rt * (dCp / sc) * (dHp / sh));
    }

    private static double Linear(byte channel)
    {
        var c = channel / 255.0;
        return c <= 0.04045 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
    }

    private static (double L, double A, double B) ToLab(Color c)
    {
        double r = Linear(c.R), g = Linear(c.G), b = Linear(c.B);
        var x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
        var y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b;
        var z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883;
        double F(double v) => v > 216.0 / 24389 ? Math.Cbrt(v) : (24389.0 / 27 * v + 16) / 116;
        return (116 * F(y) - 16, 500 * (F(x) - F(y)), 200 * (F(y) - F(z)));
    }

    private static double Hue(double b, double a)
    {
        if (a == 0 && b == 0)
        {
            return 0;
        }

        var h = Math.Atan2(b, a) * 180 / Math.PI;
        return h < 0 ? h + 360 : h;
    }

    private static double Radians(double degrees) => degrees * Math.PI / 180;
}
