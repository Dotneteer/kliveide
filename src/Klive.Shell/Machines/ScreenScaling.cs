namespace Klive.Shell.Machines;

/// <summary>
/// How the emulator's picture is scaled into its space (View › Emulator Screen), as the current
/// Klive IDE's zoom steps: it fits the space, snapped down to a step. The scale is never under
/// <see cref="ScreenScalingRule.MinScale"/>; a picture that then does not fit is cut at the edges.
/// </summary>
public enum ScreenScaling
{
    /// <summary>The picture fills the space, at any scale. The default.</summary>
    Fit,

    /// <summary>0.5x, 1x, 1.5x, 2x, ...: a machine pixel is whole device pixels on a 2x (HiDPI) display.</summary>
    HalfSteps,

    /// <summary>1x, 2x, 3x, ...: a machine pixel is whole device pixels on any display.</summary>
    WholeSteps,
}

/// <summary>The scale of each <see cref="ScreenScaling"/>.</summary>
public static class ScreenScalingRule
{
    /// <summary>The smallest scale, whatever the space.</summary>
    public const double MinScale = 0.5;

    /// <summary>The menu's name of <paramref name="scaling"/>; the steps' names are the current Klive IDE's.</summary>
    public static string Name(ScreenScaling scaling) => scaling switch
    {
        ScreenScaling.Fit => "Fit to Space",
        ScreenScaling.WholeSteps => "Whole Steps (1x, 2x, 3x)",
        _ => "Half Steps (0.5x, 1x, 1.5x)",
    };

    /// <summary>
    /// The scale of a picture of <paramref name="width"/> × <paramref name="height"/> in a space of
    /// <paramref name="spaceWidth"/> × <paramref name="spaceHeight"/>: the largest that fits,
    /// snapped down to a step, and never under <see cref="MinScale"/>.
    /// </summary>
    public static double Scale(ScreenScaling scaling, double width, double height, double spaceWidth, double spaceHeight)
    {
        if (width <= 0 || height <= 0)
        {
            return MinScale;
        }
        var fit = Math.Min(spaceWidth / width, spaceHeight / height);
        var step = scaling switch
        {
            ScreenScaling.HalfSteps => 0.5,
            ScreenScaling.WholeSteps => 1.0,
            _ => 0.0,
        };
        var snapped = step > 0 ? Math.Floor(fit / step) * step : fit;
        return Math.Max(MinScale, snapped);
    }
}
