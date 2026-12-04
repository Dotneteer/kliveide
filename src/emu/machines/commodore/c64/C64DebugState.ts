/*
 * The VIC-II's state for the IDE's VIC-II panel and the tests (`dev/plans/commodore/IDE_INTEGRATION.md` §6,
 * step 7i), read from the core's exports without side effects: the registers through `c64GetVicRegister`
 * (a read of $D01E/$D01F would clear the collision latches), the rest through the panel's getters in `c64.c`.
 */

type Exports = Record<string, (...args: number[]) => number>;

/** `c64GetVicFlags`'s bits (`c64.c`) */
export const C64_VIC_FLAG_DISPLAY = 0x01;
export const C64_VIC_FLAG_BADLINE = 0x02;
export const C64_VIC_FLAG_BA_LOW = 0x04;
export const C64_VIC_FLAG_AEC_LOW = 0x08;
export const C64_VIC_FLAG_MAIN_BORDER = 0x10;
export const C64_VIC_FLAG_VERTICAL_BORDER = 0x20;
export const C64_VIC_FLAG_IRQ = 0x40;
export const C64_VIC_FLAG_LP_ARMED = 0x80;

/** The VIC-II revisions by the core's chip number (`vic2.c`, VIC2_*); the names are part numbers */
export const C64_VIC_CHIP_NAMES: readonly string[] = [
  "6569",
  "6567R8",
  "6567R56A",
  "8565",
  "8562",
  "6569R1",
  "6572"
];

/** The graphics modes by ECM << 2 | BMM << 1 | MCM (VIC-II §3.7); 5-7 are the invalid modes (black) */
export const C64_VIC_MODE_IDS = [
  "standardText",
  "multicolourText",
  "standardBitmap",
  "multicolourBitmap",
  "ecmText",
  "invalidText",
  "invalidBitmap1",
  "invalidBitmap2"
] as const;

export type C64VicModeId = (typeof C64_VIC_MODE_IDS)[number];

/** One sprite, from the registers and the VIC's own state */
export type C64VicSprite = {
  /** The 9-bit X ($D000 + 2n and bit n of $D010) and Y ($D001 + 2n) */
  x: number;
  y: number;
  /** The last p-access (the pointer the VIC fetched in this sprite's p cycle) and the data it points at */
  pointer: number;
  dataAddress: number;
  enabled: boolean;
  dma: boolean;
  display: boolean;
  mc: number;
  mcbase: number;
  expandX: boolean;
  expandY: boolean;
  /** The Y-expansion flip-flop */
  expFlop: boolean;
  multicolour: boolean;
  /** MxDP: behind the foreground graphics */
  behind: boolean;
  colour: number;
};

export type C64VicDebugState = {
  chip: number;
  chipName: string;
  cyclesPerLine: number;
  linesPerFrame: number;
  /** The raster line (RASTER as read), the 1-based cycle and the X at the start of its phi1 */
  line: number;
  cycle: number;
  x: number;
  rasterCompare: number;
  /** $D000-$D02E as a read returns them (the collision latches not cleared) */
  registers: number[];
  display: boolean;
  badline: boolean;
  baLow: boolean;
  aecLow: boolean;
  mainBorder: boolean;
  verticalBorder: boolean;
  irq: boolean;
  lightPenArmed: boolean;
  vc: number;
  vcBase: number;
  rc: number;
  vmli: number;
  /** ECM << 2 | BMM << 1 | MCM, and its id */
  mode: number;
  modeId: C64VicModeId;
  den: boolean;
  rsel: boolean;
  csel: boolean;
  yscroll: number;
  xscroll: number;
  /** The VIC's 16K bank (0-3, from CIA2's port A) and the addresses $D018 selects in it, as CPU addresses */
  bank: number;
  bankBase: number;
  screenAddress: number;
  charAddress: number;
  /** The character base is the character ROM (banks 0 and 2 see it at $1000-$1FFF) */
  charRom: boolean;
  bitmapAddress: number;
  sprites: C64VicSprite[];
  /** $D019's latch bits (RST, MBC, MMC, LP) and $D01A's mask */
  irqLatch: number;
  irqMask: number;
  /** $D01E (sprite-sprite) and $D01F (sprite-background) */
  spriteCollisions: number;
  backgroundCollisions: number;
  lightPenX: number;
  lightPenY: number;
  border: number;
  backgrounds: number[];
  spriteMulticolours: number[];
  /** The 16 colours as RGBA (the machine's palette stage) */
  paletteRgb: number[];
  frames: number;
};

