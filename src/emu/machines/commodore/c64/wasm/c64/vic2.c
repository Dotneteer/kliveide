/*
 * The VIC-II (`dev/plans/commodore/C64.md` §4), shared with the C128's VIC-IIe.
 *
 * Klive's own code, written from the research pack (`dev/research/commodore/C64_VIC_II.md`, cited as
 * VIC-II §n). Included into the machine's translation unit after the machine defines:
 *   - `vic2Fetch(addr14)`: a byte of the VIC's 16K window (the machine applies the bank and the
 *     character ROM, VIC-II §8);
 *   - `vic2ColorNibble(index)`: colour RAM at a matrix index.
 *
 * The model: the raster counter and its interrupt, badlines with BA, the c- and g-accesses on the real
 * cycle table (`vic2-cycles.gen.c`), VC/VCBASE/RC/VMLI, idle and display state, every graphics mode,
 * XSCROLL, the border unit, and the sprites (VIC-II §4): p- and s-accesses, their BA windows, DMA and
 * display, MC/MCBASE and the Y-expansion flip-flop (with crunching), X expansion, multicolour, priority and
 * both collision latches with their interrupts. Each cycle renders 8 pixels (colour indices) into the
 * frame buffer. Not yet modelled (Phase 4's later slices, C64.md §4): the light pen, the register-write
 * pipelines and per-revision delays (a write takes effect at once), the AEC prefetch's CPU-bus colour, and
 * the exact pixel delays of graphics and border (the display window and the sprites are placed by the
 * comparators' X values).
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

/* --- The chips (VIC-II §1); Phase 3 runs the PAL 6569 */
#define VIC2_6569 0
#define VIC2_6567R8 1
#define VIC2_6567R56A 2

/* --- One sprite's state (VIC-II §4.1) */
typedef struct Vic2Sprite {
  uint8_t dma;      /* the sprite's DMA is on */
  uint8_t display;  /* the sprite's display is on */
  uint8_t mc;       /* the 6-bit data counter */
  uint8_t mcbase;   /* the 6-bit counter MC is loaded from in cycle 58 */
  uint8_t expFlop;  /* the Y-expansion flip-flop: set means MCBASE advances in cycle 16 */
  uint8_t pointer;  /* the last p-access */
  uint32_t data;    /* the 24-bit shift register (bits 23-0); the s-accesses write its bytes */
  uint8_t armed;    /* a line was fetched while the display was on: the next X match starts the sequencer */
  uint8_t bits;     /* the bits still to shift out since the X match; 0 = the sequencer is stopped */
  uint8_t sub;      /* pixels the current bit (pair) has been shown */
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
  uint8_t shift;
  uint16_t shiftC;
  uint8_t mcFlop;     /* which pixel of a multicolour pair */
  uint8_t mcBits;     /* the current multicolour pair */

  /* --- The border unit (VIC-II §3.5) */
  uint8_t mainBorder;
  uint8_t vBorder;

  /* --- The sprites (VIC-II §4) */
  Vic2Sprite sprite[8];
  uint8_t spriteDma;      /* the sprites with DMA on, bit n = sprite n */
  uint8_t spriteActive;   /* the sprites with display on or bits still shifting: the renderer's work list */
  uint8_t phiCycle;       /* the cycle being executed (`cycle` already names the next one in the CPU's phi2) */

  uint8_t frameCompleted;
  uint32_t frames;
  uint8_t *pixels; /* cyclesPerLine * 8 per row, linesPerFrame rows */
} Vic2;

