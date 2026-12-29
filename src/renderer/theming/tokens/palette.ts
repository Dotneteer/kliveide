/**
 * L1 — primitives.
 *
 * Raw colour values, and the only place in the app where a literal colour may be written. Nothing
 * outside `tokens/` should import from here: components read the L2 semantic names produced by
 * `semantic.ts`, which is what makes the accent and tone axes swappable.
 *
 * See `dev/ai/ui-design-system.md`, "The token architecture" and "Accents".
 */

import { FRONT_PANEL_COLOURS } from "@common/frontPanel/frontPanelColours";
import { ACCENT_IDS, DEFAULT_ACCENT, isAccentId, type AccentId } from "@common/theming/accents";

export { ACCENT_IDS, DEFAULT_ACCENT, isAccentId };
export type { AccentId };

export type Tone = "dark" | "light";

// ---------------------------------------------------------------------------------------------
// Neutral ramp
// ---------------------------------------------------------------------------------------------

/**
 * The neutral ramp, slightly cool so it sits under any of the accents without turning muddy.
 *
 * Steps are roles, not shades, and they mean the same thing in both tones even though the values
 * run in opposite directions. That is what lets the light tone be derived rather than hand-authored
 * (§8.2): a component asks for `canvas` or `border`, never for "the light grey one".
 */
export type NeutralRamp = {
  /** Window ground — the darkest surface in dark, the lightest in light. */
  canvas: string;
  /** Toolbar, activity bar, status bar. */
  chrome: string;
  /** Sidebar and tool area. */
  panel: string;
  /** Active tab, popovers, menus — a surface that reads as lifted. */
  raised: string;
  /** Modals and anything above the backdrop. */
  overlay: string;
  hover: string;
  active: string;
  selected: string;
  /** Barely-there division inside a single surface. */
  borderSubtle: string;
  /** Real separation between two surfaces. */
  border: string;
  /** Input outlines and focus-adjacent edges. */
  borderStrong: string;
  /** Body text at full contrast. */
  text: string;
  /** Labels and supporting text. */
  textSecondary: string;
  /** Annotations; still AA against `panel`. */
  textTertiary: string;
  /** Text that has been switched off. Deliberately below AA — it must read as unavailable. */
  textDisabled: string;
};

export const NEUTRAL: Record<Tone, NeutralRamp> = {
  dark: {
    canvas: "#141517",
    chrome: "#1b1d21",
    panel: "#17191c",
    raised: "#202329",
    overlay: "#22262d",
    hover: "#24272e",
    active: "#2a2e36",
    selected: "#2a2e36",
    borderSubtle: "#24272b",
    border: "#2e3238",
    borderStrong: "#3d424a",
    text: "#e4e6ea",
    textSecondary: "#949aa4",
    textTertiary: "#7f8690",
    textDisabled: "#5a606a"
  },
  light: {
    canvas: "#ffffff",
    chrome: "#f1f2f4",
    panel: "#f7f8f9",
    raised: "#ffffff",
    overlay: "#ffffff",
    hover: "#e8eaee",
    active: "#e2e6ec",
    selected: "#e2e6ec",
    borderSubtle: "#e5e7ea",
    border: "#d5d8dd",
    borderStrong: "#b9bec6",
    text: "#1b1d21",
    textSecondary: "#565c65",
    textTertiary: "#6b717a",
    textDisabled: "#9aa0a8"
  }
};

// ---------------------------------------------------------------------------------------------
// Accents
// ---------------------------------------------------------------------------------------------

export type AccentDef = {
  id: AccentId;
  /** Shown in the View -> Accent menu. */
  label: string;
  solid: Record<Tone, string>;
  /** Foreground for text placed *on* `solid`. */
  onSolid: Record<Tone, string>;
  /**
   * A second hue for the same accent, for the moments the primary and its shades run out of
   * contrast to spend against each other - two things needing to read as distinct highlights in
   * the same view, e.g. the memory dump's address column (primary) versus its hovered-byte
   * highlight (secondary).
   *
   * Derived from `solid`, not hand-picked: rotate `solid`'s hue by a fixed per-accent offset,
   * keep saturation, and only then adjust lightness where the naive rotation left the secondary
   * sitting at nearly the same luminance as the primary (a hue rotation alone does not move
   * luminance evenly - two colours can be 30° apart and still read as the same brightness). See
   * the "Accent Secondary Palette" artifact this was designed against for the full contrast
   * accounting; sinclairBlue/ember/ultraviolet/phosphorGreen kept the primary's own lightness,
   * spectrumMagenta did not (1.04:1 against its own primary, lightened to 1.44:1).
   */
  secondary: Record<Tone, string>;
  /** Foreground for text placed *on* `secondary`. */
  onSecondary: Record<Tone, string>;
};

