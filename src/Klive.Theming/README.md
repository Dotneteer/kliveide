# Klive.Theming

The look of the new Klive IDE as data: the design tokens for colors and dimensions, and later the
fonts and the zoom. Views never write a color or a size; they ask for a token. Its tests are in
`tests/Klive.Theming.Tests`.

## The token layers

- **Layer 1, `Palette`:** the only place where a color value is written. The neutral roles
  (canvas, chrome, panel, raised, overlay, hover, borders, text levels), the status colors, the
  device surfaces and the six accents, each with a dark and a light value (`ThemedColor`). The
  values come from the current Klive IDE.
- **Layer 2, `SemanticTokens`:** what a color means: surfaces, text, borders, status, the accent
  and its secondary hue, the focus ring. Views read only these.
- **Layer 3, `Dimensions`:** spacing, radii, the shell's strip and row heights, control, icon and
  font sizes, durations. They are the same in both themes.

`TokenKeys` names every token. `KliveTheme.Install` puts them into an app's resources: the theme
tokens with a dark and a light variant, which Avalonia's theme variant chooses between, and the
accent in a dictionary of its own that `KliveTheme.SetAccent` swaps. In AXAML a view writes
`{DynamicResource Klive.Surface.Canvas}`; color tokens are brushes.

## Rules

- A view never writes a color value. A new color goes into `Palette`, and its meaning into
  `SemanticTokens`; `TokenTests` fails on a color written in an `.axaml` file under `src/`.
- Both themes define the same tokens, and every accent defines the same tokens in both themes.
- Every accent, in both themes, keeps 4.5:1 for text and 3:1 for indicators, and stays at least
  ΔE00 12 from the error, warning and success colors (`ColorMath`). Change a value only with
  `TokenTests` passing.
- Device surfaces are the same in both themes: emulated hardware has no light mode.
