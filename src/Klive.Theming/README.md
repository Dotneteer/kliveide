# Klive.Theming

The look of the new Klive IDE as data: the design tokens for colors and dimensions, the fonts,
and the zoom. Views never write a color or a size; they ask for a token. Its tests are in
`tests/Klive.Theming.Tests`.

## The token layers

- **Layer 1, `Palette`:** the only place where a color value is written. The neutral roles
  (canvas, chrome, panel, raised, overlay, hover, borders, text levels), the status colors, the
  device surfaces and the six accents, each with a dark and a light value (`ThemedColor`). The
  values come from the current Klive IDE.
- **Layer 2, `SemanticTokens`:** what a color means: surfaces, text, borders, status, the accent
  and its secondary hue, the focus ring, and the toolbar's icon colours (`Klive.ToolbarIcon.*`).
  Views read only these.
- **Layer 3, `Dimensions`:** spacing, insets, radii, the shell's strip and row heights, control, icon and
  font sizes, durations. They are the same in both themes.

`TokenKeys` names every token. `KliveTheme.Install` puts them into an app's resources: the theme
tokens with a dark and a light variant, which Avalonia's theme variant chooses between, and the
accent in a dictionary of its own that `KliveTheme.SetAccent` swaps. The accent dictionary also
sets Fluent's accent colors (`KliveTheme.FluentAccentKeys`), so Avalonia's Fluent controls follow
the Klive accent. In AXAML a view writes
`{DynamicResource Klive.Surface.Canvas}`; color tokens are brushes.

## The zoom

`KliveTheme.SetZoom` zooms the whole UI: every dimension token becomes its base value times the
factor (`Dimensions.Scaled`): sizes, spacing, insets, radii and font sizes; durations stay. Views
that refer to the tokens follow at once. `KliveTheme.CurrentZoom` reads the factor back.

## The fonts

`KliveFonts` holds the bundled fonts, the TTF files in `Fonts`. `WithKliveFonts()` on the app
builder registers them as the `fonts:Klive` collection and makes Inter the default family.

- **Inter** is the UI font, in Regular, Medium, SemiBold, Bold and Italic. Its digits are tabular
  (all the same width), built into the files.
- **The monospace fonts** are for code and data: Iosevka (the default, 0.5 em), Inconsolata
  (0.5 em), Noto Sans Mono and JetBrains Mono (0.6 em) and Fira Code (0.615 em). Each one's
  `MonospaceFont` record gives its id for settings, its name and its character width.
  `MonospaceOf` falls back to Iosevka for an unknown id.

`build/build-fonts.py` makes the files from the fonts' releases; its header says where each one
comes from. It keeps the Latin characters, punctuation, arrows, box drawing and block elements, and
cuts static instances from the variable fonts, because Avalonia draws a variable font only at its
default instance. Each family's licence (all SIL OFL) is in `Fonts/Licenses`.

## The icons

The icons are [Lucide](https://lucide.dev) icons, vendored in `Icons/Lucide` (icons plan,
`.ai/plans/ICONS_PLAN.md`). `Icons/lucide.txt` pins the `lucide-static` version and its npm
integrity hash and lists the icons Klive uses; `dotnet run build/klive.cs -- icons` downloads that
version, checks the hash and copies the listed icons verbatim, with Lucide's licence (ISC) into
`Icons/Licenses`. To add an icon, add its Lucide name to the manifest and run the command; never
edit `Icons/Lucide` by hand. `IconManifestTests` checks that the folder and the manifest agree.

The SVGs are embedded (`avares://Klive.Theming/Icons/...`). `KliveIcons` finds an icon by id, its
file name, in `Icons/Lucide` and then in a Klive folder beside it, which holds Klive's own icons,
named `klive-<name>` (none yet), reads it on first use and keeps it; an unknown id gives the fallback, `circle-help`, and is logged
once. `SvgIconParser` reads Lucide's subset of SVG: `path`, `circle`, `ellipse`, `rect`, `line`,
`polyline`, `polygon` and `g`, painted with `currentColor` or `none`, with SVG's stroke, dash,
fill-rule and opacity attributes. Anything else (a mask, a gradient, a style, a transform, a
concrete colour) is refused, so an icon file Klive cannot draw as written fails `IconTests` rather
than drawing wrong. Every shape becomes path data for Avalonia's path parser, which reads SVG's
compact forms.