/**
 * The six shipped accents (§5.3).
 *
 * Every value clears WCAG AA 4.5:1 against its own canvas, and every one is held clear of the hues
 * Klive's data panels use for meaning. Two of the six were retuned specifically for that: Deep Teal
 * was pulled off the register-value blue, and Phosphor Green off the secondary-label green. Amber
 * was dropped outright — at hue 38 it *was* the register-label colour.
 *
 * Do not add an accent without re-running the checks in `test/theming/token-contract.test.ts`.
 */
export const ACCENTS: Record<AccentId, AccentDef> = {
  sinclairBlue: {
    id: "sinclairBlue",
    label: "Sinclair Blue",
    // Today's #007acc, brightened because the original is 4.05:1 on dark and fails AA.
    solid: { dark: "#45A5E6", light: "#0A6FB8" },
    onSolid: { dark: "#0e0f11", light: "#ffffff" },
    // H+30° toward indigo, same saturation as the primary. The naive same-lightness rotation
    // (#4554E6) was only 3.19:1 against canvas and 2.61:1 against `--surface-hover` - illegible
    // as text - because blue-family hues carry far less of WCAG's relative-luminance weight than
    // green or yellow (0.0722 for blue against 0.7152 for green), so matching the primary's own
    // HSL lightness does not remotely match its actual brightness once the hue shifts further
    // into blue. Lightened 59%→76% to clear AA against both backgrounds; light tone was already
    // fine (11.4:1 against white) since dark text needs the opposite move.
    secondary: { dark: "#939CF0", light: "#0A18B8" },
    onSecondary: { dark: "#0e0f11", light: "#ffffff" }
  },
  spectrumMagenta: {
    id: "spectrumMagenta",
    label: "Spectrum Magenta",
    solid: { dark: "#C264D6", light: "#9B2FB4" },
    onSolid: { dark: "#0e0f11", light: "#ffffff" },
    // H+30° toward rose. The naive same-lightness rotation (#D664B1 / #B42F8B) sat at 1.04:1
    // against its own primary - indistinguishable as a separate colour next to it - so this one
    // also moves lightness: 62%→72% in dark, 44.5%→34% in light, each away from the primary.
    secondary: { dark: "#E18EC6", light: "#8A246A" },
    onSecondary: { dark: "#0e0f11", light: "#ffffff" }
  },
  ember: {
    id: "ember",
    label: "Ember",
    // Gold rather than orange: true orange sits on top of the warning hue whatever we do.
    solid: { dark: "#FFC933", light: "#8A6A00" },
    onSolid: { dark: "#0e0f11", light: "#ffffff" },
    // H+30° toward chartreuse, same S/L - fully saturated like the primary, so it reads as vivid
    // rather than muted next to it.
    secondary: { dark: "#CFFF33", light: "#658A00" },
    onSecondary: { dark: "#0e0f11", light: "#ffffff" }
  },
  ultraviolet: {
    id: "ultraviolet",
    label: "Ultraviolet",
    solid: { dark: "#A78AF5", light: "#6340C8" },
    onSolid: { dark: "#0e0f11", light: "#ffffff" },
    // H-35° toward periwinkle, same S/L as the primary.
    secondary: { dark: "#8AABF5", light: "#406CC8" },
    onSecondary: { dark: "#0e0f11", light: "#ffffff" }
  },
  deepTeal: {
    id: "deepTeal",
    label: "Deep Teal",
    solid: { dark: "#2FC2BE", light: "#0A7D78" },
    onSolid: { dark: "#0e0f11", light: "#ffffff" },
    // H+45°, wider than the usual ±30° - the naive rotation landed within a few degrees of the
    // `info` status blue (and the reverse direction within a few degrees of `success` green), so
    // this needed the larger offset to actually clear either.
    //
    // That rotation also landed in blue, same trap as sinclairBlue: matching the primary's own
    // 47% lightness gave only 2.87:1 against canvas (2.35:1 against `--surface-hover`) once hue
    // moved further into a WCAG-luminance-poor family. Lightened 47%→73%; light tone was already
    // fine (12.6:1 against white).
    secondary: { dark: "#90A7E4", light: "#0A2C7D" },
    onSecondary: { dark: "#0e0f11", light: "#ffffff" }
  },
  phosphorGreen: {
    id: "phosphorGreen",
    label: "Phosphor Green",
    solid: { dark: "#76C842", light: "#3B7A16" },
    onSolid: { dark: "#0e0f11", light: "#ffffff" },
    // H-30° toward olive, same S/L as the primary.
    secondary: { dark: "#B9C842", light: "#6D7A16" },
    onSecondary: { dark: "#0e0f11", light: "#ffffff" }
  }
};

