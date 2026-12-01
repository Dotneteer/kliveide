/**
 * The C64's SID host settings (`dev/plans/commodore/SID_STAGE_B.md` B4): the 6581's filter model and its curve's
 * bias, read from the machine's configuration (`MC_C64_SID_FILTER`, `MC_C64_SID_FILTER_BIAS`) by the menu and the
 * machine alike. They select code and parameters in the core, never machine state.
 */

/** True when the configuration asks for stage A's linear filter (absent or anything else: the accurate model) */
export function c64SidFilterLinear(value: unknown): boolean {
  return value === "linear";
}

/** The 6581 curve's bias in thousandths, clamped to -1000..1000 (absent or not a number: 0) */
export function c64SidFilterBias(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1000, Math.min(1000, Math.round(n)));
}

/** The menu's bias steps: positive moves the curve's midpoint up, so the same cutoff sounds darker */
export const C64_SID_FILTER_BIASES = [
  { value: 1000, label: "menu.c64.sidFilterBias.darkest" },
  { value: 500, label: "menu.c64.sidFilterBias.darker" },
  { value: 0, label: "menu.c64.sidFilterBias.normal" },
  { value: -500, label: "menu.c64.sidFilterBias.brighter" },
  { value: -1000, label: "menu.c64.sidFilterBias.brightest" }
] as const;
