/*
 * The VIC-II (`dev/plans/commodore/C64.md` §4), shared with the C128's VIC-IIe.
 *
 * Klive's own code, written from the research pack (`dev/research/commodore/C64_VIC_II.md`, cited as
 * VIC-II §n). Included into the machine's translation unit after the machine defines:
 *   - `vic2Fetch(addr14)`: a byte of the VIC's 16K window (the machine applies the bank and the
 *     character ROM, VIC-II §8);
 *   - `vic2ColorNibble(index)`: colour RAM at a matrix index;
 * and the machine defines later:
 *   - `vic2CpuBus()`: the byte on the CPU's data bus in the current phi2 (what the VIC's data lines see
 *     while AEC is still high, VIC-II §2.1).
 *
 * The model: the raster counter and its interrupt, badlines with BA, the c- and g-accesses on the real
 * cycle table (`vic2-cycles.gen.c`), VC/VCBASE/RC/VMLI, idle and display state, every graphics mode,
 * XSCROLL, the border unit, and the sprites (VIC-II §4): p- and s-accesses, their BA windows, DMA and
 * display, MC/MCBASE and the Y-expansion flip-flop (with crunching), X expansion, multicolour, priority and
 * both collision latches with their interrupts; the light pen (VIC-II §5.3); the AEC prefetch (the first
 * three c- or s-accesses after BA falls read the CPU's bus, VIC-II §2.1); the chip revisions' flags
 * (VIC-II §1.4) and the register-write pipeline (VIC-II §3.7).
 *
 * The pixel output: each cycle draws 8 pixels into the frame buffer (colour indices), those of X - 8 .. X - 1
 * of its X (`VIC2_PIXEL_DELAY`, Bauer's 12-pixel delay), in the coordinate the border comparators, sprite X and
 * XSCROLL compare; pixels 0-3 in phi1, 4-7 in phi2 after the CPU's access, so a register write reaches the
 * group from pixel 4 of its cycle to pixel 3 of the next, at the revision's apply points (VIC-II §3.7). The
 * VICE testprogs settled these (COMMODORE_PLAN.md Phase 4d; the core README).
 */
#include <stdint.h>

#define VIC2_ACC_P 0
#define VIC2_ACC_S 1
#define VIC2_ACC_R 2
#define VIC2_ACC_G 3
#define VIC2_ACC_I 4

#define VIC2_F_BADLINE_BA 0x0001
#define VIC2_F_C_ACCESS 0x0002
#define VIC2_F_VC_LOAD 0x0004
#define VIC2_F_RC_UPDATE 0x0008
#define VIC2_F_VBORDER 0x0010
#define VIC2_F_LINE_START 0x0020
#define VIC2_F_MCBASE 0x0040
#define VIC2_F_SPRITE_DMA1 0x0080
#define VIC2_F_SPRITE_DMA2 0x0100
#define VIC2_F_SPRITE_DISPLAY 0x0200
#define VIC2_F_CRUNCH 0x0400

typedef struct Vic2Cycle {
  uint16_t x;          /* X at the start of phi1 (VIC-II §2.8) */
  uint8_t phi1;        /* VIC2_ACC_* */
  uint8_t sprite;      /* the sprite of a p/s phi1 access, 0xFF otherwise */
  uint8_t phi2Sprite;  /* the sprite whose s-access may use phi2, 0xFF otherwise */
  uint8_t spriteBa;    /* the sprites whose BA window covers the cycle */
  uint16_t flags;      /* VIC2_F_* */
} Vic2Cycle;

#include "vic2-cycles.gen.c"

/* --- The chips (VIC-II §1.1, §1.4); the ids are the core's ABI (`c64Init`) */
#define VIC2_6569 0     /* PAL, NMOS, R3-R5 */
#define VIC2_6567R8 1   /* NTSC, NMOS */
#define VIC2_6567R56A 2 /* old NTSC, NMOS: 64-cycle lines, old light-pen IRQ, old luma set */
#define VIC2_8565 3     /* PAL, HMOS */
#define VIC2_8562 4     /* NTSC, HMOS */
#define VIC2_6569R1 5   /* PAL, the first NMOS revision: old light-pen IRQ, old luma set */
#define VIC2_6572 6     /* PAL-N, NMOS: 65-cycle lines, 312 lines */

/* The machine's CPU bus in the current phi2 (defined by the machine after this file) */
static uint8_t vic2CpuBus(void);
static uint8_t vic2InternalBus(void);

/* --- One sprite's state (VIC-II §4.1) */
typedef struct Vic2Sprite {
  uint8_t dma;      /* the sprite's DMA is on */
  uint8_t display;  /* the sprite's display is on */
  uint8_t mc;       /* the 6-bit data counter */
  uint8_t mcbase;   /* the 6-bit counter MC is loaded from in cycle 58 */
  uint8_t expFlop;  /* the Y-expansion flip-flop: set means MCBASE advances in cycle 16 */
  uint8_t pointer;  /* the last p-access */
  uint32_t buffer;  /* the 24-bit data buffer (bits 23-0); the s-accesses write its bytes */
  uint32_t data;    /* the 24-bit shift register, loaded from the buffer at the X match */
  uint8_t armed;    /* a line was fetched while the display was on: the next X match starts the sequencer */
  uint8_t bits;     /* the bits still to shift out since the X match; 0 = the sequencer is stopped */
  uint8_t xFlop;    /* X expansion: 1 when this pixel fetches and shifts (VICE `sbuf_expx_flops`) */
  uint8_t mcFlop;   /* 1 when this pixel fetches a multicolour pair (VICE `sbuf_mc_flops`) */
  uint8_t pair;     /* the pixel register: the pixel shown, 0-3 (VICE `sbuf_pixel_reg`) */
  uint8_t halted;   /* the sprite's own fetch cycles halt its sequencer (VICE `sprite_halt_bits`) */
} Vic2Sprite;

/* --- The frame buffer: one colour index per pixel, every cycle of every line (65 × 8 × 312 at most) */
#define VIC2_MAX_LINE_PIXELS (65u * 8u)
#define VIC2_MAX_LINES 312u

