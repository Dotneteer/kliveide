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
  /** The monitor's current-address variable, written with the program's entry */
  readonly addressVariable: number;
  /**
   * How the variable holds the address: `word` little-endian (the default), or `nibbles`, four bytes from the
   * most significant nibble down (MON-2's display buffer, 08D8h-08DBh)
   */
  readonly addressFormat?: "word" | "nibbles";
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

/** The TEC-1's GO and 0 key codes (RP §6) */
const KEY_GO = 0x12;
const KEY_0 = 0x00;

/*
 * MON-1, 1A and 1B (JHL `mon1.asm`, identical at these addresses in all three, checked in the images):
 * GETKEY at 0131h is the key loop; ADDRESS is 0FF7h; GO in data mode is `LD HL,(ADDRESS)` / `JP (HL)`
 * (00C2h), and the monitor boots in data mode, so one GO jumps (RP §11).
 */
const MON1_RUN: Tec1RunRecipe = { keyLoop: 0x0131, addressVariable: 0x0ff7, keys: [KEY_GO] };

/*
 * MON-2 (JHL `MON2_JH.asm`, checked in the image): MAINLOOP calls DISPLAY and GETKEY (0360h), which tests KEYDATA
 * (08E0h) for FFh; the address is ADDRESS, four nibbles at 08D8h-08DBh, most significant first, which is also the
 * display buffer; GO is GOADDR (030Ch): `CALL GETEDITADDR; PUSH BC; POP HL; LD SP,08C0h; JP (HL)`.
 */
const MON2_RUN: Tec1RunRecipe = { keyLoop: 0x0360, addressVariable: 0x08d8, addressFormat: "nibbles", keys: [KEY_GO] };

/*
 * SCM 1.8, TEC-1F build (SCM18-TEC-1F.lst, checked in the image): SCANKEY (045Dh) reads the encoder whenever the
 * monitor waits for a key; ADRESS is 3F3Bh; KEYCVT turns the TEC's GO into the Southern Cross's Fn, so GO then 0
 * is SCM's Fn 0, GO, as Run presses it on the Southern Cross.
 */
const SCM18_RUN: Tec1RunRecipe = { keyLoop: 0x045d, addressVariable: 0x3f3b, keys: [KEY_GO, KEY_0] };

/*
 * JMON (JHL `jmon.lst`; the user's image, checked against it by the tests that have one): it polls the keys at
 * 06ADh (`IN A,(3); BIT 6,A`, the JMON resistor's /DA); the editing address is 082Eh; GO jumps through 0050h,
 * `LD HL,(082Eh); LD (0858h),HL; EI; JP (HL)`, unless the single stepper's flag (0823h) is AAh.
 */
const JMON_RUN: Tec1RunRecipe = { keyLoop: 0x06ad, addressVariable: 0x082e, keys: [KEY_GO] };

const TWO_K_MODELS = ["tec1", "tec1b", "tec1d"];

export const TEC1_MONITORS: readonly Tec1Monitor[] = [
  { id: "mon1", rom: "tec1-mon1", socket: "2716", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "mon1a", rom: "tec1-mon1a", socket: "2716", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "mon1b", rom: "tec1-mon1b", socket: "2716", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "mon2", rom: "tec1-mon2", socket: "2716", models: TWO_K_MODELS, run: MON2_RUN },
  // --- The 2732: MON-1B with MON SELECT high (the default), MON-2 with it low (TE14 p12)
  { id: "mon1b2", rom: "tec1-mon1b2", socket: "2732", models: TWO_K_MODELS, run: MON1_RUN },
  { id: "scm18", rom: "tec1-scm18-1f", socket: "8k", models: ["tec1f"], run: SCM18_RUN },
  { id: "jmon", socket: "2716", models: TWO_K_MODELS, run: JMON_RUN }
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