// ---------------------------------------------------------------------------------------------
// Status hues
// ---------------------------------------------------------------------------------------------

/**
 * Colours that carry meaning. These are deliberately *not* part of the accent axis: an error must
 * look like an error whichever accent is selected.
 *
 * `warning` is a red-orange (hue ~20) rather than the amber it used to be, so that it stays
 * distinguishable from the Ember accent and from the register-label colour.
 */
export const STATUS: Record<Tone, Record<"error" | "warning" | "success" | "info", string>> = {
  dark: {
    error: "#f0566b",
    warning: "#E8703A",
    success: "#4ec98a",
    info: "#45A5E6"
  },
  light: {
    error: "#c8253f",
    warning: "#A03F0C",
    success: "#1a8f52",
    info: "#0A6FB8"
  }
};

/**
 * The favourite star (the Select Machine dialog). Gold, fixed across accents: a star is "marked by
 * the user", which no accent means. It is not a status, and it stays clear of `warning` (hue ~20).
 * The light value is the Ember accent's light solid, which clears AA on white.
 */
export const FAVORITE: Record<Tone, string> = {
  dark: "#E8B931",
  light: "#8A6A00"
};

/**
 * The memory heat map's three hues (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D14, T9): executed,
 * read, written. Fixed across accents, like the status hues: a ramp built from the accent would run
 * into the changed-byte mark (the secondary accent) and the selection, which share the same rows.
 * `semantic.ts` derives the five ramp steps from each by mixing it into the panel surface, so both
 * tones are derived and the steps are monotonic in lightness by construction.
 *
 * Kept clear of the status hues (`warning` is hue ~20; execute sits at ~32, between it and the
 * favourite's gold) and of each other: warm, green-teal and violet.
 */
/**
 * The audio mixer's source-group hues: each group of a
 * machine's sound sources (the beeper, each AY chip, the DACs, ...) draws its meters and spectra in
 * one, so nine TurboSound channels read as three families of three. Taken in the group's order, so
 * they are categories, not meanings: fixed across accents, like the heat map's hues, and kept apart
 * from each other in hue (amber, blue, teal, violet, green, pink).
 */
export const AUDIO_GROUP: Record<Tone, readonly string[]> = {
  dark: ["#F2B84B", "#5AA2FF", "#3CC9B4", "#B48CFF", "#7BD36B", "#FF7FB0"],
  light: ["#9A6A00", "#1F63C8", "#007F70", "#6A3FD0", "#2F7D1E", "#C2306E"]
};

export const HEAT: Record<Tone, Record<"exec" | "read" | "write", string>> = {
  dark: {
    exec: "#F0902E",
    read: "#36C2A0",
    write: "#A585F0"
  },
  light: {
    exec: "#C25E00",
    read: "#007F66",
    write: "#6A3FD0"
  }
};

// ---------------------------------------------------------------------------------------------
// Device surfaces
// ---------------------------------------------------------------------------------------------

/**
 * Theme-invariant surfaces (§8.2.1).
 *
 * The emulated machine is hardware, and hardware has no light mode: a dark Spectrum framed by light
 * chrome reads correctly as a device on a desk. These values are identical in both tones, which is
 * also why the keyboard's 18 colours no longer need a light/dark pair each.
 *
 * The ground the device *sits on* is not here — that follows the theme, and lives in `semantic.ts`
 * as `--surface-stage`.
 */