typedef struct Vic2 {
  uint8_t reg[64];

  /* --- Geometry (VIC-II §1.3) */
  const Vic2Cycle *table;
  uint16_t cyclesPerLine;
  uint16_t linesPerFrame;
  uint16_t xWrap; /* the first X that never occurs */

  /* --- Position: `cycle` is 1-based; `line` is RASTER as read; `row` is the frame-buffer row */
  uint16_t cycle;
  uint16_t line;
  uint16_t row;
  uint8_t wrapPending; /* line 0 starts in cycle 2 (VIC-II §5.1) */

  /* --- The raster interrupt and the IRQ registers (VIC-II §5) */
  uint16_t rasterCompare;
  uint8_t rasterMatch;
  uint8_t irqLatch;
  uint8_t irq; /* the /IRQ output, 1 = asserted */

  /* --- The display logic (VIC-II §3.1-§3.2) */
  uint16_t vc, vcbase;
  uint8_t rc, vmli;
  uint8_t display;    /* 1 = display state, 0 = idle */
  uint8_t displayLate; /* a badline ended idle state in this cycle: display state from the next g-access */
  uint8_t badline;    /* the badline condition in this cycle */
  uint8_t denLatched; /* DEN was seen in line $30 of this frame */
  uint16_t matrix[40]; /* the line buffer: character (bits 0-7) and colour (bits 8-11) */

  /* --- The bus (VIC-II §2.1) */
  uint8_t ba;          /* BA low (the CPU's RDY asserted), 1 = low */
  uint8_t baLowCycles; /* cycles since BA fell: AEC is low from the fourth */
  uint8_t refresh;     /* the refresh counter (VIC-II §2.2) */
  uint8_t lastPhi1;    /* the byte of the last phi1 access: the C64's open bus */

  /* --- The graphics sequencer (VIC-II §3.3-§3.4) */
  uint8_t gNext;      /* the g-access's data, loaded into the shift register at the XSCROLL point */
  uint16_t cNext;     /* its c-data (0 in idle state) */
  /* The output lags the fetch (VIC2_PIXEL_DELAY): the data of the last two cycles' accesses, which the pixels
     drawn now load (pixels 0-3 the older, 4-7 the newer) */
  uint8_t gOld, gMid;
  uint16_t cOld, cMid;
  uint8_t oldUsed, midUsed; /* a fetch's byte loads the shift register once (a second XSCROLL match finds none) */
  uint8_t gNextValid;       /* gNext comes from a g-access */
  uint8_t oldG, midG;       /* gOld/gMid come from a g-access (VICE's "visible" cycles) */
  uint8_t shift;
  uint16_t shiftC;
  uint8_t mcFlop;     /* 1: the next pixel fetches a multicolour pair (set by a load) */
  uint8_t mcBits;     /* the pixel register: the current pixel's 2 bits (VICE `gbuf_pixel_reg`) */
  uint8_t modeEB;     /* ECM/BMM as the colour and fetch stages see them (VICE `vmode11_pipe`) */
  uint8_t modeMc;     /* MCM as the colour stage sees it, from group pixel 4 (VICE `vmode16_pipe`) */
  uint8_t modeMcFetch; /* MCM as the fetch sees it, from group pixel 7 (VICE `vmode16_pipe2`) */
  uint8_t modeBmmPairs; /* BMM as the pixel fetch sees it (pairs for every byte in bitmap mode) */
  uint8_t blankBits;    /* ECM 4, BMM 2, MCM 1 as the invalid modes' black sees them, for register colours */
  uint8_t blankArmed;   /* those of them due at a pixel of the next group */
  uint8_t blankFgBits;  /* the same for colour RAM and screen memory colours */
  uint8_t blankFgArmed;
  uint8_t spriteMc;   /* MxMC as the sprite sequencers see it (VICE `sprite_mc_bits`) */
  uint8_t xscrollPipe; /* XSCROLL as the load compare sees it (VICE `xscroll_pipe`) */

  /* --- The border unit (VIC-II §3.5) */
  uint8_t mainBorder;
  uint8_t vBorderPending; /* a bottom match outside the evaluation points: applied at the next one */
  uint8_t vBorder;

  /* --- The sprites (VIC-II §4) */
  Vic2Sprite sprite[8];
  uint8_t spriteDma;      /* the sprites with DMA on, bit n = sprite n */
  uint8_t phi2Sprite;       /* the sprite whose buffer a phi2 fetch changed (0xFF none): it lands after the cycle's pixels */
  uint32_t phi2Buffer;      /* that sprite's buffer with the byte */
  uint8_t spriteDmaStarted; /* the sprites whose DMA the first check of cycle 55 turned on */
  uint8_t expToggleNext;    /* cycle 55 ended: the Y-expansion toggle is due before the next cycle's checks */
  uint8_t spriteArmNext;    /* sprites whose display came on in this cycle: their X comparator is armed from the next */
  uint8_t spriteDisarmNext; /* sprites whose display went off in this cycle: disarmed from the next */
  uint8_t spriteActive;   /* the sprites with display on or bits still shifting: the renderer's work list */
  uint8_t phiCycle;       /* the cycle being executed (`cycle` already names the next one in the CPU's phi2) */
  const Vic2Cycle *renderCy; /* its table entry, for the second half of its pixels */

  /* --- The revision (VIC-II §1.4) */
  uint8_t chip;
  uint8_t hmos;         /* 856x: grey dots, mode bits at pixel 0, fetch addresses one cycle late */
  uint8_t oldLightPen;  /* 6567R56A, 6569R1: only the re-trigger at frame start raises the IRQ */
  uint8_t oldLuma;      /* 6567R56A, 6569R1: the first luma set (the palette stage reads it) */

  /* --- The register-write pipeline (VIC-II §3.7): the registers written in the last phi2, and their
         values before the write, which the next cycle's 8 pixels still see up to the apply point */
  uint64_t written;
  uint8_t prev[0x2F];

  /* --- The light pen (VIC-II §5.3) */
  uint8_t lpHigh;   /* the LP input's level */
  uint8_t lpArmed;  /* no trigger since the frame started */
  uint8_t lpPending; /* an edge in the last cycle, latched at the start of this one */

  uint8_t frameCompleted;
  uint32_t frames;
  uint8_t *pixels; /* cyclesPerLine * 8 per row, linesPerFrame rows */
} Vic2;

static void vic2Reset(Vic2 *v, uint8_t chip, uint8_t *pixels) {
  uint8_t *bytes = (uint8_t *)v;
  for (unsigned i = 0; i < sizeof(Vic2); i++) bytes[i] = 0;
  v->phi2Sprite = 0xFF;
  switch (chip) {
    case VIC2_6567R8:
    case VIC2_8562:
      v->table = vic2CyclesNtsc;
      v->cyclesPerLine = 65;
      v->linesPerFrame = 263;
      v->xWrap = 0x200;
      break;
    case VIC2_6572:
      v->table = vic2CyclesNtsc;
      v->cyclesPerLine = 65;
      v->linesPerFrame = 312;
      v->xWrap = 0x200;
      break;
    case VIC2_6567R56A:
      v->table = vic2CyclesNtscOld;
      v->cyclesPerLine = 64;
      v->linesPerFrame = 262;
      v->xWrap = 0x200;
      break;
    default:
      chip = chip == VIC2_8565 || chip == VIC2_6569R1 ? chip : VIC2_6569;
      v->table = vic2CyclesPal;
      v->cyclesPerLine = 63;
      v->linesPerFrame = 312;
      v->xWrap = 0x1F8;
      break;
  }
  v->chip = chip;
  v->hmos = (uint8_t)(chip == VIC2_8565 || chip == VIC2_8562);
  v->oldLightPen = (uint8_t)(chip == VIC2_6567R56A || chip == VIC2_6569R1);
  v->oldLuma = v->oldLightPen;
  v->lpHigh = 1;
  v->lpArmed = 1;
  v->pixels = pixels;
  v->cycle = 1;
  v->line = 0;
  v->row = 0;
  v->refresh = 0xFF;
  v->mainBorder = 1;
  v->vBorder = 1;
  v->phiCycle = 1;
  for (int n = 0; n < 8; n++) v->sprite[n].expFlop = 1; /* held set while MxYE = 0 (VIC-II §4.1 rule 1) */
}

static inline void vic2UpdateIrq(Vic2 *v) {
  v->irq = (uint8_t)((v->irqLatch & v->reg[0x1A] & 0x0F) != 0);
}

#define VIC2_WRITTEN(v, r) (((v)->written >> (r)) & 1u)

/*
 * A colour register as pixel `k` of the cycle after a write sees it (VIC-II §3.7 fact 2): NMOS chips
 * resolve pixel 0 with the old value; HMOS chips show colour $F there, the grey dot
 */
/* `p` (a constant after inlining) says whether the cycle follows a write: only then is the pipeline looked at */
#define VIC2_INLINE static inline __attribute__((always_inline))

VIC2_INLINE uint8_t vic2Colour(const Vic2 *v, uint8_t reg, unsigned k, int p) {
  if (p && k == 0 && VIC2_WRITTEN(v, reg)) return v->hmos ? 0x0F : (uint8_t)(v->prev[reg] & 0x0F);
  return (uint8_t)(v->reg[reg] & 0x0F);
}

/* A register the sprite sequencers latch at group pixel `at` */
VIC2_INLINE uint8_t vic2SpriteLatchAt(const Vic2 *v, uint8_t reg, unsigned k, int p, unsigned at) {
  return p && k < at && VIC2_WRITTEN(v, reg) ? v->prev[reg] : v->reg[reg];
}

/* $D01B and $D01D, latched at group pixel 6 (VIC-II §3.7 fact 6) */
VIC2_INLINE uint8_t vic2SpriteLatch(const Vic2 *v, uint8_t reg, unsigned k, int p) {
  return vic2SpriteLatchAt(v, reg, k, p, 6u);
}

/*
 * One pixel of the graphics sequencer: a colour index, and in `*foreground` whether the pixel is foreground
 * (VIC-II §4.3: a set bit in the hires modes, %10 and %11 in the multicolour ones), which sprite priority
 * and the sprite-background collision read
 */
/*
 * The graphics sequencer's pixel (VICE `src/viciisc/vicii-draw-cycle.c`, read for facts only, D1): the byte
 * shifts one bit a pixel; a multicolour pixel takes the top two bits into the pixel register on every second
 * pixel (from the load), a hires one the top bit as 3 or 0. The fetch follows MCM from group pixel 7, the
 * colour from pixel 4: in between, a multicolour character's bit reads as 2 (MCM rising: $D023) or its pair
 * as a hires mode's value (MCM falling). The colour comes from ECM/BMM/MCM and the pixel value; the
 * foreground (sprite priority, collisions) is the pixel's bit 1.
 */
/* The sequencer's state step for one pixel: the pixel register from the shift register, then the shift; the value */
VIC2_INLINE uint8_t vic2SequencerStep(Vic2 *v) {
  const uint8_t pairs = (uint8_t)(v->modeBmmPairs || (v->shiftC & 0x0800));
  if (v->modeMcFetch) {
    if (pairs) {
      if (v->mcFlop) v->mcBits = (uint8_t)(v->shift >> 6);
    } else {
      v->mcBits = (v->shift & 0x80) ? 3u : 0u;
    }
  } else {
    v->mcBits = (v->shift & 0x80) ? (pairs ? 2u : 3u) : 0u;
  }
  v->shift = (uint8_t)(v->shift << 1);
  v->mcFlop ^= 1;
  return v->mcBits;
}

