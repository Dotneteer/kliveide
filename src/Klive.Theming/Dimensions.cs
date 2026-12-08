using Avalonia;

namespace Klive.Theming;

/// <summary>
/// Layer 3, the dimensions (rules V3, V7): spacing, radii, the shell's strip and row heights, sizes,
/// icon and font sizes, and durations, in logical pixels. They are the same in both themes. The
/// values are the current Klive IDE's (`dimensions.ts`); the splitter thickness is new.
/// </summary>
public static class Dimensions
{
    /// <summary>The spacing unit: every space is a multiple of it.</summary>
    public const double SpaceUnit = 4;

    /// <summary>Every dimension token with its value: a double, a Thickness, a CornerRadius or a
    /// TimeSpan.</summary>
    public static IReadOnlyDictionary<string, object> All { get; } = new Dictionary<string, object>
    {
        [TokenKeys.Space1] = SpaceUnit,
        [TokenKeys.Space2] = 2 * SpaceUnit,
        [TokenKeys.Space3] = 3 * SpaceUnit,
        [TokenKeys.Space4] = 4 * SpaceUnit,
        [TokenKeys.Space6] = 6 * SpaceUnit,
        [TokenKeys.Space8] = 8 * SpaceUnit,
        // Padding takes a Thickness: a double resource does not convert to one.
        [TokenKeys.InsetStrip] = new Thickness(2 * SpaceUnit, 0),
        [TokenKeys.InsetDialog] = new Thickness(6 * SpaceUnit),
        [TokenKeys.InsetBadge] = new Thickness(SpaceUnit, 0),
        // The space around the emulator's screen.
        [TokenKeys.InsetStage] = new Thickness(8 * SpaceUnit),
        // The margin around the virtual keyboard's keys, inside its strip.
        [TokenKeys.InsetKeyboard] = new Thickness(2 * SpaceUnit),
        // Inside the machine's state overlay over the emulator's screen: the current Klive IDE's.
        [TokenKeys.InsetOverlay] = new Thickness(3 * SpaceUnit, 2, 3 * SpaceUnit, 4),
        // Around a scroll bar's handle, inside its track.
        [TokenKeys.InsetScrollBar] = new Thickness(2),
        // The selected activity's marker, on the activity bar's outer edge, and the selected tab's,
        // below it.
        [TokenKeys.IndicatorLeft] = new Thickness(2, 0, 0, 0),
        [TokenKeys.IndicatorRight] = new Thickness(0, 0, 2, 0),
        [TokenKeys.IndicatorBottom] = new Thickness(0, 0, 0, 2),
        [TokenKeys.RadiusXs] = new CornerRadius(2),
        [TokenKeys.RadiusSm] = new CornerRadius(4),
        [TokenKeys.RadiusMd] = new CornerRadius(6),
        [TokenKeys.RadiusLg] = new CornerRadius(10),
        [TokenKeys.RadiusFull] = new CornerRadius(999),
        // The toolbar's buttons are Size.ControlMd (30) with Icon.Md (20) icons, a quarter larger
        // than the other strips' (icons plan, I15); 45, a quarter more than the first 36, leaves 7
        // pixels above and below them over the toolbar's 1-pixel bottom border.
        [TokenKeys.StripToolbar] = 45d,
        [TokenKeys.StripStatusBar] = 26d,
        [TokenKeys.StripTabRow] = 36d,
        [TokenKeys.StripPaneHeader] = 34d,
        [TokenKeys.StripDocumentHeader] = 30d,
        [TokenKeys.RowHeader] = 26d,
        [TokenKeys.RowList] = 22d,
        [TokenKeys.SizeControlSm] = 24d,
        [TokenKeys.SizeControlMd] = 30d,
        [TokenKeys.SizeActivityBar] = 48d,
        [TokenKeys.SizeActivityButton] = 44d,
        [TokenKeys.SizeSplitter] = 4d,
        // The virtual keyboard's height: the ZX Spectrum 48K's keys at about half the current
        // Klive IDE's units, so the smallest legends stay readable.
        [TokenKeys.SizeKeyboard] = 260d,
        // The thin scroll bar's track, on tab rows: a 6-pixel handle within its inset (the current
        // Klive IDE's `thinScrollBar`).
        [TokenKeys.SizeScrollBarThin] = 10d,
        [TokenKeys.IconXs] = 12d,
        [TokenKeys.IconSm] = 16d,
        [TokenKeys.IconMd] = 20d,
        [TokenKeys.IconLg] = 24d,
        // Absolute sizes, never relative to a parent's (the current Klive IDE's rule M1).
        [TokenKeys.FontSize50] = 10d,
        [TokenKeys.FontSize100] = 11d,
        [TokenKeys.FontSize200] = 12d,
        [TokenKeys.FontSize300] = 13d,
        [TokenKeys.FontSize400] = 15d,
        [TokenKeys.DurationFast] = TimeSpan.FromMilliseconds(80),
        [TokenKeys.DurationBase] = TimeSpan.FromMilliseconds(140),
    };

    /// <summary>
    /// Every dimension token multiplied by <paramref name="factor"/>, the zoom (rule V13): sizes,
    /// spacing, insets, radii and font sizes. Durations do not change.
    /// </summary>
    public static IReadOnlyDictionary<string, object> Scaled(double factor) =>
        All.ToDictionary(entry => entry.Key, entry => entry.Value switch
        {
            double size => size * factor,
            Thickness inset => new Thickness(
                inset.Left * factor, inset.Top * factor, inset.Right * factor, inset.Bottom * factor),
            CornerRadius radius => new CornerRadius(
                radius.TopLeft * factor, radius.TopRight * factor, radius.BottomRight * factor, radius.BottomLeft * factor),
            var other => other,
        });
}