export const DEVICE = {
  /** Frame around the emulator screen. */
  bezel: "#0f1012",
  /** Keyboard panel ground. */
  body: "#181818",
  key: "#707070",
  keyRaise: "#303030",
  key128: "#1c1c1c",
  legendMain: "#e0e0e0",
  legendSymbol: "#c00000",
  legendAbove: "#00a000",
  legendBelow: "#d02000",
  /*
   * The Sinclair ZX81's keyboard: a pure black body and light-grey keys with black legends, red
   * shifted legends and white keyword/function print (`dev/ai/zx8081.md`, "The virtual keyboard", the approved
   * design). A light key face is new among Klive's device
   * keyboards; its highlight comes from the accent's dark end (`--accent-on-device-light`).
   */
  keyZx81: "#f4f4f4",
  legendZx81Ink: "#111111",
  legendZx81Red: "#d42020",
  zx81Body: "#0a0a0a",
  zx81GlyphFrame: "#555555",
  /*
   * The Sinclair ZX80's keyboard: blue keys on the same black case, white main legends and keyword
   * print, amber shifted legends and graphics, and BREAK in a dark blue that barely shows (sampled from
   * a photo of an original machine and lifted for its underexposure; `dev/ai/zx8081.md`,
   * "The virtual keyboard"). The key face is dark, so its highlight is the accent's light end.
   */
  keyZx80: "#1c45b0",
  legendZx80Amber: "#e8a935",
  legendZx80Dim: "#2b3d78",
  /*
   * The HT-1080Z's keyboard: cream keys with near-black legends in a dark charcoal recess, set in an
   * off-white case; PAGE and F1 are small light-grey keys (sampled from a photo of a Series I/II
   * machine, https://frescho.hu/ht-1080z-adatlap/; the approved mockup
   * `dev/plans/ht1080z/ht1080z-keyboard-mockup.html`). The Hungarian hint legends are Klive's, not
   * printed on the machine, in a burnt orange that stays readable on cream.
   */
  keyHt1080z: "#e6dfcb",
  keyHt1080zEdge: "#b9af95",
  legendHt1080zInk: "#1a1712",
  legendHt1080zHint: "#b5481a",
  ht1080zPanel: "#3f4045",
  ht1080zCase: "#e8e2d4",
  keyHt1080zSwitch: "#a9a9ac",
  keyHt1080zSwitchEdge: "#7d7d82",
  /*
   * The Videoton TVC's keyboard: cream keys with dark grey legends, the function keys (INS, ESC,
   * DEL, RETURN, SHIFT, LOCK, CTRL, ALT) dark grey with light legends, in a taupe metallic case;
   * the joystick's knob is black (sampled from a photo of a TVC 64K,
   * https://frescho.hu/wp-content/gallery/tvc-adatlap/IMG_2349.JPG, and lifted for its shading).
   */
  keyTvc: "#ddd6c7",
  keyTvcEdge: "#aaa190",
  keyTvcFn: "#6b6560",
  keyTvcFnEdge: "#4b4642",
  legendTvcInk: "#34312c",
  legendTvcFnInk: "#ece8e1",
  tvcCase: "#8f8581",
  tvcWell: "#3b3633",
  tvcKnob: "#1e1d1d",
  /*
   * The Enterprise 128's keyboard: dark grey character keys, green control keys, blue function keys
   * and a red STOP, all with light legends, in a dark grey case; a light strip above the function
   * keys carries the word processor's labels; the joystick is black (sampled from a photo of an
   * Enterprise 128, https://frescho.hu/wp-content/gallery/enterprise-128/IMG_2033.JPG, taking the
   * shaded middle of each face: the studio light brightens the top of every key).
   */
  keyEp: "#57565d",
  keyEpEdge: "#3a393f",
  keyEpFn: "#4f8f78",
  keyEpFnEdge: "#356352",
  keyEpF: "#5068b8",
  keyEpFEdge: "#384b8c",
  keyEpStop: "#bd4b49",
  keyEpStopEdge: "#8a3332",
  legendEpInk: "#e8e8ec",
  epCase: "#5f5e64",
  epWell: "#2c2c30",
  /*
   * The strip is drawn lighter and its ink near-black, not as sampled (#c4c2c4 on #4b4a50): at the
   * panel's size the photo's grey-on-grey labels could not be read (the project author's review)
   */
  epStrip: "#d6d4d6",
  epStripRule: "#a9a7aa",
  legendEpStripInk: "#1f1f23",
  epKnob: "#1e201f",
  /*
   * The SAM Coupé (sampled from the homecomputermuseum.nl photo, `SamKeyboard.tsx`): beige character,
   * function and cursor keys with narrow darker sides, darker taupe control keys, near-black legends, the
   * dark well the keys sit in and the off-white case, drawn only as a hairline around it
   */
  keySam: "#d3cfc1",
  keySamEdge: "#8f8b7c",
  keySamCtl: "#8e897b",
  keySamCtlEdge: "#5f5b51",
  legendSamInk: "#1d1d1b",
  samCase: "#dcd9cf",
  samWell: "#3b3a36",
  /*
   * The breadbin C64 (sampled from Evan-Amos's photo on Wikimedia Commons, `C64Keyboard.tsx`, D-7.19): dark brown
   * character keys with darker sides and cream legends, light taupe function keys with dark legends, the beige case
   * drawn as a hairline around a dark well
   */
  keyC64: "#4b3b30",
  keyC64Edge: "#2f251e",
  keyC64F: "#b2a693",
  keyC64FEdge: "#8d8170",
  legendC64Ink: "#ece3cf",
  legendC64FInk: "#3a2f27",
  c64Case: "#d9ccae",
  c64Well: "#241d18",
  /*
   * The VIC-20 (sampled from Evan-Amos's photo on Wikimedia Commons, `Vic20Keyboard.tsx`): the same dark brown keys
   * with near-white legends, orange tan function keys with the same legends, an off-white case drawn as a hairline
   */
  keyVic20: "#4d3a2e",
  keyVic20Edge: "#2e1e13",
  keyVic20F: "#c58d57",
  keyVic20FEdge: "#996434",
  legendVic20Ink: "#f3e9de",
  legendVic20FInk: "#fff1dd",
  vic20Case: "#f3eedb",
  vic20Well: "#1f150d",
  /*
   * A disk drive's activity LED on the media strip (the C64's 1541, IDE_INTEGRATION.md step 7k): a lit LED in the
   * drive's own red, an unlit one a dark lens just lighter than the bezel it sits on
   */
  ledOn: "#ff3b30",
  ledOff: "#3a3c40",
  /*
   * Front panels (`dev/ai/front-panel-machines.md`): the Southern Cross's digits, LEDs and keypad. The
   * values live in `@common/frontPanel/frontPanelColours.ts`, because the DOM-free rasterizer that draws
   * screenshots needs them too; this is where the token layers take them in.
   */
  frontPanel: FRONT_PANEL_COLOURS
} as const;

