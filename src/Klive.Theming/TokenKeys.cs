namespace Klive.Theming;

/// <summary>
/// The resource keys of the tokens. Views use them as <c>{DynamicResource Klive.Surface.Canvas}</c>
/// in AXAML, or through these constants in code. Color tokens are brushes.
/// </summary>
public static class TokenKeys
{
#pragma warning disable CS1591 // Each name says what it is; the groups below are documented.
    // Layer 2: surfaces, text and borders (theme-dependent).
    public const string SurfaceCanvas = "Klive.Surface.Canvas";
    public const string SurfaceChrome = "Klive.Surface.Chrome";
    public const string SurfacePanel = "Klive.Surface.Panel";
    public const string SurfaceRaised = "Klive.Surface.Raised";
    public const string SurfaceOverlay = "Klive.Surface.Overlay";
    public const string SurfaceOverlayHover = "Klive.Surface.OverlayHover";
    public const string SurfaceHover = "Klive.Surface.Hover";
    public const string SurfaceActive = "Klive.Surface.Active";
    public const string SurfaceSelected = "Klive.Surface.Selected";
    public const string TextPrimary = "Klive.Text.Primary";
    public const string TextSecondary = "Klive.Text.Secondary";
    public const string TextTertiary = "Klive.Text.Tertiary";
    public const string TextDisabled = "Klive.Text.Disabled";
    public const string BorderSubtle = "Klive.Border.Subtle";
    public const string BorderDefault = "Klive.Border.Default";
    public const string BorderStrong = "Klive.Border.Strong";
    public const string StatusError = "Klive.Status.Error";
    public const string StatusWarning = "Klive.Status.Warning";
    public const string StatusSuccess = "Klive.Status.Success";
    public const string StatusInfo = "Klive.Status.Info";
    public const string StatusErrorSubtle = "Klive.Status.ErrorSubtle";
    public const string StatusWarningSubtle = "Klive.Status.WarningSubtle";
    public const string StatusSuccessSubtle = "Klive.Status.SuccessSubtle";

    // Layer 2: the toolbar's icon colours, as in the current Klive IDE: what a button does to the
    // machine. Run starts or goes on (Run, Continue, Restart), Stop ends it, View opens a view of it
    // (memory, disassembly); Debug (Debug, Pause, the steps) is in the accent group below.
    public const string ToolbarIconRun = "Klive.ToolbarIcon.Run";
    public const string ToolbarIconStop = "Klive.ToolbarIcon.Stop";
    public const string ToolbarIconView = "Klive.ToolbarIcon.View";

    // Layer 2: the accent (theme- and accent-dependent).
    public const string AccentSolid = "Klive.Accent.Solid";
    public const string AccentSolidHover = "Klive.Accent.SolidHover";
    public const string AccentSubtle = "Klive.Accent.Subtle";
    public const string AccentBorder = "Klive.Accent.Border";
    public const string AccentText = "Klive.Accent.Text";
    public const string AccentTextSubtle = "Klive.Accent.TextSubtle";
    public const string AccentSecondarySolid = "Klive.Accent.Secondary.Solid";
    public const string AccentSecondarySolidHover = "Klive.Accent.Secondary.SolidHover";
    public const string AccentSecondarySubtle = "Klive.Accent.Secondary.Subtle";
    public const string AccentSecondaryBorder = "Klive.Accent.Secondary.Border";
    public const string AccentSecondaryText = "Klive.Accent.Secondary.Text";
    public const string AccentSecondaryTextSubtle = "Klive.Accent.Secondary.TextSubtle";
    public const string TextOnAccent = "Klive.Text.OnAccent";
    public const string TextOnAccentSecondary = "Klive.Text.OnAccentSecondary";
    public const string FocusRing = "Klive.FocusRing";
    public const string ToolbarIconDebug = "Klive.ToolbarIcon.Debug";