VIC2_INLINE uint8_t vic2SequencerPixel(Vic2 *v, unsigned k, int p, uint8_t mode, uint8_t *foreground) {
  (void)mode;
  const uint16_t c = v->shiftC;
  const uint8_t colour = (uint8_t)((c >> 8) & 0x0F);
  const uint8_t ecm = (uint8_t)(v->modeEB & 0x10), bmm = (uint8_t)(v->modeEB & 0x08);
  const uint8_t px = vic2SequencerStep(v);
  *foreground = (uint8_t)((px >> 1) & 1);
  /* The colour by mode (ECM decides an invalid mode's), and whether it comes from a colour register */
  uint8_t out;
  uint8_t fromReg;
  if (ecm) {
    fromReg = (uint8_t)(px < 2);
    out = fromReg ? vic2Colour(v, (uint8_t)(0x21 + ((c >> 6) & 3)), k, p) : colour;
  } else if (bmm) {
    if (v->modeMc) {
      fromReg = (uint8_t)(px == 0);
      out = px == 0 ? vic2Colour(v, 0x21, k, p) : px == 1 ? (uint8_t)((c >> 4) & 0x0F) : px == 2 ? (uint8_t)(c & 0x0F) : colour;
    } else {
      fromReg = 0;
      out = px < 2 ? (uint8_t)(c & 0x0F) : (uint8_t)((c >> 4) & 0x0F);
    }
  } else if (v->modeMc) {
    fromReg = (uint8_t)(px < 3);
    out = px == 0 ? vic2Colour(v, 0x21, k, p) : px == 1 ? vic2Colour(v, 0x22, k, p)
        : px == 2 ? vic2Colour(v, 0x23, k, p) : (uint8_t)(colour & 0x07);
  } else {
    fromReg = (uint8_t)(px < 2);
    out = fromReg ? vic2Colour(v, 0x21, k, p) : colour;
  }
  /* The invalid modes (ECM with BMM or MCM) draw black (VIC-II §3.3), timed by their own stages: one for pixels
     whose colour comes from a colour register, one for those from colour RAM or the screen memory */
  const uint8_t blank = fromReg ? v->blankBits : v->blankFgBits;
  if ((blank & 4) && (blank & 3)) return 0;
  return out;
}

/*
 * The mode stages (VICE `draw_graphics8`, read for facts only, D1): each of MCM, ECM and BMM reaches a stage at
 * a group pixel, before that pixel is drawn (8: after the group's last pixel), rising and falling apart, per
 * chip. MCM reaches the colour stage at 4 and the fetch at 7 (where a rising MCM restarts the pairs);
 * NMOS chips take a rising ECM/BMM bit at 4 and a falling one at 6, HMOS chips the whole value after pixel 7.
 * The table is a run-time setting (`c64SetVicStage`) so the stages can be measured against the testprogs.
 */
enum {
  VIC2_ST_MCC_R, VIC2_ST_MCC_F, /* MCM to the colour stage */
  VIC2_ST_MCF_R, VIC2_ST_MCF_F, /* MCM to the pixel fetch (pairs; a rising one restarts them) */
  VIC2_ST_ECM_R, VIC2_ST_ECM_F, /* ECM to the colour stage */
  VIC2_ST_BMM_R, VIC2_ST_BMM_F, /* BMM to the colour stage */
  VIC2_ST_BMP_R, VIC2_ST_BMP_F, /* BMM to the pixel fetch (pairs in multicolour bitmap mode) */
  VIC2_ST_XE_R, VIC2_ST_XE_F,   /* ECM, BMM and MCM to the invalid modes' black (0-15: 9-15 are pixels 1-7 */
  VIC2_ST_XB_R, VIC2_ST_XB_F,   /*   of the next group) */
  VIC2_ST_XM_R, VIC2_ST_XM_F,   /* (the black of register colours) */
  VIC2_ST_YE_R, VIC2_ST_YE_F,   /* the same for colour RAM and screen memory colours */
  VIC2_ST_YB_R, VIC2_ST_YB_F,
  VIC2_ST_YM_R, VIC2_ST_YM_F,
  VIC2_ST_COUNT
};
#define VIC2_NMOS_STAGES {4, 4, 7, 7, 4, 6, 4, 6, 4, 6, 4, 6, 4, 6, 4, 4, 4, 6, 4, 6, 4, 4}
#define VIC2_HMOS_STAGES {4, 4, 7, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 4, 4, 8, 8, 8, 8, 4, 4}
/*
 * Per chip (the VIC2_* ids). The colour, fetch and pairs stages are VICE's; the invalid modes' black was measured
 * against the testprogs' references checked on real machines (videomode*, modesplit, vicii_reg_timing; the
 * sweep in the core README): on the 6569 the black ends at pixel 5 when BMM falls and its register colours'
 * at 5 when MCM falls; on the 8565 its register colours' black lasts to pixel 1 of the next group when BMM
 * falls. The other chips keep the family's stages: nothing their references show settles them.
 */
static uint8_t vic2Stages[7][VIC2_ST_COUNT] = {
  /* 6569 */     {4, 4, 7, 7, 4, 6, 4, 6, 4, 6, 4, 6, 4, 5, 4, 5, 4, 6, 4, 5, 4, 4},
  /* 6567R8 */   VIC2_NMOS_STAGES,
  /* 6567R56A */ VIC2_NMOS_STAGES,
  /* 8565 */     {4, 4, 7, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 9, 4, 4, 8, 8, 8, 8, 4, 4},
  /* 8562 */     VIC2_HMOS_STAGES,
  /* 6569R1 */   VIC2_NMOS_STAGES,
  /* 6572 */     VIC2_NMOS_STAGES
};

/* One staged bit: `bit` of `*state` follows `target` at stage pixel s (rising or falling): 0-7 in the group where
   they first differ, before that pixel; 8 after the group's last pixel (g = 8); 9-15 before pixel s - 8 of the
   next group */
VIC2_INLINE void vic2StageBit(uint8_t *state, uint8_t *armed, uint8_t bit, uint8_t target, uint8_t rise, uint8_t fall,
                              unsigned g) {
  if (!((*state ^ target) & bit)) {
    *armed &= (uint8_t)~bit;
    return;
  }
  const uint8_t st = (target & bit) ? rise : fall;
  if (g < 8) {
    if (st < 8 ? st == g : ((*armed & bit) && st - 8u == g)) {
      *state ^= bit;
      *armed &= (uint8_t)~bit;
    }
  } else if (st == 8) {
    *state ^= bit;
  } else if (st > 8) {
    *armed |= bit;
  }
}

VIC2_INLINE void vic2ModeStages(Vic2 *v, unsigned g) {
  const uint8_t *t = vic2Stages[v->chip < 7 ? v->chip : 0];
  const uint8_t mcm = (uint8_t)((v->reg[0x16] & 0x10) != 0);
  if (mcm != v->modeMc && t[mcm ? VIC2_ST_MCC_R : VIC2_ST_MCC_F] == g) v->modeMc = mcm;
  if (v->modeMc != v->modeMcFetch && t[v->modeMc ? VIC2_ST_MCF_R : VIC2_ST_MCF_F] == g) {
    if (v->modeMc) v->mcFlop = 0;
    v->modeMcFetch = v->modeMc;
  }
  const uint8_t eb = (uint8_t)((v->reg[0x11] & 0x60) >> 2);
  if (((eb ^ v->modeEB) & 0x10) && t[(eb & 0x10) ? VIC2_ST_ECM_R : VIC2_ST_ECM_F] == g) v->modeEB ^= 0x10;
  if (((eb ^ v->modeEB) & 0x08) && t[(eb & 0x08) ? VIC2_ST_BMM_R : VIC2_ST_BMM_F] == g) v->modeEB ^= 0x08;
  const uint8_t bmm = (uint8_t)((eb & 0x08) != 0);
  if (bmm != v->modeBmmPairs && t[bmm ? VIC2_ST_BMP_R : VIC2_ST_BMP_F] == g) v->modeBmmPairs = bmm;
  const uint8_t x = (uint8_t)(((eb & 0x10) ? 4u : 0u) | ((eb & 0x08) ? 2u : 0u) | mcm);
  vic2StageBit(&v->blankBits, &v->blankArmed, 4, x, t[VIC2_ST_XE_R], t[VIC2_ST_XE_F], g);
  vic2StageBit(&v->blankBits, &v->blankArmed, 2, x, t[VIC2_ST_XB_R], t[VIC2_ST_XB_F], g);
  vic2StageBit(&v->blankBits, &v->blankArmed, 1, x, t[VIC2_ST_XM_R], t[VIC2_ST_XM_F], g);
  vic2StageBit(&v->blankFgBits, &v->blankFgArmed, 4, x, t[VIC2_ST_YE_R], t[VIC2_ST_YE_F], g);
  vic2StageBit(&v->blankFgBits, &v->blankFgArmed, 2, x, t[VIC2_ST_YB_R], t[VIC2_ST_YB_F], g);
  vic2StageBit(&v->blankFgBits, &v->blankFgArmed, 1, x, t[VIC2_ST_YM_R], t[VIC2_ST_YM_F], g);
}

/*
 * The speed work's fast paths (the C64 core README, "Speed"): each skips work that provably changes nothing, so the
 * pixels and the state are identical either way. VIC2_FAST=0 builds the reference core the differential test
 * (`test/c64-hw/fast-paths.test.ts`) compares against.
 */
#ifndef VIC2_FAST
#define VIC2_FAST 1
#endif

/*
 * Whether the mode stages are settled: every staged value equals its register's and nothing is armed, so
 * `vic2ModeStages` changes nothing at any pixel. The registers cannot change within a half-cycle (the CPU writes
 * between the halves), so one check covers a half.
 */
