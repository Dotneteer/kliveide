using Avalonia.Media;
using N = Klive.Theming.Palette.Neutral;
using S = Klive.Theming.Palette.Status;

namespace Klive.Theming;

/// <summary>
/// Layer 2, the semantics (rule V3): what a color means, not what it is. Every value comes from
/// <see cref="Palette"/>; the few hand-tuned ones say why. Views read only these.
/// </summary>
public static class SemanticTokens
{
    /// <summary>The tokens that depend on the theme but not on the accent.</summary>
    public static IReadOnlyDictionary<string, Color> ForTheme(Theme theme) => new Dictionary<string, Color>
    {
        [TokenKeys.SurfaceCanvas] = N.Canvas.In(theme),
        [TokenKeys.SurfaceChrome] = N.Chrome.In(theme),
        [TokenKeys.SurfacePanel] = N.Panel.In(theme),
        [TokenKeys.SurfaceRaised] = N.Raised.In(theme),
        [TokenKeys.SurfaceOverlay] = N.Overlay.In(theme),
        // On dark, the overlay is already lighter than the hover color, so a pointed menu row
        // needs its own step; on light, the hover color works against white.
        [TokenKeys.SurfaceOverlayHover] = theme == Theme.Dark ? Color.Parse("#30353e") : N.Hover.Light,
        [TokenKeys.SurfaceHover] = N.Hover.In(theme),
        [TokenKeys.SurfaceActive] = N.Active.In(theme),
        [TokenKeys.SurfaceSelected] = N.Selected.In(theme),
        [TokenKeys.TextPrimary] = N.Text.In(theme),
        [TokenKeys.TextSecondary] = N.TextSecondary.In(theme),
        [TokenKeys.TextTertiary] = N.TextTertiary.In(theme),
        [TokenKeys.TextDisabled] = N.TextDisabled.In(theme),
        [TokenKeys.BorderSubtle] = N.BorderSubtle.In(theme),
        [TokenKeys.BorderDefault] = N.Border.In(theme),
        [TokenKeys.BorderStrong] = N.BorderStrong.In(theme),
        [TokenKeys.StatusError] = S.Error.In(theme),
        [TokenKeys.StatusWarning] = S.Warning.In(theme),
        [TokenKeys.StatusSuccess] = S.Success.In(theme),
        [TokenKeys.StatusInfo] = S.Info.In(theme),
        [TokenKeys.StatusErrorSubtle] = ColorMath.WithAlpha(S.Error.In(theme), 18),
        [TokenKeys.StatusWarningSubtle] = ColorMath.WithAlpha(S.Warning.In(theme), 18),
        [TokenKeys.StatusSuccessSubtle] = ColorMath.WithAlpha(S.Success.In(theme), 18),
        // The current Klive IDE's toolbar colours: green, red and orange are the status colours.
        [TokenKeys.ToolbarIconRun] = S.Success.In(theme),
        [TokenKeys.ToolbarIconStop] = S.Error.In(theme),
        [TokenKeys.ToolbarIconView] = S.Warning.In(theme),
    };

    /// <summary>The tokens that depend on the theme and the accent.</summary>
    public static IReadOnlyDictionary<string, Color> ForAccent(Theme theme, Accent accent)
    {
        var solid = accent.Solid.In(theme);
        var secondary = accent.Secondary.In(theme);
        return new Dictionary<string, Color>
        {
            [TokenKeys.AccentSolid] = solid,
            [TokenKeys.AccentSolidHover] = ColorMath.WithAlpha(solid, 88),
            [TokenKeys.AccentSubtle] = ColorMath.WithAlpha(solid, 18),
            [TokenKeys.AccentBorder] = ColorMath.WithAlpha(solid, 55),
            [TokenKeys.AccentText] = solid,
            // 85%, not less: over a dark surface a softer alpha reads muddy.
            [TokenKeys.AccentTextSubtle] = ColorMath.WithAlpha(solid, 85),
            [TokenKeys.AccentSecondarySolid] = secondary,
            [TokenKeys.AccentSecondarySolidHover] = ColorMath.WithAlpha(secondary, 88),
            [TokenKeys.AccentSecondarySubtle] = ColorMath.WithAlpha(secondary, 18),
            [TokenKeys.AccentSecondaryBorder] = ColorMath.WithAlpha(secondary, 55),
            [TokenKeys.AccentSecondaryText] = secondary,
            [TokenKeys.AccentSecondaryTextSubtle] = ColorMath.WithAlpha(secondary, 85),
            [TokenKeys.TextOnAccent] = Palette.OnAccent.In(theme),
            [TokenKeys.TextOnAccentSecondary] = Palette.OnAccent.In(theme),
            // One focus treatment for the whole app; nothing invents its own.
            [TokenKeys.FocusRing] = ColorMath.WithAlpha(solid, 70),
            // The current Klive IDE's blue toolbar buttons follow the accent.
            [TokenKeys.ToolbarIconDebug] = solid,
        };
    }

    /// <summary>The device surfaces: the same in both themes (rule V5).</summary>
    public static IReadOnlyDictionary<string, Color> Device { get; } = new Dictionary<string, Color>
    {
        [TokenKeys.DeviceScreen] = Palette.Device.Screen,
        [TokenKeys.DeviceBody] = Palette.Device.Body,
        [TokenKeys.DeviceText] = Palette.Device.Text,
        [TokenKeys.DeviceKey] = Palette.Device.Key,
        [TokenKeys.DeviceKey128] = Palette.Device.Key128,
        [TokenKeys.DeviceKeyRaise] = Palette.Device.KeyRaise,
        [TokenKeys.DeviceBodyZx81] = Palette.Device.BodyZx81,
        [TokenKeys.DeviceKeyZx81] = Palette.Device.KeyZx81,
        [TokenKeys.DeviceKeyZx80] = Palette.Device.KeyZx80,
        [TokenKeys.DeviceLegendZx81] = Palette.Device.LegendZx81,
        [TokenKeys.DeviceLegendZx81Shift] = Palette.Device.LegendZx81Shift,
        [TokenKeys.DeviceLegendZx81Frame] = Palette.Device.LegendZx81Frame,
        [TokenKeys.DeviceLegendZx80Shift] = Palette.Device.LegendZx80Shift,
        [TokenKeys.DeviceLegendZx80Dim] = Palette.Device.LegendZx80Dim,
        [TokenKeys.DeviceLegendMain] = Palette.Device.LegendMain,
        [TokenKeys.DeviceLegendSymbol] = Palette.Device.LegendSymbol,
        [TokenKeys.DeviceLegendAbove] = Palette.Device.LegendAbove,
        [TokenKeys.DeviceLegendBelow] = Palette.Device.LegendBelow,
        [TokenKeys.DeviceInkBlue] = Palette.Device.Ink.Blue,
        [TokenKeys.DeviceInkRed] = Palette.Device.Ink.Red,
        [TokenKeys.DeviceInkMagenta] = Palette.Device.Ink.Magenta,
        [TokenKeys.DeviceInkGreen] = Palette.Device.Ink.Green,
        [TokenKeys.DeviceInkCyan] = Palette.Device.Ink.Cyan,
        [TokenKeys.DeviceInkYellow] = Palette.Device.Ink.Yellow,
        [TokenKeys.DeviceInkWhite] = Palette.Device.Ink.White,
        [TokenKeys.DeviceInkGrey] = Palette.Device.Ink.Grey,
        [TokenKeys.DeviceInkGreyDark] = Palette.Device.Ink.GreyDark,
    };
}