/** Reads the VIC-II's state; `palette` is the machine's palette stage (16 RGBA words) */
export function readC64VicDebugState(w: Exports, palette: ArrayLike<number>): C64VicDebugState {
  const registers = Array.from({ length: 0x2f }, (_, i) => w.c64GetVicRegister(i) & 0xff);
  const flags = w.c64GetVicFlags();
  const chip = w.c64GetVicChip();
  const cycle = w.c64GetRasterCycle();
  const d011 = registers[0x11];
  const d016 = registers[0x16];
  const d018 = registers[0x18];
  const mode = ((d011 >> 4) & 0x04) | ((d011 >> 4) & 0x02) | ((d016 >> 4) & 0x01);
  const bank = w.c64GetVicBank() & 3;
  const bankBase = bank * 0x4000;
  const charOffset = ((d018 >> 1) & 7) * 0x800;
  const dma = w.c64GetSpriteDma();
  const display = w.c64GetSpriteDisplay();
  const sprites = Array.from({ length: 8 }, (_, n): C64VicSprite => {
    const bit = 1 << n;
    const pointer = w.c64GetSpritePointer(n) & 0xff;
    return {
      x: registers[2 * n] | ((registers[0x10] & bit) !== 0 ? 0x100 : 0),
      y: registers[2 * n + 1],
      pointer,
      dataAddress: bankBase + pointer * 64,
      enabled: (registers[0x15] & bit) !== 0,
      dma: (dma & bit) !== 0,
      display: (display & bit) !== 0,
      mc: w.c64GetSpriteMc(n),
      mcbase: w.c64GetSpriteMcbase(n),
      expandX: (registers[0x1d] & bit) !== 0,
      expandY: (registers[0x17] & bit) !== 0,
      expFlop: w.c64GetSpriteExpFlop(n) !== 0,
      multicolour: (registers[0x1c] & bit) !== 0,
      behind: (registers[0x1b] & bit) !== 0,
      colour: registers[0x27 + n] & 0x0f
    };
  });
  return {
    chip,
    chipName: C64_VIC_CHIP_NAMES[chip] ?? `#${chip}`,
    cyclesPerLine: w.c64GetScreenWidth() / 8,
    linesPerFrame: w.c64GetScreenHeight(),
    line: w.c64GetRasterLine(),
    cycle,
    x: w.c64GetCycleX(cycle),
    rasterCompare: w.c64GetVicRasterCompare(),
    registers,
    display: (flags & C64_VIC_FLAG_DISPLAY) !== 0,
    badline: (flags & C64_VIC_FLAG_BADLINE) !== 0,
    baLow: (flags & C64_VIC_FLAG_BA_LOW) !== 0,
    aecLow: (flags & C64_VIC_FLAG_AEC_LOW) !== 0,
    mainBorder: (flags & C64_VIC_FLAG_MAIN_BORDER) !== 0,
    verticalBorder: (flags & C64_VIC_FLAG_VERTICAL_BORDER) !== 0,
    irq: (flags & C64_VIC_FLAG_IRQ) !== 0,
    lightPenArmed: (flags & C64_VIC_FLAG_LP_ARMED) !== 0,
    vc: w.c64GetVicVc(),
    vcBase: w.c64GetVicVcBase(),
    rc: w.c64GetVicRc(),
    vmli: w.c64GetVicVmli(),
    mode,
    modeId: C64_VIC_MODE_IDS[mode],
    den: (d011 & 0x10) !== 0,
    rsel: (d011 & 0x08) !== 0,
    csel: (d016 & 0x08) !== 0,
    yscroll: d011 & 7,
    xscroll: d016 & 7,
    bank,
    bankBase,
    screenAddress: bankBase + (d018 >> 4) * 0x400,
    charAddress: bankBase + charOffset,
    charRom: (bank & 1) === 0 && charOffset >= 0x1000 && charOffset < 0x2000,
    bitmapAddress: bankBase + (d018 & 0x08) * 0x400,
    sprites,
    irqLatch: registers[0x19] & 0x0f,
    irqMask: registers[0x1a] & 0x0f,
    spriteCollisions: registers[0x1e],
    backgroundCollisions: registers[0x1f],
    lightPenX: registers[0x13],
    lightPenY: registers[0x14],
    border: registers[0x20] & 0x0f,
    backgrounds: [0x21, 0x22, 0x23, 0x24].map((r) => registers[r] & 0x0f),
    spriteMulticolours: [0x25, 0x26].map((r) => registers[r] & 0x0f),
    paletteRgb: Array.from({ length: 16 }, (_, i) => palette[i] >>> 0),
    frames: w.c64GetFrames()
  };
}