VIC2_INLINE int vic2StagesSettled(const Vic2 *v) {
  const uint8_t mcm = (uint8_t)((v->reg[0x16] & 0x10) != 0);
  const uint8_t eb = (uint8_t)((v->reg[0x11] & 0x60) >> 2);
  const uint8_t x = (uint8_t)(((eb & 0x10) ? 4u : 0u) | ((eb & 0x08) ? 2u : 0u) | mcm);
  return v->modeMc == mcm && v->modeMcFetch == mcm && v->modeEB == eb && v->modeBmmPairs == (uint8_t)((eb & 0x08) != 0) &&
         v->blankBits == x && v->blankFgBits == x && !v->blankArmed && !v->blankFgArmed;
}

/* The mode as one number (ECM 4, BMM 2, MCM 1) for the zero-bits pixel */
VIC2_INLINE uint8_t vic2StageMode(const Vic2 *v) {
  return (uint8_t)(((v->modeEB & 0x10) ? 4u : 0u) | ((v->modeEB & 0x08) ? 2u : 0u) | (v->modeMc ? 1u : 0u));
}

/* The badline condition (VIC-II §2.6), evaluated at the start of every cycle */
static inline void vic2CheckBadline(Vic2 *v) {
  if (v->line == 0x30 && (v->reg[0x11] & 0x10)) v->denLatched = 1;
  v->badline = (uint8_t)(v->denLatched && v->line >= 0x30 && v->line <= 0xF7 && (v->line & 7) == (v->reg[0x11] & 7));
  if (v->badline && !v->display) v->displayLate = 1;
}

/* A g-access address for a $D011 mode (BMM, ECM), $D018 and the c-data */
static inline uint16_t vic2GAddress(const Vic2 *v, uint8_t d011, uint8_t d018, uint16_t c) {
  uint16_t address;
  if (d011 & 0x20) {
    address = (uint16_t)(((d018 & 0x08) << 10) | (v->vc << 3) | v->rc);
  } else {
    address = (uint16_t)(((d018 & 0x0E) << 10) | ((uint8_t)c << 3) | v->rc);
  }
  if (d011 & 0x40) address &= 0x39FF;
  return address;
}

/* The g-access (VIC-II §3.3) */
static inline void vic2GAccess(Vic2 *v) {
  /* NMOS chips fetch with $D011 as just written; HMOS ones with the previous cycle's (VIC-II §3.7 fact 5); both
     with $D018 as just written (VICE `vicii_fetch_graphics`: only $D011 has the HMOS delay; fetchsplit) */
  const uint8_t delay11 = VIC2_WRITTEN(v, 0x11) ? v->prev[0x11] : v->reg[0x11]; /* the previous cycle's */
  const uint8_t d011 = v->hmos ? delay11 : v->reg[0x11];
  const uint8_t d018 = v->reg[0x18];
  const uint8_t ecm = (uint8_t)(d011 & 0x40);
  uint16_t address;
  if (v->display) {
    const uint16_t c = v->matrix[v->vmli];
    if (v->hmos) {
      address = vic2GAddress(v, d011, d018, c);
    } else {
      /* NMOS (VICE vicii-fetch.c, read for facts only, D1): BMM going off still fetches bitmap data for a cycle;
         a BMM change that turns a RAM fetch into a character-ROM one takes the low byte of the old mode's
         address and the high bits of the new one's (VICE's "6569 fetch magic") */
      address = vic2GAddress(v, (uint8_t)(d011 | (delay11 & 0x20)), d018, c);
      if ((d011 ^ delay11) & 0x20) {
        const uint16_t from = vic2GAddress(v, delay11, d018, c);
        const uint16_t to = vic2GAddress(v, d011, d018, c);
        if (!vic2IsCharRom(from) && vic2IsCharRom(to)) address = (uint16_t)((from & 0xFF) | (to & 0x3F00));
      }
    }
    v->cNext = c;
    v->vc = (uint16_t)((v->vc + 1) & 0x3FF);
    v->vmli = (uint8_t)((v->vmli + 1) & 0x3F);
  } else {
    address = ecm ? 0x39FF : 0x3FFF;
    v->cNext = 0; /* idle state: c-data 0 (VIC-II §3.1) */
  }
  v->gNext = vic2Fetch(address);
  v->lastPhi1 = v->gNext;
}

/* The c-access in phi2 of a badline (VIC-II §2.2): matrix and colour into the line buffer */
static inline void vic2CAccess(Vic2 *v) {
  uint16_t c;
  if (v->baLowCycles > 3) {
    const uint16_t address = (uint16_t)(((v->reg[0x18] & 0xF0) << 6) | v->vc);
    c = (uint16_t)(vic2Fetch(address) | (vic2ColorNibble(v->vc) << 8));
  } else {
    /* AEC still high (VIC-II §2.1): D0-D7 read $FF, D8-D11 the CPU's data bus through the colour RAM's
       switch; the "FLI bug" (VIC-II §6, §13 D9) */
    c = (uint16_t)(0xFF | ((vic2CpuBus() & 0x0F) << 8));
  }
  if (v->vmli < 40) v->matrix[v->vmli] = c;
}

/*
 * The pixel output's delay behind the X counter (Bauer: "a delay of 12 pixels"): in a cycle starting at X the
 * VIC outputs the pixels of X - 8 .. X - 1, the coordinate the border comparators, sprite X and XSCROLL use.
 * So the right border's comparison for CSEL=0 (X 335) falls in cycle 56 and for CSEL=1 (X 344) in cycle 57,
 * and a CSEL write in cycle 56 opens the side border (VIC-II §3.5); the first g-access (cycle 16, X 20) shows
 * at X 24-31, drawn in cycles 17-18.
 */
#define VIC2_PIXEL_DELAY 12u

/* The X of the pixel `k` a cycle starting at `x` outputs */
static inline uint16_t vic2PixelX(const Vic2 *v, uint16_t x, unsigned k) {
  uint16_t px = (uint16_t)(x + v->xWrap + 4u + k - VIC2_PIXEL_DELAY);
  if (px >= v->xWrap) px = (uint16_t)(px - v->xWrap);
  return px;
}

/* What the sequencer shows for 0 bits in `mode`, with the current c-data */
VIC2_INLINE uint8_t vic2ZeroBitsPixel(const Vic2 *v, unsigned k, int p, uint8_t mode) {
  const uint16_t c = v->shiftC;
  switch (mode) {
    case 0:
    case 1:
    case 3:
      return vic2Colour(v, 0x21, k, p);
    case 2:
      return (uint8_t)(c & 0x0F);
    case 4:
      return vic2Colour(v, (uint8_t)(0x21 + ((c >> 6) & 3)), k, p);
    default:
      return 0;
  }
}

/* Raises a collision's interrupt: only the first collision after the latch was zero does (VIC-II §4.3) */
static inline void vic2Collide(Vic2 *v, uint8_t reg, uint8_t sprites, uint8_t irqBit) {
  if (!v->reg[reg]) {
    v->irqLatch |= irqBit;
    vic2UpdateIrq(v);
  }
  v->reg[reg] |= sprites;
}

/*
 * The sprite sequencers at pixel X (VIC-II §4.1 rule 6, §4.3): each starts at its X match when a line was
 * fetched with the display on, or (X >= $164) when the display came on in cycle 58; the display going off in
 * cycle 58 disarms it from cycle 59, so the line fetched before DMA ends in cycle 16 still shows up to X $163,
 * then shifts one bit per pixel (a pair in multicolour), each kept two pixels with X expansion.
 * Sprite 0 has the highest priority; MxDP puts a sprite behind the foreground. Both collisions are detected
 * here, also under the border; the border itself is applied by the caller.
 */
/*
 * A sprite's own fetch cycles (VICE `draw_sprites8`, read for facts only, D1), counted in the group that starts
 * at pixel 4 of the cycle: from group pixel 3 of its p-access cycle the sequencer halts (no shift, no new pixel,
 * no X match; the pixel register still shows, in the current colours); at group pixel 2 of its s-access cycle
 * it stops, and at group pixel 7 the halt ends (the testprogs' spritegap, spritescan, spritefetchbug)
 */
VIC2_INLINE void vic2SpriteFetchStages(Vic2 *v, unsigned g) {
  if (g != 2 && g != 3 && g != 7) return;
  const Vic2Cycle *cy = v->renderCy;
  if (g >= 4) cy = cy == v->table ? v->table + v->cyclesPerLine - 1 : cy - 1;
  if (g == 3 && cy->phi1 == VIC2_ACC_P) v->sprite[cy->sprite].halted = 1;
  if (cy->phi1 != VIC2_ACC_S) return;
  Vic2Sprite *s = &v->sprite[cy->sprite];
  if (g == 2) {
    s->bits = 0;
    s->pair = 0;
  } else if (g == 7) {
    s->halted = 0;
  }
}