`KliveIcon` is the control: `Icon` is the id, and `Size` the width and height, by default the
`Klive.Icon.Sm` token, which follows the zoom. It paints with the inherited `Foreground`, as text
does, so a style that colours a button's text colours its icon, hover and disabled included. The
view box is scaled to the size and the strokes with it, as Lucide draws them. Klive draws them
lighter than Lucide: `StrokeWidth` (1.5 by default, `KliveIcon.DefaultStrokeWidth`) is how wide
Lucide's 2-unit stroke is drawn, and every stroke of an icon scales by the same ratio, so a line
is 1 px at 16 px and 1.5 px at 24 px. The SVG files keep Lucide's 2; the weight is set only in
`KliveIcon`, so it changes in one place.

What an icon means is not decided here: `IconIds` in `Klive.Shell` maps each meaning (Refresh,
Step Into, a code file) to an id, and code names icons only through it.

### Adding an icon

- **A Lucide icon:** find it on [lucide.dev](https://lucide.dev/icons), add its name to
  `Icons/lucide.txt`, run `dotnet run build/klive.cs -- icons`, and give it a meaning in
  `IconIds`. `IconIdsTests` fails on a vendored icon without a meaning.
- **A Klive icon**, only when Lucide has nothing close: a file `Icons/Klive/klive-<name>.svg`
  (create the folder with the first one), drawn by Lucide's rules: a 24 × 24 view box, stroke 2,
  round caps and joins, `currentColor` (draw it at Lucide's 2; `KliveIcon` lightens it), and only
  the elements `SvgIconParser` takes; no masks,
  so a knock-out is drawn as a gap in the shapes. Write it by hand or start from a Lucide icon,
  and say in a comment at its top what it shows and, if it started from one, which. `IconTests`
  parses it with the rest.
- **Upgrading Lucide:** `dotnet run build/klive.cs -- icons --latest` pins the newest version and
  fetches it; a name Lucide dropped or renamed fails the run, so fix the manifest and `IconIds`.

## Rules

- A view never writes a color value. A new color goes into `Palette`, and its meaning into
  `SemanticTokens`; `TokenTests` fails on a color written in an `.axaml` file under `src/`.
- Both themes define the same tokens, and every accent defines the same tokens in both themes.
- Every accent, in both themes, keeps 4.5:1 for text and 3:1 for indicators, and stays at least
  ΔE00 12 from the error, warning and success colors (`ColorMath`). Change a value only with
  `TokenTests` passing.
- The toolbar's icon colours are the current Klive IDE's: Run (start, continue, restart) is the
  success colour, Stop the error colour, View (memory, disassembly) the warning colour, and Debug
  (debug, pause, the steps) the accent. Each keeps 3:1 on the toolbar and under the pointer, in
  both themes and every accent (`TokenTests`).
- Device surfaces are the same in both themes: emulated hardware has no light mode. Text on them
  (`Klive.Device.Text`) keeps 4.5:1 on the dark screen and a keyboard's ground. The keys, their
  legends and the inks (`Klive.Device.Key`, the 128K's `Klive.Device.Key128` and
  `Klive.Device.KeyRaise`, the ZX81's and the ZX80's `Klive.Device.*Zx81*` and `Klive.Device.*Zx80*`,
  `Klive.Device.Legend.*`, `Klive.Device.Ink.*`) are the current Klive
  IDE's colours, printed as on the machine, so they have no contrast rule.
- Every font file has its licence in `Fonts/Licenses`, and no font is loaded from the system.
- Every icon is a vector icon: a Lucide icon under its Lucide name, or a Klive icon drawn by
  Lucide's rules. No bitmap images.
- An icon is drawn only through `KliveIcon`, and its colour comes from `Foreground`: no icon
  file or view writes a colour.
- A face that Avalonia simulates (a smeared bold, a slanted italic) is a missing file: `FontTests`
  checks that every face loads as itself.
