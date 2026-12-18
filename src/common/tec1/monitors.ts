/*
 * The TEC-1's monitors (`dev/plans/TEC1_PLAN.md` §3.5, §3.6, D9): which ROM image each is, the socket it needs,
 * the models it runs on, and what Run needs to start a program under it. Pure data; the hardware facts are cited
 * from the research pack (`dev/research/tec-1/README.md`, RP §n) and the monitors' own listings.
 */

/** A monitor's id, as `MC_TEC1_MONITOR` stores it */
export type Tec1MonitorId = "mon1" | "mon1a" | "mon1b" | "mon2" | "mon1b2" | "scm18" | "jmon";

/** How Run starts a program under a monitor (§3.6) */
export type Tec1RunRecipe = {
  /** The address the monitor waits at for a key: Run waits for it before it writes and presses anything */
  readonly keyLoop: number;
  /** The monitor's current-address variable (a little-endian word), written with the program's entry */
  readonly addressVariable: number;
  /** The key codes to press, in order, once the address is written */
  readonly keys: readonly number[];
};

export type Tec1Monitor = {
  readonly id: Tec1MonitorId;
  /** The bundled image's resource name (`Tec1Roms.ts`), or undefined for a user's file */
  readonly rom?: string;
  /** The ROM socket the image fits */
  readonly socket: "2716" | "2732" | "8k";
  /** The models it runs on */
  readonly models: readonly string[];
  /** Run's recipe; undefined where none is known yet */
  readonly run?: Tec1RunRecipe;
};

/** The TEC-1's GO key code (RP §6) */
const KEY_GO = 0x12;

/*
 * MON-1, 1A and 1B (JHL `mon1.asm`, identical at these addresses in all three, checked in the images):
 * GETKEY at 0131h is the key loop; ADDRESS is 0FF7h; GO in data mode is `LD HL,(ADDRESS)` / `JP (HL)`
 * (00C2h), and the monitor boots in data mode, so one GO jumps (RP §11).
 */
const MON1_RUN: Tec1RunRecipe = { keyLoop: 0x0131, addressVariable: 0x0ff7, keys: [KEY_GO] };

const TWO_K_MODELS = ["tec1", "tec1b", "tec1d"];

export const TEC1_MONITORS: readonly Tec1Monitor[] = [
  { id: "mon1", rom: "tec1-mon1", socket: "2716", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "mon1a", rom: "tec1-mon1a", socket: "2716", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "mon1b", rom: "tec1-mon1b", socket: "2716", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "mon2", rom: "tec1-mon2", socket: "2716", models: TWO_K_MODELS },
  // --- The 2732: MON-1B with MON SELECT high (the default), MON-2 with it low (TE14 p12)
  { id: "mon1b2", rom: "tec1-mon1b2", socket: "2732", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "scm18", rom: "tec1-scm18-1f", socket: "8k", models: ["tec1f"] },
  { id: "jmon", socket: "2716", models: TWO_K_MODELS }
];

/** The monitor with the id, or undefined */
export function tec1MonitorOf(id: string | undefined): Tec1Monitor | undefined {
  return TEC1_MONITORS.find((m) => m.id === id);
}

/** The monitor a model runs when its configuration names none, or one it cannot run */
export function tec1DefaultMonitor(modelId: string): Tec1MonitorId {
  return modelId === "tec1f" ? "scm18" : modelId === "tec1d" ? "mon1b2" : modelId === "tec1b" ? "mon1b" : "mon1";
}

/** The monitor a model runs with the given configured id */
export function tec1MonitorFor(modelId: string, configured: string | undefined): Tec1Monitor {
  const monitor = tec1MonitorOf(configured);
  if (monitor && monitor.models.includes(modelId)) return monitor;
  return tec1MonitorOf(tec1DefaultMonitor(modelId))!;
}