/* `sprites`: the ones to look at, all the active ones or those a half's fast path found doing something */
VIC2_INLINE uint8_t vic2SpritePixel(Vic2 *v, uint16_t x, unsigned k, int p, uint8_t sprites, uint8_t graphics, uint8_t foreground) {
  const uint8_t xExpand = vic2SpriteLatch(v, 0x1D, k, p);
  uint8_t shown = 0;     /* the sprites with a non-transparent pixel here */
  uint8_t colour = 0;
  uint8_t winner = 0xFF;
  for (uint32_t left = v->spriteActive & sprites; left; left &= left - 1u) {
    const uint8_t n = (uint8_t)__builtin_ctz(left);
    const uint8_t bit = (uint8_t)(1u << n);
    Vic2Sprite *s = &v->sprite[n];
    /* The X comparator sees MxX and $D010 as they were before this write group (all 8 pixels): a write in the
       cycle before the match does not move it yet (the testprogs' ss-xpos) */
    if (s->armed && !s->halted && x == (uint16_t)(vic2SpriteLatchAt(v, (uint8_t)(n * 2), k, p, 8u) |
                                     ((vic2SpriteLatchAt(v, 0x10, k, p, 8u) & bit) ? 0x100 : 0))) {
      s->armed = 0;
      s->data = s->buffer;
      s->bits = 24;
      s->xFlop = 1;
      s->mcFlop = 1;
    }
    if (!s->bits && !s->pair) {
      if (!s->armed) v->spriteActive &= (uint8_t)~bit;
      continue;
    }
    /*
     * The pixel register (VICE `draw_sprites`, read for facts only, D1): on a pixel that shifts, a multicolour
     * sprite takes the top two bits when its multicolour flip-flop is set (it toggles), a hires one the top bit
     * as 0 or 2 (on HMOS chips only with the flip-flop set, which it then sets: the split patch of VICE bug
     * #2164); the register shows on the next pixel too while X expansion holds the shift
     */
    if (!s->halted && s->xFlop) {
      if (v->spriteMc & bit) {
        if (s->mcFlop) s->pair = (uint8_t)((s->data >> 22) & 3);
        s->mcFlop ^= 1;
      } else if (s->mcFlop || !v->hmos) {
        s->pair = (uint8_t)(((s->data >> 23) & 1) << 1);
      } else {
        s->mcFlop = 1;
      }
    }
    uint8_t c;
    switch (s->pair) {
      case 1: c = vic2Colour(v, 0x25, k, p); break;
      case 2: c = vic2Colour(v, (uint8_t)(0x27 + n), k, p); break;
      case 3: c = vic2Colour(v, 0x26, k, p); break;
      default: c = 0xFF; break;
    }
    if (c != 0xFF) {
      shown |= bit;
      if (winner == 0xFF) {
        winner = n;
        colour = c;
      }
    }
    /* --- The shift: on every pixel the expansion flip-flop allows (it toggles with MxXE set, else stays set) */
    /* A halted sequencer neither shifts nor moves its expansion flip-flop */
    if (s->halted) continue;
    if (s->xFlop && s->bits) {
      s->data = (s->data << 1) & 0xFFFFFF;
      s->bits--;
    }
    if (xExpand & bit) s->xFlop ^= 1;
    else s->xFlop = 1;
  }
  if (!shown) return graphics;
  if (shown & (shown - 1)) vic2Collide(v, 0x1E, shown, 0x04);
  if (foreground) vic2Collide(v, 0x1F, shown, 0x02);
  if (foreground && (vic2SpriteLatch(v, 0x1B, k, p) & (1u << winner))) return graphics;
  return colour;
}

/*
 * MxMC reaches the sprite sequencers at group pixel 7 (NMOS) or 6 (HMOS) (VICE `update_sprite_mc_bits_*`):
 * NMOS chips clear a switched sprite's multicolour flip-flop; HMOS chips flip it unless X expansion holds
 * the pixel, and set it for a sprite turning hires (the split patch)
 */
static inline void vic2SpriteMcUpdate(Vic2 *v) {
  const uint8_t next = v->reg[0x1C];
  const uint8_t toggled = (uint8_t)(next ^ v->spriteMc);
  if (toggled) {
    for (uint8_t n = 0; n < 8; n++) {
      const uint8_t bit = (uint8_t)(1u << n);
      if (!(toggled & bit)) continue;
      Vic2Sprite *s = &v->sprite[n];
      if (!v->hmos) {
        s->mcFlop = 0;
      } else if (!s->xFlop) {
        s->mcFlop ^= 1;
        if (!(next & bit)) s->mcFlop = 1;
      }
    }
  }
  v->spriteMc = next;
}

/* The sequencer's load at the pixel where X matches XSCROLL */
VIC2_INLINE void vic2SequencerLoad(Vic2 *v, unsigned k) {
  /* The data fetched for these 8 pixels: X - 4 .. X + 3 of the fetch cycle's X window (VIC2_PIXEL_DELAY) */
  /* Under the vertical border nothing loads: the sequencer runs empty on the last c-data, so an idle line
     below an opened side border keeps the last character's 0-bit colour (border-bm-idle) */
  if (!v->vBorder && (k < 4 ? !v->oldUsed : !v->midUsed)) {
    if (k < 4 ? v->oldG : v->midG) {
      v->shift = k < 4 ? v->gOld : v->gMid;
      v->shiftC = k < 4 ? v->cOld : v->cMid;
    } else {
      v->shift = 0;
    }
    if (k < 4) v->oldUsed = 1;
    else v->midUsed = 1;
    v->mcFlop = 1;
  }
}

/* Whether one of the border unit's X comparators (left 24 or 31, right 344 or 335, with the current CSEL) falls in
   the four pixels from x0, a multiple of 4 as every half's first X is (the cycle tables' X and the wrap are) */
VIC2_INLINE int vic2BorderEdgeIn(const Vic2 *v, uint16_t x0) {
  return (v->reg[0x16] & 0x08) ? x0 == 24 || x0 == 344 : x0 == 28 || x0 == 332;
}

/* The shift register's top four bits as four pixels' byte masks, the leftmost pixel in the lowest byte (computed: a
   table would be one more symbol in the core's memory layout) */
VIC2_INLINE uint32_t vic2NibbleMask(uint32_t s) {
  return (((s >> 7) & 1u) | ((s << 2) & 0x100u) | ((s << 11) & 0x10000u) | ((s << 20) & 0x1000000u)) * 0xFFu;
}

/* The colours of the pixel values 0-3 in a settled mode (ECM 4, BMM 2, MCM 1) with the current c-data: what
   `vic2SequencerPixel` picks once every stage agrees; the invalid modes are black */
VIC2_INLINE uint32_t vic2SettledColour(const Vic2 *v, uint8_t mode, unsigned px) {
  const uint16_t c = v->shiftC;
  const uint8_t colour = (uint8_t)((c >> 8) & 0x0F);
  switch (mode) {
    case 0: return px < 2 ? (v->reg[0x21] & 0x0Fu) : colour;
    case 1: return px < 3 ? (v->reg[0x21 + px] & 0x0Fu) : (colour & 0x07u);
    case 2: return px < 2 ? (c & 0x0Fu) : ((c >> 4) & 0x0Fu);
    case 3: return px == 0 ? (v->reg[0x21] & 0x0Fu) : px == 1 ? ((c >> 4) & 0x0Fu) : px == 2 ? (c & 0x0Fu) : colour;
    case 4: return px < 2 ? (v->reg[0x21 + ((c >> 6) & 3)] & 0x0Fu) : colour;
    default: return 0;
  }
}

/*
 * `n` (1-4) sequencer pixels between two loads in a settled mode: the state moves as n `vic2SequencerStep`s, the
 * result is the pixels' colours, one a byte from the lowest (the bytes past n are not used), and in `*fg` their
 * foreground as byte masks. `shown` 0 (under the main border with no sprite at work): only the state moves.
 */
VIC2_INLINE uint32_t vic2SettledRun(Vic2 *v, unsigned n, uint8_t mode, int shown, uint32_t *fg) {
  const uint8_t pairs = (uint8_t)(v->modeBmmPairs || (v->shiftC & 0x0800));
  if (v->modeMcFetch && pairs) {
    uint32_t word = 0, mask = 0;
    for (unsigned i = 0; i < n; i++) {
      if (v->mcFlop) v->mcBits = (uint8_t)(v->shift >> 6);
      v->mcFlop ^= 1;
      v->shift = (uint8_t)(v->shift << 1);
      if (shown) {
        word |= vic2SettledColour(v, mode, v->mcBits) << (8 * i);
        if (v->mcBits & 2) mask |= 0xFFu << (8 * i);
      }
    }
    *fg = mask;
    return word;
  }
  const uint8_t shift = v->shift;
  v->mcBits = ((shift << (n - 1u)) & 0x80) ? (uint8_t)(pairs ? 2u : 3u) : 0u;
  v->shift = (uint8_t)(shift << n);
  v->mcFlop ^= (uint8_t)(n & 1u);
  if (!shown) return 0;
  const uint32_t mask = vic2NibbleMask(shift);
  const uint32_t zero = vic2SettledColour(v, mode, 0), one = vic2SettledColour(v, mode, 3);
  *fg = mask;
  return (zero * 0x01010101u) ^ (((zero ^ one) * 0x01010101u) & mask);
}

/* The active sprites that do something in the half's pixels x0 .. x0 + 3. The others only wait for an X match
   outside it: their pixel changes nothing (the CPU cannot move a sprite within a half) */
