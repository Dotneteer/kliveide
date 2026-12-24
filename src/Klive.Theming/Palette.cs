using Avalonia.Media;

namespace Klive.Theming;

/// <summary>
/// Layer 1, the primitives (rule V3): the only place where a color value is written. Views never
/// read these; they read the semantic tokens of <see cref="SemanticTokens"/>. The values are the
/// current Klive IDE's (`src/renderer/theming/tokens/palette.ts` on its `master` branch).
/// </summary>
public static class Palette
{
    /// <summary>
    /// The neutral colors, slightly cool so they sit under any accent. Each one is a role (canvas,
    /// panel, border...) that means the same in both themes, though the values run in opposite
    /// directions.
    /// </summary>
    public static class Neutral
    {
        /// <summary>The window's ground.</summary>
        public static readonly ThemedColor Canvas = ThemedColor.Parse("#141517", "#ffffff");

        /// <summary>The toolbar, activity bar and status bar.</summary>
        public static readonly ThemedColor Chrome = ThemedColor.Parse("#1b1d21", "#f1f2f4");

        /// <summary>The side bars and the panel.</summary>
        public static readonly ThemedColor Panel = ThemedColor.Parse("#17191c", "#f7f8f9");

        /// <summary>The active tab, popovers and menus: a surface that reads as lifted.</summary>
        public static readonly ThemedColor Raised = ThemedColor.Parse("#202329", "#ffffff");

        /// <summary>Dialogs and anything above the backdrop.</summary>
        public static readonly ThemedColor Overlay = ThemedColor.Parse("#22262d", "#ffffff");

        /// <summary>A pointed row or button.</summary>
        public static readonly ThemedColor Hover = ThemedColor.Parse("#24272e", "#e8eaee");

        /// <summary>A pressed row or button.</summary>
        public static readonly ThemedColor Active = ThemedColor.Parse("#2a2e36", "#e2e6ec");

        /// <summary>A selected row.</summary>
        public static readonly ThemedColor Selected = ThemedColor.Parse("#2a2e36", "#e2e6ec");

        /// <summary>A barely visible division inside one surface.</summary>
        public static readonly ThemedColor BorderSubtle = ThemedColor.Parse("#24272b", "#e5e7ea");

        /// <summary>The separation between two surfaces.</summary>
        public static readonly ThemedColor Border = ThemedColor.Parse("#2e3238", "#d5d8dd");

        /// <summary>Input outlines and edges next to the focus.</summary>
        public static readonly ThemedColor BorderStrong = ThemedColor.Parse("#3d424a", "#b9bec6");

        /// <summary>Body text at full contrast.</summary>
        public static readonly ThemedColor Text = ThemedColor.Parse("#e4e6ea", "#1b1d21");

        /// <summary>Labels and supporting text.</summary>
        public static readonly ThemedColor TextSecondary = ThemedColor.Parse("#949aa4", "#565c65");

        /// <summary>Annotations; still 4.5:1 against the panel.</summary>
        public static readonly ThemedColor TextTertiary = ThemedColor.Parse("#7f8690", "#6b717a");

        /// <summary>Text that is switched off: below 4.5:1 on purpose, so it reads as unavailable.</summary>
        public static readonly ThemedColor TextDisabled = ThemedColor.Parse("#5a606a", "#9aa0a8");
    }

    /// <summary>
    /// The colors that carry a meaning. They do not follow the accent: an error looks like an error
    /// whichever accent is chosen. The warning is a red-orange, to stay apart from the Ember accent.
    /// </summary>
    public static class Status
    {
        /// <summary>An error.</summary>
        public static readonly ThemedColor Error = ThemedColor.Parse("#f0566b", "#c8253f");

        /// <summary>A warning.</summary>
        public static readonly ThemedColor Warning = ThemedColor.Parse("#E8703A", "#A03F0C");

        /// <summary>A success.</summary>
        public static readonly ThemedColor Success = ThemedColor.Parse("#4ec98a", "#1a8f52");

        /// <summary>Information. It is Sinclair Blue's value: information carries no warning.</summary>
        public static readonly ThemedColor Info = ThemedColor.Parse("#45A5E6", "#0A6FB8");
    }

    /// <summary>
    /// The surfaces of the emulated hardware (rule V5). Hardware has no light mode, so these are the
    /// same in both themes. The keys and their legends are the current Klive IDE's.
    /// </summary>
    public static class Device
    {
        /// <summary>The emulator's screen before the machine's first picture: a set switched off.</summary>
        public static readonly Color Screen = Color.Parse("#0f1012");

        /// <summary>The ground of a keyboard.</summary>
        public static readonly Color Body = Color.Parse("#181818");

        /// <summary>Text on the dark screen or a keyboard's ground.</summary>
        public static readonly Color Text = Color.Parse("#a4aab4");

        /// <summary>A key of a virtual keyboard.</summary>
        public static readonly Color Key = Color.Parse("#707070");

        /// <summary>The ZX Spectrum 128K keyboard's ground around each key.</summary>
        public static readonly Color Key128 = Color.Parse("#1c1c1c");

        /// <summary>The raised face of a ZX Spectrum 128K key.</summary>
        public static readonly Color KeyRaise = Color.Parse("#303030");

