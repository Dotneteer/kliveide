import { ACCENTS, ANSI, AUDIO_GROUP, DEVICE, FAVORITE, HEAT, NEUTRAL, STATUS, type AccentId, type Tone, DEVICE_INK } from "./palette";

/**
 * The heat ramp's five steps: how much of the hue each mixes into the panel surface. Step 5 stops at
 * 56%, so the row's text (`--text-primary`) keeps at least 3:1 over the hottest byte in both tones
 * (T9, `test/theming/heat-ramp.test.ts`).
 */
export const HEAT_RAMP_PCT = [14, 24, 34, 45, 56] as const;

/**
 * L2 — semantics.
 *
 * The vocabulary components are meant to read: names that say what a colour *means*, not what it
 * looks like. This is the layer that makes tone and accent independent axes — a component asking
 * for `--surface-panel` or `--accent-solid` keeps working when either axis changes.
 *
 * Everything here is derived from L1. No literal colours below this line except the two alpha
 * washes, which have to be composed at use time.
 */

/** Mix two `#rrggbb` colours, `pct` percent of the first: for an opaque tint over a known surface */
function mix(hex: string, other: string, pct: number): string {
  const channel = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  return (
    "#" +
    [0, 1, 2]
      .map((i) => Math.round((channel(hex, i) * pct + channel(other, i) * (100 - pct)) / 100))
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Mix a hex colour with an alpha channel, for washes that must sit over an unknown surface. */
function alpha(hex: string, pct: number): string {
  return `${hex}${Math.round((pct / 100) * 255)
    .toString(16)
    .padStart(2, "0")}`;
}

export function semanticTokens(tone: Tone, accentId: AccentId): Record<string, string> {
  const n = NEUTRAL[tone];
  const s = STATUS[tone];
  const accent = ACCENTS[accentId];
  const solid = accent.solid[tone];
  const secondary = accent.secondary[tone];

  return {
    // --- Surfaces ------------------------------------------------------------------------------
    "--surface-canvas": n.canvas,
    "--surface-chrome": n.chrome,
    "--surface-panel": n.panel,
    "--surface-raised": n.raised,
    "--surface-overlay": n.overlay,
    "--surface-hover": n.hover,
    /**
     * The pointed row inside a portalled menu.
     *
     * `--surface-hover` is tuned to sit on `--surface-panel`, and on that ground it is a proper
     * step: #17191c → #24272e is ΔL* +6.94. But a menu sits on `--surface-overlay`, which in dark
     * is #22262d — already *above* hover. Pointing at a dropdown option therefore moved the row by
     * **ΔL* +0.57**, which is no highlight at all; the Z88 card-type list was the report, the
     * context menu had it too. Light got away with it only because `overlay` is #ffffff there, so
     * the same token happens to land a real −7.35 below it.
     *
     * The dark value is chosen so the step *over overlay* matches the ramp's own panel→hover step
     * (ΔL* +6.99 vs +6.94) — a menu row now highlights as firmly as any other row in the app. It
     * cannot come from the neutral ramp: the next stop up, `active`/`selected` #2a2e36, is only
     * +3.82, a little over half a normal hover. This is the same shape as `--surface-stage` and
     * `--surface-header` above — a relationship the derived ramp cannot express, so it gets its own
     * name rather than a token bent to cover two grounds at once.
     *
     * Light keeps `hover`, which is already correct against white.
     */
    "--surface-overlay-hover": tone === "dark" ? "#30353e" : n.hover,
    "--surface-active": n.active,
    "--surface-selected": n.selected,
    /**
     * The ground the emulated machine sits on.
     *
     * It must stay clearly *lighter* than `--device-bezel`, or the screen disappears into its own
     * surround — which is exactly what happened on the first pass, when both landed near #0f10xx.
     * The original design had the same relationship (a #404040 screen on a #606060 area); this keeps
     * it while dropping the overall brightness.
     *
     * In light it stays recessed relative to `panel`, so a dark device does not sit on a glaring
     * white field (§8.2.1).
     */
    "--surface-stage": tone === "dark" ? "#2a2d32" : "#c8ccd2",

    /**
     * The band behind a collapsible panel header.
     *
     * Two stops, painted as a shallow top-lit gradient: `-lit` is the top edge, `-header` the
     * bottom. A flat fill at this size reads as a *selected row* — the sidebar's list rows are the
     * same height and also highlight on hover — whereas a lit strip reads as chrome. That
     * distinction is the whole point of the band, so it is expressed here rather than left to
     * whichever stylesheet happens to draw it.
     *
     * It cannot reuse `--surface-raised`, which is the obvious candidate: "raised" means *lighter*,
     * and that is only correct in dark. In light, `raised` is pure white — lighter than the panel
     * it would sit on — so the band would read as a hole rather than a ridge. A header band is
     * lighter than its panel in dark and *darker* in light, which is why it needs its own name.
     *
     * In both tones the top stop is the lighter of the pair, so the implied light source is
     * consistent between them.
     */
    "--surface-header": tone === "dark" ? n.raised : n.hover,
    "--surface-header-lit": tone === "dark" ? n.hover : n.chrome,
    "--surface-header-hover": tone === "dark" ? n.hover : n.active,
    "--surface-header-lit-hover": tone === "dark" ? n.active : n.hover,

    // --- Text ----------------------------------------------------------------------------------
    "--text-primary": n.text,
    "--text-secondary": n.textSecondary,
    "--text-tertiary": n.textTertiary,
    "--text-disabled": n.textDisabled,
    "--text-on-accent": accent.onSolid[tone],
    "--text-on-accent-secondary": accent.onSecondary[tone],

    // --- Borders -------------------------------------------------------------------------------
    "--border-subtle": n.borderSubtle,
    "--border-default": n.border,
    "--border-strong": n.borderStrong,

    // --- Accent --------------------------------------------------------------------------------
    "--accent-solid": solid,
    "--accent-solid-hover": alpha(solid, 88),
    /** Wash for selected rows and current-line highlights. */
    "--accent-subtle": alpha(solid, 18),
    "--accent-border": alpha(solid, 55),
    "--accent-text": solid,
    /**
     * A softer accent for text that should read as accent-tinted without competing with
     * `--accent-text` for attention - e.g. the memory dump's character column, sitting beside its
     * accent-solid address column (§ memory dump colour, below `--data-*`).
     *
     * This is alpha over the panel's own (dark) surface, so it is not just "a dimmer accent" - the
     * surface shows through the transparent remainder, and 65% read as too dark/muddy to be legible
     * body text at a normal reading size. 85% keeps it visibly softer than full-strength
     * `--accent-text` while staying close to the accent's own true brightness.
     */
    "--accent-text-subtle": alpha(solid, 85),
    /** One focus treatment for the whole app; nothing should invent its own. */
    "--focus-ring": alpha(solid, 70),

    /*
     * A second hue for the same accent - see `AccentDef.secondary` in palette.ts. Same six-level
     * shape as `--accent-*` above, generated the same way, so a consumer of one already knows the
     * other. For the moments the primary and its shades run out of contrast to spend against each
     * other - e.g. a hovered byte needs to read as distinct from the address column beside it,
     * which already claims the primary.
     */
    "--accent-secondary-solid": secondary,
    "--accent-secondary-solid-hover": alpha(secondary, 88),
    "--accent-secondary-subtle": alpha(secondary, 18),
    "--accent-secondary-border": alpha(secondary, 55),
    "--accent-secondary-text": secondary,
    "--accent-secondary-text-subtle": alpha(secondary, 85),

    // --- Status --------------------------------------------------------------------------------
    // Fixed across accents on purpose: an error must look like an error whichever accent is chosen.
    "--status-error": s.error,
    "--status-warning": s.warning,
    "--status-success": s.success,
    "--status-info": s.info,
    "--status-error-subtle": alpha(s.error, 18),
    "--status-warning-subtle": alpha(s.warning, 18),
    "--status-success-subtle": alpha(s.success, 18),
    /**
     * A tint for a whole editor line with an error or warning on it: faint enough that the code's
     * own colours and the current-line highlight still read through it.
     */
    "--status-error-faint": alpha(s.error, 8),
    "--status-warning-faint": alpha(s.warning, 8),
    /**
     * The hover step for a *filled* status button, derived exactly as `--accent-solid-hover` is.
     *
     * A destructive commit button needs a hover state, and the only alternatives were a colour
     * literal or borrowing `--console-ansi-bright-red` — which is what the old danger button did.
     * The ANSI table is the one part of the palette deliberately kept non-semantic, and it does not
     * move with the tone, so a light-theme danger button drew itself in the dark theme's red.
     */
    "--status-error-hover": alpha(s.error, 88),

    // --- Heat map (the memory view, D14) -------------------------------------------------------
    /*
     * Three fixed hues, five steps each, opaque over the panel so a step means the same on every
     * row (alternate rows tint the panel a little, which a wash would add to). The steps get further
     * from the surface as the count grows: lighter in dark, darker in light.
     */
    ...Object.fromEntries(
      (["exec", "read", "write"] as const).flatMap((kind) =>
        HEAT_RAMP_PCT.map((pct, i) => [`--heat-${kind}-${i + 1}`, mix(HEAT[tone][kind], n.panel, pct)])
      )
    ),

    // --- The audio mixer's source groups (`--audio-group-1` ... `-6`, in the group's order) --------
    ...Object.fromEntries(AUDIO_GROUP[tone].map((hue, i) => [`--audio-group-${i + 1}`, hue])),

    // --- Marks ---------------------------------------------------------------------------------
    /** Something the user starred (favourite machines). Fixed across accents, like the status hues. */
    "--mark-favorite": FAVORITE[tone],

    // --- Data panels ---------------------------------------------------------------------------
    /**
     * A contrast *hierarchy* rather than three competing hues (§5.2).
     *
     * The register panels used to carry an amber label, a blue value and a green secondary label —
     * three saturated colours in the densest part of the UI. That is what made an orange accent
     * impossible and left the old Deep Cyan indistinguishable from the register values.
     *
     * Now the value is the most legible thing in the row, the label recedes, and colour is freed to
     * mean *state*: `--data-changed` marks what moved since the last stop, which is the signal a
     * debugger actually wants and which Klive did not previously express at all.
     */
    "--data-value": n.text,
    "--data-label": n.textSecondary,
    "--data-secondary": n.textTertiary,
    "--data-changed": solid,
    "--data-changed-bg": alpha(solid, 18),

    // --- ANSI console ---------------------------------------------------------------------------
    ...Object.fromEntries(
      Object.entries(ANSI[tone]).map(([k, v]) => [
        k === "default" || k === "lineNo" ? `--console-${k}` : `--console-ansi-${k}`,
        v
      ])
    ),

    // --- Device surfaces (theme-invariant, §8.2.1) ---------------------------------------------
    "--device-bezel": DEVICE.bezel,
    "--device-body": DEVICE.body,
    "--device-key": DEVICE.key,
    "--device-key-raise": DEVICE.keyRaise,
    "--device-key-128": DEVICE.key128,
    "--device-legend-main": DEVICE.legendMain,
    "--device-legend-symbol": DEVICE.legendSymbol,
    "--device-legend-above": DEVICE.legendAbove,
    "--device-legend-below": DEVICE.legendBelow,
    "--device-key-zx81": DEVICE.keyZx81,
    "--device-legend-zx81-ink": DEVICE.legendZx81Ink,
    "--device-legend-zx81-red": DEVICE.legendZx81Red,
    "--device-body-zx81": DEVICE.zx81Body,
    "--device-glyph-frame-zx81": DEVICE.zx81GlyphFrame,
    "--device-key-zx80": DEVICE.keyZx80,
    "--device-legend-zx80-amber": DEVICE.legendZx80Amber,
    "--device-legend-zx80-dim": DEVICE.legendZx80Dim,
    "--device-key-ht1080z": DEVICE.keyHt1080z,
    "--device-key-edge-ht1080z": DEVICE.keyHt1080zEdge,
    "--device-legend-ht1080z-ink": DEVICE.legendHt1080zInk,
    "--device-legend-ht1080z-hint": DEVICE.legendHt1080zHint,
    "--device-panel-ht1080z": DEVICE.ht1080zPanel,
    "--device-body-ht1080z": DEVICE.ht1080zCase,
    "--device-key-switch-ht1080z": DEVICE.keyHt1080zSwitch,
    "--device-key-switch-edge-ht1080z": DEVICE.keyHt1080zSwitchEdge,
    "--device-key-tvc": DEVICE.keyTvc,
    "--device-key-edge-tvc": DEVICE.keyTvcEdge,
    "--device-key-fn-tvc": DEVICE.keyTvcFn,
    "--device-key-fn-edge-tvc": DEVICE.keyTvcFnEdge,
    "--device-legend-tvc-ink": DEVICE.legendTvcInk,
    "--device-legend-tvc-fn-ink": DEVICE.legendTvcFnInk,
    "--device-body-tvc": DEVICE.tvcCase,
    "--device-well-tvc": DEVICE.tvcWell,
    "--device-knob-tvc": DEVICE.tvcKnob,
    "--device-key-ep": DEVICE.keyEp,
    "--device-key-edge-ep": DEVICE.keyEpEdge,
    "--device-key-fn-ep": DEVICE.keyEpFn,
    "--device-key-fn-edge-ep": DEVICE.keyEpFnEdge,
    "--device-key-f-ep": DEVICE.keyEpF,
    "--device-key-f-edge-ep": DEVICE.keyEpFEdge,
    "--device-key-stop-ep": DEVICE.keyEpStop,
    "--device-key-stop-edge-ep": DEVICE.keyEpStopEdge,
    "--device-legend-ep-ink": DEVICE.legendEpInk,
    "--device-body-ep": DEVICE.epCase,
    "--device-well-ep": DEVICE.epWell,
    "--device-strip-ep": DEVICE.epStrip,
    "--device-strip-rule-ep": DEVICE.epStripRule,
    "--device-legend-ep-strip-ink": DEVICE.legendEpStripInk,
    "--device-knob-ep": DEVICE.epKnob,
    "--device-key-sam": DEVICE.keySam,
    "--device-key-edge-sam": DEVICE.keySamEdge,
    "--device-key-ctl-sam": DEVICE.keySamCtl,
    "--device-key-ctl-edge-sam": DEVICE.keySamCtlEdge,
    "--device-legend-sam-ink": DEVICE.legendSamInk,
    "--device-body-sam": DEVICE.samCase,
    "--device-well-sam": DEVICE.samWell,
    "--device-key-c64": DEVICE.keyC64,
    "--device-key-edge-c64": DEVICE.keyC64Edge,
    "--device-key-f-c64": DEVICE.keyC64F,
    "--device-key-f-edge-c64": DEVICE.keyC64FEdge,
    "--device-legend-c64-ink": DEVICE.legendC64Ink,
    "--device-legend-c64-f-ink": DEVICE.legendC64FInk,
    "--device-body-c64": DEVICE.c64Case,
    "--device-well-c64": DEVICE.c64Well,
    "--device-key-vic20": DEVICE.keyVic20,
    "--device-key-edge-vic20": DEVICE.keyVic20Edge,
    "--device-key-f-vic20": DEVICE.keyVic20F,
    "--device-key-f-edge-vic20": DEVICE.keyVic20FEdge,
    "--device-legend-vic20-ink": DEVICE.legendVic20Ink,
    "--device-legend-vic20-f-ink": DEVICE.legendVic20FInk,
    "--device-body-vic20": DEVICE.vic20Case,
    "--device-well-vic20": DEVICE.vic20Well,
    "--device-led-on": DEVICE.ledOn,
    "--device-led-off": DEVICE.ledOff,
    "--device-front-panel": DEVICE.frontPanel.panel,
    "--device-front-panel-edge": DEVICE.frontPanel.panelEdge,
    "--device-front-panel-label": DEVICE.frontPanel.label,
    "--device-front-panel-window": DEVICE.frontPanel.window,
    "--device-front-panel-window-legend": DEVICE.frontPanel.windowLegend,
    "--device-front-panel-key-digit": DEVICE.frontPanel.key.digit,
    "--device-front-panel-key-function": DEVICE.frontPanel.key.function,
    "--device-front-panel-key-address": DEVICE.frontPanel.key.address,
    "--device-front-panel-key-reset": DEVICE.frontPanel.key.reset,
    "--device-front-panel-key-edge": DEVICE.frontPanel.keyEdge,
    "--device-front-panel-key-legend": DEVICE.frontPanel.keyLegend,
    "--indicator-led-red-on": DEVICE.frontPanel.led.red.on,
    "--indicator-led-red-off": DEVICE.frontPanel.led.red.off,
    "--indicator-led-green-on": DEVICE.frontPanel.led.green.on,
    "--indicator-led-green-off": DEVICE.frontPanel.led.green.off,
    "--indicator-led-amber-on": DEVICE.frontPanel.led.amber.on,
    "--indicator-led-amber-off": DEVICE.frontPanel.led.amber.off,
    "--indicator-led-blue-on": DEVICE.frontPanel.led.blue.on,
    "--indicator-led-blue-off": DEVICE.frontPanel.led.blue.off,
    "--device-lcd-bezel": DEVICE.frontPanel.lcd.bezel,
    "--device-lcd-glass": DEVICE.frontPanel.lcd.glass,
    "--device-lcd-dot-on": DEVICE.frontPanel.lcd.dotOn,
    "--device-lcd-dot-off": DEVICE.frontPanel.lcd.dotOff,
    /*
     * The accent on a device surface, whatever the app's tone: device surfaces have no light mode
     * (§8.2.1), so a highlight on them cannot follow `--accent-solid`'s tone. Each accent's two tone
     * values are its two ends - the light tone's value is dark enough for a light key face (the
     * ZX81's), the dark tone's light enough for a black case - and a pressed light key takes an
     * opaque light tint of the accent.
     */
    "--accent-on-device-light": accent.solid.light,
    "--accent-on-device-dark": accent.solid.dark,
    "--accent-device-pressed": mix(accent.solid.dark, DEVICE.keyZx81, 45),
    "--accent-device-pressed-zx80": mix(accent.solid.dark, DEVICE.keyZx80, 45),
    "--accent-device-pressed-ht1080z": mix(accent.solid.dark, DEVICE.keyHt1080z, 45),
    "--accent-device-pressed-tvc": mix(accent.solid.dark, DEVICE.keyTvc, 45),
    "--accent-device-pressed-tvc-fn": mix(accent.solid.dark, DEVICE.keyTvcFn, 45),
    "--accent-device-pressed-ep": mix(accent.solid.dark, DEVICE.keyEp, 45),
    "--accent-device-pressed-ep-fn": mix(accent.solid.dark, DEVICE.keyEpFn, 45),
    "--accent-device-pressed-ep-f": mix(accent.solid.dark, DEVICE.keyEpF, 45),
    "--accent-device-pressed-ep-stop": mix(accent.solid.dark, DEVICE.keyEpStop, 45),
    "--accent-device-pressed-sam": mix(accent.solid.dark, DEVICE.keySam, 45),
    "--accent-device-pressed-sam-ctl": mix(accent.solid.dark, DEVICE.keySamCtl, 45),
    "--accent-device-pressed-c64": mix(accent.solid.dark, DEVICE.keyC64, 45),
    "--accent-device-pressed-c64-f": mix(accent.solid.dark, DEVICE.keyC64F, 45),
    "--accent-device-pressed-vic20": mix(accent.solid.dark, DEVICE.keyVic20, 45),
    "--accent-device-pressed-vic20-f": mix(accent.solid.dark, DEVICE.keyVic20F, 45),
    "--accent-device-pressed-front-panel": mix(accent.solid.dark, DEVICE.frontPanel.key.digit, 45),
    ...Object.fromEntries(
      Object.entries(DEVICE_INK).map(([k, v]) => [`--device-ink-${k.toLowerCase()}`, v])
    )
  };
}