VIC2_INLINE uint8_t vic2SpritesAtWork(const Vic2 *v, uint16_t x0) {
  uint8_t work = 0;
  for (uint32_t left = v->spriteActive; left; left &= left - 1u) {
    const unsigned n = (unsigned)__builtin_ctz(left);
    const Vic2Sprite *s = &v->sprite[n];
    const uint16_t at = (uint16_t)(v->reg[n * 2] | (((v->reg[0x10] >> n) & 1u) << 8));
    if (s->bits || s->pair || !s->armed || (uint16_t)(at - x0) < 4u) work |= (uint8_t)(1u << n);
  }
  return work;
}

/*
 * Fast path: a half with no write to look at, the mode stages settled and no border comparator X in it, so the
 * mode, the colours and both border flip-flops hold for its four pixels. The sequencer's pixels come as words, in
 * one run or two around the XSCROLL load; the sprites are looked at only where one is at work. The half's X
 * values run on without a wrap: every X of the cycle tables and the wrap are multiples of 4.
 */
static __attribute__((noinline)) void vic2RenderSettledHalf(Vic2 *v, const Vic2Cycle *cy, unsigned from, uint8_t *out) {
  const uint16_t x0 = vic2PixelX(v, cy->x, from);
  const uint8_t work = v->spriteActive ? vic2SpritesAtWork(v, x0) : 0;
  const uint8_t mode = vic2StageMode(v);
  const int shown = !v->mainBorder || work;
  const unsigned load = (unsigned)(v->xscrollPipe - x0) & 7u;
  uint32_t word, fg = 0;
  if (load == 0) vic2SequencerLoad(v, from);
  if (load == 0 || load > 3) {
    word = vic2SettledRun(v, 4, mode, shown, &fg);
    /* Under the vertical border: the mode's colour for 0 bits, no foreground (as below) */
    if (shown && v->vBorder) word = vic2SettledColour(v, mode, 0) * 0x01010101u;
  } else {
    const uint32_t first = (1u << (8 * load)) - 1u;
    uint32_t fg2 = 0;
    word = vic2SettledRun(v, load, mode, shown, &fg);
    if (shown && v->vBorder) word = vic2SettledColour(v, mode, 0) * 0x01010101u;
    vic2SequencerLoad(v, from + load);
    uint32_t word2 = vic2SettledRun(v, 4 - load, mode, shown, &fg2);
    if (shown && v->vBorder) word2 = vic2SettledColour(v, mode, 0) * 0x01010101u;
    word = (word & first) | (word2 << (8 * load));
    fg = (fg & first) | (fg2 << (8 * load));
  }
  if (v->vBorder) fg = 0;
  const uint32_t border = (v->reg[0x20] & 0x0Fu) * 0x01010101u;
  const uint8_t fetching = (uint8_t)(v->renderCy->phi1 == VIC2_ACC_P || v->renderCy->phi1 == VIC2_ACC_S || from == 0);
  if (!work) {
    /* No pixel of a sprite: the order of the sprites' updates against the pixels does not show */
    if (from == 0) {
      if (v->spriteMc != v->reg[0x1C]) vic2SpriteMcUpdate(v);
      vic2SpriteFetchStages(v, 7);
    } else if (fetching) {
      vic2SpriteFetchStages(v, 2);
      vic2SpriteFetchStages(v, 3);
    }
    if (v->mainBorder) word = border;
  } else {
    uint32_t drawn = 0;
    const unsigned mcAt = v->hmos ? 6u : 7u;
    for (unsigned i = 0; i < 4; i++) {
      const unsigned g = (from + i + 4u) & 7u;
      if (g == mcAt && v->spriteMc != v->reg[0x1C]) vic2SpriteMcUpdate(v);
      if (fetching) vic2SpriteFetchStages(v, g);
      drawn |= (uint32_t)vic2SpritePixel(v, (uint16_t)(x0 + i), g, 0, work, (uint8_t)(word >> (8 * i)), (uint8_t)((fg >> (8 * i)) & 1u)) << (8 * i);
    }
    word = v->mainBorder ? border : drawn;
  }
  __builtin_memcpy(out, &word, 4);
  if (from == 0 && !v->vBorder && v->midG) v->xscrollPipe = (uint8_t)(v->reg[0x16] & 7);
}

/* Eight pixels: the border unit's X comparators, the sequencer, the colour (VIC-II §3.5) */
VIC2_INLINE void vic2RenderBody(Vic2 *v, const Vic2Cycle *cy, int p, unsigned from) {
  uint8_t *out = v->pixels + (uint32_t)v->row * (uint32_t)(v->cyclesPerLine * 8u) + (uint32_t)(v->phiCycle - 1u) * 8u;
  const int settled = VIC2_FAST && vic2StagesSettled(v);
  if (VIC2_FAST && !p && settled && !vic2BorderEdgeIn(v, vic2PixelX(v, cy->x, from))) {
    vic2RenderSettledHalf(v, cy, from, out + from);
    return;
  }
  for (unsigned k = from; k < from + 4u; k++) {
    /* The pixel's place in the group after a register write: pixels 4-7 of the writing cycle, 0-3 of the next */
    const unsigned g = (k + 4u) & 7u;
    /* $D011 and $D016 reach the border unit and the XSCROLL compare at group pixel 4 */
    const uint8_t d011 = p && g < 4 && VIC2_WRITTEN(v, 0x11) ? v->prev[0x11] : v->reg[0x11];
    const uint8_t d016 = p && g < 4 && VIC2_WRITTEN(v, 0x16) ? v->prev[0x16] : v->reg[0x16];
    const uint16_t left = (d016 & 0x08) ? 24 : 31;
    const uint16_t right = (d016 & 0x08) ? 344 : 335;
    const uint16_t top = (d011 & 0x08) ? 51 : 55;
    const uint16_t bottom = (d011 & 0x08) ? 251 : 247;
    const uint8_t xscroll = v->xscrollPipe;
    const uint16_t x = vic2PixelX(v, cy->x, k);
    if (x == right) v->mainBorder = 1;
    if (x == left) {
      if (v->line == bottom || v->vBorderPending) v->vBorder = 1;
      v->vBorderPending = 0;
      if (v->line == top && (d011 & 0x10)) v->vBorder = 0;
      if (!v->vBorder) v->mainBorder = 0;
    }
    /* The mode stages act before this pixel's load (VICE: a rising MCM restarts the pairs at pixel 7, and a load
       there sets them again) */
    if (!settled) vic2ModeStages(v, g);
    if ((x & 7) == xscroll) vic2SequencerLoad(v, k);
    const uint8_t mode = vic2StageMode(v);
    uint8_t foreground;
    uint8_t pixel = vic2SequencerPixel(v, g, p, mode, &foreground);
    if (v->vBorder) {
      /* The vertical border flip-flop holds the sequencer's data at 0 (VIC-II §3.5): the mode's colour for
         0 bits, which in bitmap mode is the c-data's low nibble (black in idle state), not $D021 (the
         testprogs' border-250) */
      pixel = vic2ZeroBitsPixel(v, g, p, mode);
      foreground = 0;
    }
    if (g == (v->hmos ? 6u : 7u)) vic2SpriteMcUpdate(v);
    vic2SpriteFetchStages(v, g);
    if (v->spriteActive) pixel = vic2SpritePixel(v, x, g, p, 0xFF, pixel, foreground);
    out[k] = v->mainBorder ? vic2Colour(v, 0x20, g, p) : pixel;
    if (g == 7) {
      if (!settled) vic2ModeStages(v, 8u); /* the stages after the group's last pixel */
      /* XSCROLL for the next group's load, latched at the group's end outside the vertical border (VICE
         `draw_graphics8`, read for facts only, D1): a write moves the load from the group after its own */
      /* ... and only while the next group's data comes from a g-access: a write in the side border moves no
         load (VICE updates `xscroll_pipe` with its pipe, in the visible cycles only) */
      if (!v->vBorder && v->midG) v->xscrollPipe = (uint8_t)(v->reg[0x16] & 7);
    }
  }
}

/*
 * A cycle's pixels in two halves: 0-3 while phi1 is out, 4-7 during phi2, after the CPU's access, so a write
 * reaches pixels 4-7 of its own cycle (the testprogs' colour splits). The pipeline's checks are compiled in
 * only while a write's group is being drawn: from pixel 4 of the writing cycle to pixel 3 of the next.
 */
static void vic2RenderFirstHalf(Vic2 *v) {
  if (v->written) vic2RenderBody(v, v->renderCy, 1, 0);
  else vic2RenderBody(v, v->renderCy, 0, 0);
  v->written = 0;
}

static void vic2RenderSecondHalf(Vic2 *v) {
  if (v->written) vic2RenderBody(v, v->renderCy, 1, 4);
  else vic2RenderBody(v, v->renderCy, 0, 4);
  /* DEN also counts when written in phi2 of line $30's last cycle (the testprogs' den01-49-1) */
  if (v->line == 0x30 && (v->reg[0x11] & 0x10)) v->denLatched = 1;
}

/*
 * A sprite's s-access (VIC-II §2.2, §4.1 rule 5): the byte at pointer × 64 + MC into byte `lane` of the
 * shift register (0 = the leftmost), then MC++. A phi2 byte before AEC has stayed low for three cycles is
 * the VIC's internal bus: $FF unless the CPU accesses a VIC register then (VIC-II §2.1).
 */