        /// <summary>A key's main legend: its letter, its keyword.</summary>
        public static readonly Color LegendMain = Color.Parse("#e0e0e0");

        /// <summary>A key's Symbol Shift legend, red on the ZX Spectrum 48K.</summary>
        public static readonly Color LegendSymbol = Color.Parse("#c00000");

        /// <summary>The extended-mode legend above a key, green on the ZX Spectrum 48K.</summary>
        public static readonly Color LegendAbove = Color.Parse("#00a000");

        /// <summary>The extended-mode legend below a key, red on the ZX Spectrum 48K.</summary>
        public static readonly Color LegendBelow = Color.Parse("#d02000");

        /// <summary>The ground of a ZX81's or a ZX80's keyboard: their black cases.</summary>
        public static readonly Color BodyZx81 = Color.Parse("#0a0a0a");

        /// <summary>A key of the ZX81.</summary>
        public static readonly Color KeyZx81 = Color.Parse("#f4f4f4");

        /// <summary>The main legend of a ZX81 key, on the light key.</summary>
        public static readonly Color LegendZx81 = Color.Parse("#111111");

        /// <summary>The shifted legend of a ZX81 key.</summary>
        public static readonly Color LegendZx81Shift = Color.Parse("#d42020");

        /// <summary>The frame around a ZX81 key's graphic.</summary>
        public static readonly Color LegendZx81Frame = Color.Parse("#555555");

        /// <summary>A key of the ZX80.</summary>
        public static readonly Color KeyZx80 = Color.Parse("#1c45b0");

        /// <summary>The shifted legend of a ZX80 key.</summary>
        public static readonly Color LegendZx80Shift = Color.Parse("#e8a935");

        /// <summary>The ZX80's BREAK, which its case hardly shows.</summary>
        public static readonly Color LegendZx80Dim = Color.Parse("#2b3d78");

        /// <summary>
        /// The ink names printed above the ZX Spectrum's number keys, in their colours: the
        /// machine's own eight, with a grey for UNBRIGHT and a dark grey for BLACK.
        /// </summary>
        public static class Ink
        {
            /// <summary>BLUE.</summary>
            public static readonly Color Blue = Color.Parse("#0030ff");

            /// <summary>RED.</summary>
            public static readonly Color Red = Color.Parse("#ff0000");

            /// <summary>MAGENTA.</summary>
            public static readonly Color Magenta = Color.Parse("#e000e0");

            /// <summary>GREEN.</summary>
            public static readonly Color Green = Color.Parse("#00c000");

            /// <summary>CYAN.</summary>
            public static readonly Color Cyan = Color.Parse("#00c0c0");

            /// <summary>YELLOW.</summary>
            public static readonly Color Yellow = Color.Parse("#fff000");

            /// <summary>WHITE.</summary>
            public static readonly Color White = Color.Parse("#ffffff");

            /// <summary>UNBRIGHT.</summary>
            public static readonly Color Grey = Color.Parse("#a0a0a0");

            /// <summary>BLACK.</summary>
            public static readonly Color GreyDark = Color.Parse("#505050");
        }
    }

    /// <summary>
    /// The six accents (rule V4), Sinclair Blue first: it is the default. Two light secondaries
    /// differ from the current Klive IDE's, which read below 4.5:1 as text: Ember's (#658A00, 4.05:1
    /// on white) and Phosphor Green's (#6D7A16, 4.44:1 on the panel) are darkened, hue kept.
    /// </summary>
    public static IReadOnlyList<Accent> Accents { get; } =
    [
        new(AccentId.SinclairBlue, "Sinclair Blue",
            ThemedColor.Parse("#45A5E6", "#0A6FB8"), ThemedColor.Parse("#939CF0", "#0A18B8")),
        new(AccentId.SpectrumMagenta, "Spectrum Magenta",
            ThemedColor.Parse("#C264D6", "#9B2FB4"), ThemedColor.Parse("#E18EC6", "#8A246A")),
        new(AccentId.Ember, "Ember",
            ThemedColor.Parse("#FFC933", "#8A6A00"), ThemedColor.Parse("#CFFF33", "#5B7C00")),
        new(AccentId.Ultraviolet, "Ultraviolet",
            ThemedColor.Parse("#A78AF5", "#6340C8"), ThemedColor.Parse("#8AABF5", "#406CC8")),
        new(AccentId.DeepTeal, "Deep Teal",
            ThemedColor.Parse("#2FC2BE", "#0A7D78"), ThemedColor.Parse("#90A7E4", "#0A2C7D")),
        new(AccentId.PhosphorGreen, "Phosphor Green",
            ThemedColor.Parse("#76C842", "#3B7A16"), ThemedColor.Parse("#B9C842", "#6B7816")),
    ];

    /// <summary>The accent with <paramref name="id"/>.</summary>
    public static Accent AccentOf(AccentId id) => Accents.Single(a => a.Id == id);

    /// <summary>Text on an accent's solid fill: near-black on dark, white on light, for every accent.</summary>
    public static readonly ThemedColor OnAccent = ThemedColor.Parse("#0e0f11", "#ffffff");
}
