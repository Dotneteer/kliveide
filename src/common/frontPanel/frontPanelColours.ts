/**
 * The front panel's device colours (`dev/plans/SOUTHERN_CROSS_PLAN.md` §4.5): L1 values of the token
 * layers, kept here because two consumers need them and only one is the renderer. The palette's
 * `DEVICE` reads them (`renderer/theming/tokens/palette.ts`), so the interactive view takes them as CSS
 * variables (`--device-front-panel-*`, `--indicator-led-*`); the DOM-free rasterizer
 * (`frontPanelRaster.ts`) reads them directly, so a screenshot matches the view.
 *
 * Like every device surface they are theme-invariant: hardware has no light mode. A lit segment is the
 * `on` colour; an unlit one keeps the faint `off` tint, so the digit's shape always shows.
 */
export const FRONT_PANEL_COLOURS = {
  /** The panel ground */
  panel: "#2b2d31",
  panelEdge: "#3a3d42",
  /** The legends printed on the panel (ADDRESS, DATA, HALT) */
  label: "#a9adb3",
  /** The red filter over the digits */
  window: "#160606",
  /** The bit legends printed on the filter (A15-A12 ...) */
  windowLegend: "#e07a70",
  led: {
    red: { on: "#ff3b2f", off: "#ff3b2f1f" },
    green: { on: "#3ce05c", off: "#3ce05c1f" },
    amber: { on: "#ffb020", off: "#ffb0201f" },
    /** The TEC-1G's RGB "disco" LEDs: one LED per colour component, each its own light */
    blue: { on: "#3c8cff", off: "#3c8cff1f" }
  },
  /**
   * The key faces in the assembled board's colours (yellow digits, red Fn/+/-, green AD, red RESET), muted
   * to sit beside the IDE's chrome: the approved mockup's version A
   */
  key: {
    digit: "#6b5d1f",
    function: "#8e2b24",
    address: "#2f6b3a",
    reset: "#8e2b24"
  },
  keyEdge: "#50545a",
  keyLegend: "#e6e6e6",
  /**
   * A character LCD: the common green-yellow backlit module (plan §3.5), its dark dots, the faint unlit dots a real
   * module shows, and the black bezel round the glass
   */
  lcd: {
    bezel: "#121314",
    glass: "#a3b82c",
    dotOn: "#1d2608",
    dotOff: "#97ab29"
  }
} as const;

export type FrontPanelLedColour = keyof typeof FRONT_PANEL_COLOURS.led;
export type FrontPanelKeyFace = keyof typeof FRONT_PANEL_COLOURS.key;