static inline void vic2SpriteLatchByte(Vic2Sprite *s, uint8_t lane, uint8_t value) {
  const uint8_t shift = (uint8_t)(16 - 8 * lane);
  s->buffer = (s->buffer & ~(0xFFu << shift)) | ((uint32_t)value << shift);
}

/*
 * A sprite's fetch cycles without DMA (the testprogs' sb_sprite_fetch): the VIC still latches what its data
 * lines see into the sprite's bytes, without counting MC: in the p cycle's and the s cycle's phi2 its internal
 * bus (the CPU owns the bus), in the s cycle's phi1 its idle access to $3FFF
 */
static inline void vic2SpriteLatchIdle(Vic2 *v, uint8_t n, uint8_t lane, uint8_t value) {
  vic2SpriteLatchByte(&v->sprite[n], lane, value);
}

static inline uint8_t vic2SpriteByte(Vic2 *v, uint8_t n, uint8_t lane) {
  Vic2Sprite *s = &v->sprite[n];
  const uint8_t value = v->baLowCycles > 3 || lane == 1 ? vic2Fetch((uint16_t)((s->pointer << 6) | s->mc)) : vic2InternalBus();
  const uint8_t shift = (uint8_t)(16 - 8 * lane);
  s->buffer = (s->buffer & ~(0xFFu << shift)) | ((uint32_t)value << shift);
  s->mc = (uint8_t)((s->mc + 1) & 0x3F);
  if (lane == 2 && s->display) {
    s->armed = 1;
    v->spriteActive |= (uint8_t)(1u << n);
  }
  return value;
}

/* The sprite checks of a cycle (VIC-II §4.1): DMA on, the Y-expansion toggle, MC/MCBASE, display on/off */
static inline void vic2SpriteChecks(Vic2 *v, uint16_t flags) {
  const uint8_t enabled = v->reg[0x15];
  const uint8_t yExpand = v->reg[0x17];
  for (uint8_t n = 0; n < 8; n++) {
    const uint8_t bit = (uint8_t)(1u << n);
    Vic2Sprite *s = &v->sprite[n];
    if (flags & VIC2_F_MCBASE) {
      /* Rules 7-8: MCBASE takes MC (MCBASE + 3, or a crunched value) where the flip-flop is set */
      if (s->expFlop) s->mcbase = s->mc;
      if (s->mcbase == 63) s->dma = 0; /* the display stays on until cycle 58 (rule 4) */
    }
    if ((flags & (VIC2_F_SPRITE_DMA1 | VIC2_F_SPRITE_DMA2)) && !s->dma && (enabled & bit) && v->reg[n * 2 + 1] == (uint8_t)v->line) {
      /* Rule 3 */
      s->dma = 1;
      s->mcbase = 0;
      if (yExpand & bit) s->expFlop = 0;
      if (flags & VIC2_F_SPRITE_DMA1) v->spriteDmaStarted |= bit;
    }
    if (flags & VIC2_F_SPRITE_DISPLAY) {
      /* Rule 4 */
      s->mc = s->mcbase;
      if (s->dma && (enabled & bit) && v->reg[n * 2 + 1] == (uint8_t)v->line && !s->display) {
        /* The display switched on arms the X comparator from the next cycle: an X match later in this line
           (X >= $164) starts the sequencer with whatever the sprite's fetch cycles latched at the line's start
           (sb_sprite_fetch: X $163 does not show in the same line, $164 does) */
        s->display = 1;
        v->spriteArmNext |= bit;
      } else if (!s->dma && s->display) {
        /* Rule 4: DMA off turns the display off; the comparator sees it from the next cycle, so after the line
           whose fetch was the last one an X match up to $163 still shows it, from $164 nothing does */
        s->display = 0;
        v->spriteDisarmNext |= bit;
      }
    }
  }
  uint8_t dma = 0;
  uint8_t active = 0;
  for (uint8_t n = 0; n < 8; n++) {
    if (v->sprite[n].dma) dma |= (uint8_t)(1u << n);
    if (v->sprite[n].armed || v->sprite[n].bits) active |= (uint8_t)(1u << n);
  }
  v->spriteDma = dma;
  v->spriteActive = active;
}

/*
 * The light pen latches (VIC-II §5.3) in the cycle after the LP edge: that cycle's X, halved, into $D013
 * (Bauer: a trigger in cycle 20 gives $1E), its line's low 8 bits into $D014, once per frame. So the
 * 6567R8's repeated X $184 shows one trigger earlier, and an edge in cycle 63 of line 310 latches line 311.
 * The HMOS chips latch one less in $D013 (VIC-II §1.4). The last line of the frame takes an edge only in
 * its first cycle (VICE's rule). The testprogs' lp-trigger and split-tests/lightpen.
 */
static void vic2LightPenLatch(Vic2 *v, uint8_t x, uint8_t irq) {
  v->reg[0x13] = x;
  v->reg[0x14] = (uint8_t)v->line;
  v->lpArmed = 0;
  if (irq) {
    v->irqLatch |= 0x08;
    vic2UpdateIrq(v);
  }
}

/* The LP input's level (1 = high), in the current cycle: a falling edge triggers when armed */
static void vic2LightPen(Vic2 *v, uint8_t high) {
  if (!high && v->lpHigh && v->lpArmed) v->lpPending = 1;
  v->lpHigh = high;
}

/* The pending edge, at the start of the cycle after it */
static void vic2LightPenPending(Vic2 *v) {
  if (!v->lpPending) return;
  v->lpPending = 0;
  if (!v->lpArmed || (v->line == v->linesPerFrame - 1u && v->cycle != 1)) return;
  vic2LightPenLatch(v, (uint8_t)((v->table[v->cycle - 1].x >> 1) - v->hmos), (uint8_t)!v->oldLightPen);
}