/**
 * The Spectrum's INK legends printed above the number keys.
 *
 * These are the machine's own eight colours plus the two greys used for BRIGHT/FLASH, and they were
 * nine hex literals inline in `Sp48Keyboard.tsx` — the keyboard equivalent of the emulator overlays
 * hardcoding `#303030`. Theme-invariant like every other `--device-*` value (§8.2.1): the legends
 * are printed on the case, and print does not have a light mode.
 */
export const DEVICE_INK = {
  blue: "#0030ff",
  red: "#ff0000",
  magenta: "#e000e0",
  green: "#00c000",
  cyan: "#00c0c0",
  yellow: "#fff000",
  white: "#ffffff",
  grey: "#a0a0a0",
  greyDark: "#505050"
} as const;

// ---------------------------------------------------------------------------------------------
// ANSI console palette
// ---------------------------------------------------------------------------------------------

/**
 * The 16 ANSI colours plus the console default.
 *
 * These are a fixed, externally-defined palette — a program emitting ANSI red expects red — so they
 * are authored per tone rather than derived. `default` is the console's own foreground: it was
 * missing from the light theme entirely until Phase 0.3, which left light-mode console text with no
 * colour at all.
 */
export const ANSI: Record<Tone, Record<string, string>> = {
  dark: {
    black: "#000000", red: "#cd3131", green: "#0DBC79", yellow: "#e5e510",
    blue: "#2472c8", magenta: "#bc3fbc", cyan: "#11a8cd", white: "#e5e5e5",
    "bright-black": "#666666", "bright-red": "#f14c4c", "bright-green": "#23d18b",
    "bright-yellow": "#f5f543", "bright-blue": "#3b8eea", "bright-magenta": "#d670d6",
    "bright-cyan": "#29b8db", "bright-white": "#e5e5e5",
    default: "#e5e5e5", lineNo: "#808080"
  },
  light: {
    black: "#000000", red: "#cd3131", green: "#00BC00", yellow: "#949800",
    blue: "#0451a5", magenta: "#bc05bc", cyan: "#0598bc", white: "#e5e5e5",
    "bright-black": "#666666", "bright-red": "#cd3131", "bright-green": "#14CE14",
    "bright-yellow": "#b5ba00", "bright-blue": "#0451a5", "bright-magenta": "#bc05bc",
    "bright-cyan": "#0598bc", "bright-white": "#a5a5a5",
    default: "#202020", lineNo: "#808080"
  }
};