    // Device surfaces (the same in both themes, rule V5).
    public const string DeviceScreen = "Klive.Device.Screen";
    public const string DeviceBody = "Klive.Device.Body";
    public const string DeviceText = "Klive.Device.Text";
    public const string DeviceKey = "Klive.Device.Key";
    public const string DeviceKey128 = "Klive.Device.Key128";
    public const string DeviceKeyRaise = "Klive.Device.KeyRaise";
    public const string DeviceBodyZx81 = "Klive.Device.BodyZx81";
    public const string DeviceKeyZx81 = "Klive.Device.KeyZx81";
    public const string DeviceKeyZx80 = "Klive.Device.KeyZx80";
    public const string DeviceLegendZx81 = "Klive.Device.Legend.Zx81";
    public const string DeviceLegendZx81Shift = "Klive.Device.Legend.Zx81Shift";
    public const string DeviceLegendZx81Frame = "Klive.Device.Legend.Zx81Frame";
    public const string DeviceLegendZx80Shift = "Klive.Device.Legend.Zx80Shift";
    public const string DeviceLegendZx80Dim = "Klive.Device.Legend.Zx80Dim";
    public const string DeviceLegendMain = "Klive.Device.Legend.Main";
    public const string DeviceLegendSymbol = "Klive.Device.Legend.Symbol";
    public const string DeviceLegendAbove = "Klive.Device.Legend.Above";
    public const string DeviceLegendBelow = "Klive.Device.Legend.Below";
    public const string DeviceInkBlue = "Klive.Device.Ink.Blue";
    public const string DeviceInkRed = "Klive.Device.Ink.Red";
    public const string DeviceInkMagenta = "Klive.Device.Ink.Magenta";
    public const string DeviceInkGreen = "Klive.Device.Ink.Green";
    public const string DeviceInkCyan = "Klive.Device.Ink.Cyan";
    public const string DeviceInkYellow = "Klive.Device.Ink.Yellow";
    public const string DeviceInkWhite = "Klive.Device.Ink.White";
    public const string DeviceInkGrey = "Klive.Device.Ink.Grey";
    public const string DeviceInkGreyDark = "Klive.Device.Ink.GreyDark";

    // Layer 3: dimensions (the same in both themes). Sizes are doubles, insets Thickness values,
    // radii CornerRadius values, durations TimeSpan values.
    public const string Space1 = "Klive.Space.1";
    public const string Space2 = "Klive.Space.2";
    public const string Space3 = "Klive.Space.3";
    public const string Space4 = "Klive.Space.4";
    public const string Space6 = "Klive.Space.6";
    public const string Space8 = "Klive.Space.8";
    public const string InsetStrip = "Klive.Inset.Strip";
    public const string InsetDialog = "Klive.Inset.Dialog";
    public const string InsetBadge = "Klive.Inset.Badge";
    public const string InsetStage = "Klive.Inset.Stage";
    public const string InsetKeyboard = "Klive.Inset.Keyboard";
    public const string InsetOverlay = "Klive.Inset.Overlay";
    public const string InsetScrollBar = "Klive.Inset.ScrollBar";
    public const string IndicatorLeft = "Klive.Indicator.Left";
    public const string IndicatorRight = "Klive.Indicator.Right";
    public const string IndicatorBottom = "Klive.Indicator.Bottom";
    public const string RadiusXs = "Klive.Radius.Xs";
    public const string RadiusSm = "Klive.Radius.Sm";
    public const string RadiusMd = "Klive.Radius.Md";
    public const string RadiusLg = "Klive.Radius.Lg";
    public const string RadiusFull = "Klive.Radius.Full";
    public const string StripToolbar = "Klive.Strip.Toolbar";
    public const string StripStatusBar = "Klive.Strip.StatusBar";
    public const string StripTabRow = "Klive.Strip.TabRow";
    public const string StripPaneHeader = "Klive.Strip.PaneHeader";
    public const string StripDocumentHeader = "Klive.Strip.DocumentHeader";
    public const string RowHeader = "Klive.Row.Header";
    public const string RowList = "Klive.Row.List";
    public const string SizeControlSm = "Klive.Size.ControlSm";
    public const string SizeControlMd = "Klive.Size.ControlMd";
    public const string SizeActivityBar = "Klive.Size.ActivityBar";
    public const string SizeActivityButton = "Klive.Size.ActivityButton";
    public const string SizeSplitter = "Klive.Size.Splitter";
    public const string SizeKeyboard = "Klive.Size.Keyboard";
    public const string SizeScrollBarThin = "Klive.Size.ScrollBarThin";
    public const string IconXs = "Klive.Icon.Xs";
    public const string IconSm = "Klive.Icon.Sm";
    public const string IconMd = "Klive.Icon.Md";
    public const string IconLg = "Klive.Icon.Lg";
    public const string FontSize50 = "Klive.FontSize.50";
    public const string FontSize100 = "Klive.FontSize.100";
    public const string FontSize200 = "Klive.FontSize.200";
    public const string FontSize300 = "Klive.FontSize.300";
    public const string FontSize400 = "Klive.FontSize.400";
    public const string DurationFast = "Klive.Duration.Fast";
    public const string DurationBase = "Klive.Duration.Base";
#pragma warning restore CS1591
}