/* The phi1 half of a cycle: the raster counter, the checks, the phi1 access, BA and 8 pixels */
static inline void vic2Phi1(Vic2 *v) {
  const Vic2Cycle *cy = &v->table[v->cycle - 1];
  v->phiCycle = (uint8_t)v->cycle;
  v->frameCompleted = 0;
  if (v->phi2Sprite != 0xFF) {
    v->sprite[v->phi2Sprite].buffer = v->phi2Buffer;
    v->phi2Sprite = 0xFF;
  }
  if (cy->flags & VIC2_F_LINE_START) {
    if (v->line + 1u >= v->linesPerFrame) {
      v->wrapPending = 1;
      v->row = 0;
      v->frameCompleted = 1;
      v->frames++;
    } else {
      v->line++;
      v->row = v->line;
    }
  } else if (v->wrapPending && v->cycle == 2) {
    /* Line 0 begins one cycle late; VCBASE and VC reset, refresh restarts, badlines need DEN again */
    v->wrapPending = 0;
    v->line = 0;
    v->vcbase = 0;
    v->vc = 0;
    v->refresh = 0xFF;
    v->denLatched = 0;
    /* The light pen re-arms; held low, it triggers again here, and that raises the IRQ on every chip
       (VIC-II §5.3, §13 D5: VICE's model; Bauer re-arms in the vertical blank) */
    v->lpArmed = 1;
    /* (with a fixed X, the same on NMOS and HMOS: $D1 with 63-cycle lines, $D5 otherwise; split-tests/
       lightpen's dumps, VICE's values; the 64-cycle chip's is not settled) */
    if (!v->lpHigh) vic2LightPenLatch(v, v->cyclesPerLine == 63 ? 0xD1 : 0xD5, 1);
  }
  vic2LightPenPending(v);

  /* --- The raster compare: an edge from no match to match latches the interrupt (VIC-II §5.1) */
  const uint8_t match = (uint8_t)(v->line == v->rasterCompare);
  if (match && !v->rasterMatch) {
    v->irqLatch |= 0x01;
    vic2UpdateIrq(v);
  }
  v->rasterMatch = match;

  vic2CheckBadline(v);

  if (cy->flags & VIC2_F_VC_LOAD) {
    v->vc = v->vcbase;
    v->vmli = 0;
    if (v->badline) v->rc = 0;
  }
  if (cy->flags & VIC2_F_RC_UPDATE) {
    if (v->rc == 7) {
      v->vcbase = v->vc;
      if (!v->badline) v->display = 0;
    }
    if (v->display) v->rc = (uint8_t)((v->rc + 1) & 7);
  }

  if (v->expToggleNext) {
    /* Rule 2: the Y-expansion flip-flop toggles where MxYE is set, sampled at the end of cycle 55, so a CPU
       write in that cycle counts and one in 56 does not (the testprogs' spritecrunch2-25..29). A sprite whose
       DMA the check of cycle 55 turned on keeps its reset flip-flop (rule 3 follows rule 2) */
    const uint8_t toggle = (uint8_t)(v->reg[0x17] & ~v->spriteDmaStarted);
    for (uint8_t n = 0; n < 8; n++) if (toggle & (1u << n)) v->sprite[n].expFlop ^= 1;
    v->spriteDmaStarted = 0;
    v->expToggleNext = 0;
  }
  if (v->spriteDisarmNext) {
    for (uint8_t n = 0; n < 8; n++) if (v->spriteDisarmNext & (1u << n)) v->sprite[n].armed = 0;
    v->spriteDisarmNext = 0;
  }
  if (v->spriteArmNext) {
    for (uint8_t n = 0; n < 8; n++) if (v->spriteArmNext & (1u << n)) v->sprite[n].armed = 1;
    v->spriteActive |= v->spriteArmNext;
    v->spriteArmNext = 0;
  }
  if (cy->flags & (VIC2_F_MCBASE | VIC2_F_SPRITE_DMA1 | VIC2_F_SPRITE_DMA2 | VIC2_F_SPRITE_DISPLAY)) vic2SpriteChecks(v, cy->flags);

  /* --- The fetch pipeline moves on; this cycle's access fills gNext/cNext */
  v->gOld = v->gMid;
  v->cOld = v->cMid;
  v->oldUsed = v->midUsed;
  v->gMid = v->gNext;
  v->cMid = v->cNext;
  /* Only a g-access gives the sequencer data: after the others the load point loads 0 and keeps the last
     c-data, so an opened side border shows the last character's 0-bit colour, into the next line's left
     border (the testprogs' border-bm-idle, border-bm-ysh); the load still restarts the multicolour pairs
     (VICE's pipe holds 0 outside its visible cycles, read for facts only, D1: vicii_reg_timing) */
  v->oldG = v->midG;
  v->midG = v->gNextValid;
  v->midUsed = 0;
  v->gNextValid = (uint8_t)(cy->phi1 == VIC2_ACC_G);

  switch (cy->phi1) {
    case VIC2_ACC_G:
      vic2GAccess(v);
      break;
    case VIC2_ACC_R:
      v->lastPhi1 = vic2Fetch((uint16_t)(0x3F00 | v->refresh));
      v->refresh--;
      v->gNext = 0;
      v->cNext = 0;
      break;
    case VIC2_ACC_P:
      v->sprite[cy->sprite].pointer = v->lastPhi1 = vic2Fetch((uint16_t)(((v->reg[0x18] & 0xF0) << 6) | 0x3F8 | cy->sprite));
      v->gNext = 0;
      v->cNext = 0;
      break;
    case VIC2_ACC_S:
      /* The middle byte of a sprite with DMA; without DMA an idle access (VIC-II §2.2) */
      if (v->spriteDma & (1u << cy->sprite)) {
        v->lastPhi1 = vic2SpriteByte(v, cy->sprite, 1);
      } else {
        v->lastPhi1 = vic2Fetch(0x3FFF);
        vic2SpriteLatchIdle(v, cy->sprite, 1, v->lastPhi1);
      }
      v->gNext = 0;
      v->cNext = 0;
      break;
    default:
      /* The idle cycles read $3FFF */
      v->lastPhi1 = vic2Fetch(0x3FFF);
      v->gNext = 0;
      v->cNext = 0;
      break;
  }  /* A badline that began in this cycle ends idle state now, but the g-access saw it only from the next cycle:
     this cycle's c-access stores the first character at VMLI 0 (the testprogs' dmadelay, colorfetchbug) */
  if (v->displayLate) {
    v->displayLate = 0;
    v->display = 1;
  }


  /* --- BA (VIC-II §2.1, §2.7): low through the badline window and the windows of the sprites with DMA */
  const uint8_t ba = (uint8_t)((v->badline && (cy->flags & VIC2_F_BADLINE_BA)) || (cy->spriteBa & v->spriteDma));
  v->baLowCycles = ba ? (uint8_t)(v->baLowCycles < 255 ? v->baLowCycles + 1 : 255) : 0;
  v->ba = ba;

  v->renderCy = cy;
  vic2RenderFirstHalf(v);

  /* The bottom comparison is also made in every other cycle: a match there takes effect at the next point the
     flip-flop is evaluated (the left edge, cycle 63 or 1), so RSEL = 0 written in line 247 after the left edge
     closes the border from line 248 while line 247 keeps its graphics (the testprogs' vborder2-36) */
  const uint16_t bottom = (v->reg[0x11] & 0x08) ? 251 : 247;
  if (v->line == bottom) v->vBorderPending = 1;
  if (cy->flags & VIC2_F_VBORDER) {
    const uint16_t top = (v->reg[0x11] & 0x08) ? 51 : 55;
    if (v->vBorderPending) v->vBorder = 1;
    v->vBorderPending = 0;
    if (v->line == top && (v->reg[0x11] & 0x10)) v->vBorder = 0;
  }
}

/* The phi2 half: a badline's c-access or a sprite's s-access, then the next cycle */
static inline void vic2Phi2(Vic2 *v) {
  const Vic2Cycle *cy = &v->table[v->cycle - 1];
  if (cy->flags & VIC2_F_SPRITE_DMA1) v->expToggleNext = 1;
  if (v->badline && (cy->flags & VIC2_F_C_ACCESS)) vic2CAccess(v);
  if (cy->phi2Sprite != 0xFF) {
    /* The first byte in the p cycle's phi2, the last in the s cycle's (VIC-II §2.2). The byte is latched at
       the end of phi2, so the cycle's pixels 4-7 (drawn after this) still see the buffer without it: an X
       match there loads the previous bytes (spritegap) */
    Vic2Sprite *s = &v->sprite[cy->phi2Sprite];
    const uint32_t before = s->buffer;
    if (v->spriteDma & (1u << cy->phi2Sprite)) vic2SpriteByte(v, cy->phi2Sprite, cy->phi1 == VIC2_ACC_P ? 0 : 2);
    else vic2SpriteLatchIdle(v, cy->phi2Sprite, cy->phi1 == VIC2_ACC_P ? 0 : 2, vic2InternalBus());
    v->phi2Sprite = cy->phi2Sprite;
    v->phi2Buffer = s->buffer;
    s->buffer = before;
  }
  v->cycle = (uint16_t)(v->cycle >= v->cyclesPerLine ? 1 : v->cycle + 1);
}

/* --- The registers (VIC-II §9): 64, repeating every 64 bytes; unused bits read 1. `vic2Peek` is what a read
       returns, without its side effect (the debugger's VIC-II panel); `vic2Read` is the CPU's read */
static uint8_t vic2Peek(const Vic2 *v, uint8_t reg) {
  reg &= 0x3F;
  switch (reg) {
    case 0x11: return (uint8_t)((v->reg[0x11] & 0x7F) | ((v->line & 0x100) >> 1));
    case 0x12: return (uint8_t)v->line;
    case 0x16: return (uint8_t)(v->reg[0x16] | 0xC0);
    case 0x18: return (uint8_t)(v->reg[0x18] | 0x01);
    case 0x19: return (uint8_t)(v->irqLatch | 0x70 | (v->irq ? 0x80 : 0));
    case 0x1A: return (uint8_t)(v->reg[0x1A] | 0xF0);
    default:
      if (reg >= 0x20 && reg <= 0x2E) return (uint8_t)(v->reg[reg] | 0xF0);
      if (reg >= 0x2F) return 0xFF;
      return v->reg[reg];
  }
}

static uint8_t vic2Read(Vic2 *v, uint8_t reg) {
  reg &= 0x3F;
  const uint8_t value = vic2Peek(v, reg);
  /* The collision latches clear on read (VIC-II §4.3) */
  if (reg == 0x1E || reg == 0x1F) v->reg[reg] = 0;
  return value;
}

static void vic2Write(Vic2 *v, uint8_t reg, uint8_t value) {
  reg &= 0x3F;
  if (reg < 0x2F && !VIC2_WRITTEN(v, reg)) {
    v->prev[reg] = v->reg[reg];
    v->written |= (uint64_t)1 << reg;
  }
  switch (reg) {
    case 0x11:
      v->reg[0x11] = value;
      v->rasterCompare = (uint16_t)((v->rasterCompare & 0xFF) | ((value & 0x80) << 1));
      break;
    case 0x12:
      v->rasterCompare = (uint16_t)((v->rasterCompare & 0x100) | value);
      break;
    case 0x19:
      v->irqLatch &= (uint8_t)~(value & 0x0F);
      vic2UpdateIrq(v);
      break;
    case 0x1A:
      v->reg[0x1A] = (uint8_t)(value & 0x0F);
      vic2UpdateIrq(v);
      break;
    case 0x17: {
      /* MxYE: a cleared bit sets the expansion flip-flop (rule 1); cleared in cycle 15 while the flip-flop
         was reset, it crunches the sprite: MC takes a mix of MC and MCBASE (VIC-II §4.2, Åkesson) */
      const uint8_t cleared = (uint8_t)(v->reg[0x17] & ~value);
      for (uint8_t n = 0; n < 8; n++) {
        Vic2Sprite *s = &v->sprite[n];
        if (!(cleared & (1u << n)) || s->expFlop) continue;
        if (v->table[v->phiCycle - 1].flags & VIC2_F_CRUNCH) {
          s->mc = (uint8_t)(((s->mc | s->mcbase) & 0x15) | ((s->mc & s->mcbase) & 0x2A));
        }
        s->expFlop = 1;
      }
      v->reg[0x17] = value;
      break;
    }
    case 0x13:
    case 0x14:
    case 0x1E:
    case 0x1F:
      break; /* not writable: the light pen and the collision latches */
    default:
      if (reg < 0x2F) v->reg[reg] = value;
      break;
  }
}