static void vic2Reset(Vic2 *v, uint8_t chip, uint8_t *pixels) {
  uint8_t *bytes = (uint8_t *)v;
  for (unsigned i = 0; i < sizeof(Vic2); i++) bytes[i] = 0;
  switch (chip) {
    case VIC2_6567R8:
      v->table = vic2CyclesNtsc;
      v->cyclesPerLine = 65;
      v->linesPerFrame = 263;
      v->xWrap = 0x200;
      break;
    case VIC2_6567R56A:
      v->table = vic2CyclesNtscOld;
      v->cyclesPerLine = 64;
      v->linesPerFrame = 262;
      v->xWrap = 0x200;
      break;
    default:
      v->table = vic2CyclesPal;
      v->cyclesPerLine = 63;
      v->linesPerFrame = 312;
      v->xWrap = 0x1F8;
      break;
  }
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

static inline uint8_t vic2Mode(const Vic2 *v) {
  return (uint8_t)(((v->reg[0x11] & 0x60) >> 4) | ((v->reg[0x16] & 0x10) >> 4)); /* ECM BMM MCM */
}

/*
 * One pixel of the graphics sequencer: a colour index, and in `*foreground` whether the pixel is foreground
 * (VIC-II §4.3: a set bit in the hires modes, %10 and %11 in the multicolour ones), which sprite priority
 * and the sprite-background collision read
 */
static inline uint8_t vic2SequencerPixel(Vic2 *v, uint8_t *foreground) {
  const uint8_t mode = vic2Mode(v);
  const uint16_t c = v->shiftC;
  const uint8_t colour = (uint8_t)((c >> 8) & 0x0F);
  const uint8_t multicolour = (mode == 3) || ((mode & 1) && (colour & 0x08));
  uint8_t bits;
  if (multicolour) {
    if (v->mcFlop == 0) {
      v->mcBits = (uint8_t)(v->shift >> 6);
      v->shift = (uint8_t)(v->shift << 2);
    }
    v->mcFlop ^= 1;
    bits = v->mcBits;
  } else {
    bits = (uint8_t)(v->shift >> 7);
    v->shift = (uint8_t)(v->shift << 1);
    v->mcFlop ^= 1;
  }
  *foreground = multicolour ? (uint8_t)(bits >> 1) : bits;
  switch (mode) {
    case 0: /* standard text */
      return bits ? colour : (uint8_t)(v->reg[0x21] & 0x0F);
    case 1: /* multicolour text */
      if (!multicolour) return bits ? (uint8_t)(colour & 0x07) : (uint8_t)(v->reg[0x21] & 0x0F);
      switch (bits) {
        case 0: return (uint8_t)(v->reg[0x21] & 0x0F);
        case 1: return (uint8_t)(v->reg[0x22] & 0x0F);
        case 2: return (uint8_t)(v->reg[0x23] & 0x0F);
        default: return (uint8_t)(colour & 0x07);
      }
    case 2: /* standard bitmap */
      return bits ? (uint8_t)((c >> 4) & 0x0F) : (uint8_t)(c & 0x0F);
    case 3: /* multicolour bitmap */
      switch (bits) {
        case 0: return (uint8_t)(v->reg[0x21] & 0x0F);
        case 1: return (uint8_t)((c >> 4) & 0x0F);
        case 2: return (uint8_t)(c & 0x0F);
        default: return colour;
      }
    case 4: /* ECM text */
      return bits ? colour : (uint8_t)(v->reg[0x21 + ((c >> 6) & 3)] & 0x0F);
    default: /* the invalid modes: black (VIC-II §3.3) */
      return 0;
  }
}

/* The badline condition (VIC-II §2.6), evaluated at the start of every cycle */
static inline void vic2CheckBadline(Vic2 *v) {
  if (v->line == 0x30 && (v->reg[0x11] & 0x10)) v->denLatched = 1;
  v->badline = (uint8_t)(v->denLatched && v->line >= 0x30 && v->line <= 0xF7 && (v->line & 7) == (v->reg[0x11] & 7));
  if (v->badline) v->display = 1;
}

/* The g-access (VIC-II §3.3) */
static inline void vic2GAccess(Vic2 *v) {
  const uint8_t ecm = (uint8_t)(v->reg[0x11] & 0x40);
  const uint8_t bmm = (uint8_t)(v->reg[0x11] & 0x20);
  uint16_t address;
  if (v->display) {
    const uint16_t c = v->matrix[v->vmli];
    if (bmm) {
      address = (uint16_t)(((v->reg[0x18] & 0x08) << 10) | (v->vc << 3) | v->rc);
    } else {
      const uint8_t ch = ecm ? (uint8_t)(c & 0x3F) : (uint8_t)c;
      address = (uint16_t)(((v->reg[0x18] & 0x0E) << 10) | (ch << 3) | v->rc);
    }
    if (ecm) address &= 0x39FF;
    v->cNext = c;
    v->vc = (uint16_t)((v->vc + 1) & 0x3FF);
    v->vmli = (uint8_t)((v->vmli + 1) & 0x3F);
  } else {
    address = ecm ? 0x39FF : 0x3FFF;
    v->cNext = 0;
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
    /* AEC still high: the VIC's data lines read $FF (VIC-II §2.1); the colour is Phase 4's */
    c = (uint16_t)(0xFF | (vic2ColorNibble(v->vc) << 8));
  }
  if (v->vmli < 40) v->matrix[v->vmli] = c;
}

/* The X of a cycle's pixel `k`: the comparators' coordinate (Phase 3 places pixels by it) */
static inline uint16_t vic2PixelX(const Vic2 *v, uint16_t x, unsigned k) {
  uint16_t px = (uint16_t)(x + 4u + k);
  if (px >= v->xWrap) px = (uint16_t)(px - v->xWrap);
  return px;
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
 * fetched with the display on (so the line fetched before DMA ends in cycle 16 is still shown: 21 lines),
 * then shifts one bit per pixel (a pair in multicolour), each kept two pixels with X expansion.
 * Sprite 0 has the highest priority; MxDP puts a sprite behind the foreground. Both collisions are detected
 * here, also under the border; the border itself is applied by the caller.
 */
static inline uint8_t vic2SpritePixel(Vic2 *v, uint16_t x, uint8_t graphics, uint8_t foreground) {
  uint8_t shown = 0;     /* the sprites with a non-transparent pixel here */
  uint8_t colour = 0;
  uint8_t winner = 0xFF;
  for (uint8_t n = 0; n < 8; n++) {
    const uint8_t bit = (uint8_t)(1u << n);
    if (!(v->spriteActive & bit)) continue;
    Vic2Sprite *s = &v->sprite[n];
    if (s->armed && x == (uint16_t)(v->reg[n * 2] | ((v->reg[0x10] & bit) ? 0x100 : 0))) {
      s->armed = 0;
      s->bits = 24;
      s->sub = 0;
    }
    if (!s->bits) {
      if (!s->armed) v->spriteActive &= (uint8_t)~bit;
      continue;
    }
    const uint8_t multicolour = (uint8_t)(v->reg[0x1C] & bit);
    uint8_t c;
    if (multicolour) {
      switch ((s->data >> 22) & 3) {
        case 1: c = (uint8_t)(v->reg[0x25] & 0x0F); break;
        case 2: c = (uint8_t)(v->reg[0x27 + n] & 0x0F); break;
        case 3: c = (uint8_t)(v->reg[0x26] & 0x0F); break;
        default: c = 0xFF; break;
      }
    } else {
      c = (s->data & 0x800000) ? (uint8_t)(v->reg[0x27 + n] & 0x0F) : 0xFF;
    }
    if (c != 0xFF) {
      shown |= bit;
      if (winner == 0xFF) {
        winner = n;
        colour = c;
      }
    }
    /* --- Advance: a bit (pair) lasts 1 or 2 pixels, doubled by X expansion */
    const uint8_t width = (uint8_t)((multicolour ? 2 : 1) << ((v->reg[0x1D] & bit) ? 1 : 0));
    if (++s->sub >= width) {
      const uint8_t step = multicolour ? 2 : 1;
      s->sub = 0;
      s->data = (s->data << step) & 0xFFFFFF;
      s->bits = (uint8_t)(s->bits > step ? s->bits - step : 0);
    }
  }
  if (!shown) return graphics;
  if (shown & (shown - 1)) vic2Collide(v, 0x1E, shown, 0x04);
  if (foreground) vic2Collide(v, 0x1F, shown, 0x02);
  if (foreground && (v->reg[0x1B] & (1u << winner))) return graphics;
  return colour;
}

/* Eight pixels: the border unit's X comparators, the sequencer, the colour (VIC-II §3.5) */
static inline void vic2Render(Vic2 *v, const Vic2Cycle *cy) {
  const uint8_t csel = (uint8_t)(v->reg[0x16] & 0x08);
  const uint8_t rsel = (uint8_t)(v->reg[0x11] & 0x08);
  const uint16_t left = csel ? 24 : 31;
  const uint16_t right = csel ? 344 : 335;
  const uint16_t top = rsel ? 51 : 55;
  const uint16_t bottom = rsel ? 251 : 247;
  const uint8_t xscroll = (uint8_t)(v->reg[0x16] & 7);
  uint8_t *out = v->pixels + (uint32_t)v->row * (uint32_t)(v->cyclesPerLine * 8u) + (uint32_t)(v->cycle - 1u) * 8u;
  for (unsigned k = 0; k < 8; k++) {
    const uint16_t x = vic2PixelX(v, cy->x, k);
    if ((x & 7) == xscroll) {
      v->shift = v->gNext;
      v->shiftC = v->cNext;
      v->mcFlop = 0;
    }
    if (x == right) v->mainBorder = 1;
    if (x == left) {
      if (v->line == bottom) v->vBorder = 1;
      if (v->line == top && (v->reg[0x11] & 0x10)) v->vBorder = 0;
      if (!v->vBorder) v->mainBorder = 0;
    }
    uint8_t foreground;
    uint8_t pixel = vic2SequencerPixel(v, &foreground);
    if (v->vBorder) {
      /* The vertical border flip-flop replaces the sequencer's output with the background (VIC-II §3.5) */
      pixel = (uint8_t)(v->reg[0x21] & 0x0F);
      foreground = 0;
    }
    if (v->spriteActive) pixel = vic2SpritePixel(v, x, pixel, foreground);
    out[k] = v->mainBorder ? (uint8_t)(v->reg[0x20] & 0x0F) : pixel;
  }
}

/*
 * A sprite's s-access (VIC-II §2.2, §4.1 rule 5): the byte at pointer × 64 + MC into byte `lane` of the
 * shift register (0 = the leftmost), then MC++. Before AEC has stayed low for three cycles the VIC's data
 * lines read $FF (VIC-II §2.1; the CPU's bus value there is a later slice's).
 */
static inline uint8_t vic2SpriteByte(Vic2 *v, uint8_t n, uint8_t lane) {
  Vic2Sprite *s = &v->sprite[n];
  const uint8_t value = v->baLowCycles > 3 || lane == 1 ? vic2Fetch((uint16_t)((s->pointer << 6) | s->mc)) : 0xFF;
  const uint8_t shift = (uint8_t)(16 - 8 * lane);
  s->data = (s->data & ~(0xFFu << shift)) | ((uint32_t)value << shift);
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
      if (s->mcbase == 63) {
        s->dma = 0;
        s->display = 0;
      }
    }
    if ((flags & VIC2_F_SPRITE_DMA1) && (yExpand & bit)) s->expFlop ^= 1; /* rule 2 */
    if ((flags & (VIC2_F_SPRITE_DMA1 | VIC2_F_SPRITE_DMA2)) && !s->dma && (enabled & bit) && v->reg[n * 2 + 1] == (uint8_t)v->line) {
      /* Rule 3 */
      s->dma = 1;
      s->mcbase = 0;
      if (yExpand & bit) s->expFlop = 0;
    }
    if (flags & VIC2_F_SPRITE_DISPLAY) {
      /* Rule 4 */
      s->mc = s->mcbase;
      if (s->dma && v->reg[n * 2 + 1] == (uint8_t)v->line) s->display = 1;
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

/* The phi1 half of a cycle: the raster counter, the checks, the phi1 access, BA and 8 pixels */
static inline void vic2Phi1(Vic2 *v) {
  const Vic2Cycle *cy = &v->table[v->cycle - 1];
  v->phiCycle = (uint8_t)v->cycle;
  v->frameCompleted = 0;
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
  }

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

  if (cy->flags & (VIC2_F_MCBASE | VIC2_F_SPRITE_DMA1 | VIC2_F_SPRITE_DMA2 | VIC2_F_SPRITE_DISPLAY)) vic2SpriteChecks(v, cy->flags);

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
  }

  /* --- BA (VIC-II §2.1, §2.7): low through the badline window and the windows of the sprites with DMA */
  const uint8_t ba = (uint8_t)((v->badline && (cy->flags & VIC2_F_BADLINE_BA)) || (cy->spriteBa & v->spriteDma));
  v->baLowCycles = ba ? (uint8_t)(v->baLowCycles < 255 ? v->baLowCycles + 1 : 255) : 0;
  v->ba = ba;

  vic2Render(v, cy);

  if (cy->flags & VIC2_F_VBORDER) {
    const uint16_t top = (v->reg[0x11] & 0x08) ? 51 : 55;
    const uint16_t bottom = (v->reg[0x11] & 0x08) ? 251 : 247;
    if (v->line == bottom) v->vBorder = 1;
    if (v->line == top && (v->reg[0x11] & 0x10)) v->vBorder = 0;
  }
}

/* The phi2 half: a badline's c-access or a sprite's s-access, then the next cycle */
static inline void vic2Phi2(Vic2 *v) {
  const Vic2Cycle *cy = &v->table[v->cycle - 1];
  if (v->badline && (cy->flags & VIC2_F_C_ACCESS)) vic2CAccess(v);
  if (cy->phi2Sprite != 0xFF && (v->spriteDma & (1u << cy->phi2Sprite))) {
    /* The first byte in the p cycle's phi2, the last in the s cycle's (VIC-II §2.2) */
    vic2SpriteByte(v, cy->phi2Sprite, cy->phi1 == VIC2_ACC_P ? 0 : 2);
  }
  v->cycle = (uint16_t)(v->cycle >= v->cyclesPerLine ? 1 : v->cycle + 1);
}

/* --- The registers (VIC-II §9): 64, repeating every 64 bytes; unused bits read 1 */
static uint8_t vic2Read(Vic2 *v, uint8_t reg) {
  reg &= 0x3F;
  switch (reg) {
    case 0x11: return (uint8_t)((v->reg[0x11] & 0x7F) | ((v->line & 0x100) >> 1));
    case 0x12: return (uint8_t)v->line;
    case 0x16: return (uint8_t)(v->reg[0x16] | 0xC0);
    case 0x18: return (uint8_t)(v->reg[0x18] | 0x01);
    case 0x19: return (uint8_t)(v->irqLatch | 0x70 | (v->irq ? 0x80 : 0));
    case 0x1A: return (uint8_t)(v->reg[0x1A] | 0xF0);
    case 0x1E:
    case 0x1F: {
      /* The collision latches clear on read (VIC-II §4.3) */
      const uint8_t value = v->reg[reg];
      v->reg[reg] = 0;
      return value;
    }
    default:
      if (reg >= 0x20 && reg <= 0x2E) return (uint8_t)(v->reg[reg] | 0xF0);
      if (reg >= 0x2F) return 0xFF;
      return v->reg[reg];
  }
}

static void vic2Write(Vic2 *v, uint8_t reg, uint8_t value) {
  reg &= 0x3F;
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
    case 0x1E:
    case 0x1F:
      break; /* not writable */
    default:
      if (reg < 0x2F) v->reg[reg] = value;
      break;
  }
}
