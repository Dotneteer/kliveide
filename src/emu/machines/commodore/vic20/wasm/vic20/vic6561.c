/*
 * The VIC, MOS 6560 (NTSC) and 6561 (PAL): the picture and the light pen (`dev/plans/commodore/VIC20.md` §3, steps 9c and
 * 9e). Klive's own code, written from `dev/research/commodore/VIC20.md` §2 (cited as VIC20 §n). Part of `vic20.c`'s
 * translation unit.
 *
 * One call of `vic6561Phi1` is the VIC's half of one cycle (VIC20 §2.2): one fetch, and 4 dots out. A character
 * takes two cycles: the matrix fetch reads its code, and with it the 4-bit colour, the character fetch its pattern.
 * The VIC never stalls the CPU.
 *
 * Everything in a line hangs on the horizontal counter, `h`; when a register is looked at is in `../README.md`, "When a
 * register is looked at", with where each fact comes from: real machines' dumps, or xvic run as an oracle. The sound
 * is `vic20-audio.c`'s, the paddles' measurement `vic20-input.c`'s.
 */

#define VIC6561_NTSC 0u   /* 6560: 65 cycles by 261 lines, 262.5 a field with interlace */
#define VIC6561_PAL 1u    /* 6561: 71 cycles by 312 lines (VIC20 §1.3) */
#define VIC6561_MAX_CYCLES 71u
#define VIC6561_MAX_LINES 312u
#define VIC6561_DOTS 4u   /* dots a cycle */

/* Two bits a dot, the colour's source: 0 background, 1 border, 2 the character's colour, 3 auxiliary */
#define VIC6561_BORDER 0x55u
static const uint8_t vic6561Hires[16] = {
    0x00, 0x02, 0x08, 0x0A, 0x20, 0x22, 0x28, 0x2A, 0x80, 0x82, 0x88, 0x8A, 0xA0, 0xA2, 0xA8, 0xAA};

/* The window's state: waiting for `$9001`'s line, open, open and its lines counted (from the first line that `$9000`
   started), in line 0 after a field it did not end in, and closed for this field */
#define VIC6561_WINDOW_WAITS 0u
#define VIC6561_WINDOW_CLOSED 1u
#define VIC6561_WINDOW_OPEN 2u
#define VIC6561_WINDOW_RUNS 3u
#define VIC6561_WINDOW_SPILLS 4u
/* Cycles from the one where `$9000` equals the horizontal counter to the line's first matrix fetch */
#define VIC6561_FETCH_DELAY 4u
#define VIC6561_MAX_COLUMNS 32u
/* The horizontal counter never gets here */
#define VIC6561_NO_PEN 0xFFu
/* Cycles a light pen that saw the beam holds its line low. No source gives it; the latch does not depend on it */
#define VIC6561_PEN_PULSE 8u

typedef struct Vic6561 {
  uint8_t reg[16];
  uint8_t pot[2];             /* POT X and Y as last measured (`vic20-input.c`) */
  uint8_t chip;
  uint8_t cyclesPerLine;
  /* --- The horizontal counter, which `$9000` is compared with, and where it stands when the raster register steps and
     when a field ends in the middle of a line */
  uint8_t h, hStep, hHalf;
  uint16_t line;              /* the raster register: $9004 and $9003 bit 7 */
  uint16_t row;               /* the frame buffer's row */
  uint16_t windowLine;        /* the line `$9001` is compared with: it steps at the horizontal counter's 1 on both chips */
  uint8_t halfField;          /* this field started in the middle of a line (NTSC) */
  uint8_t fieldStarted;       /* the last cycle was a vertical reset */
  uint32_t frames;
  uint8_t frameCompleted;     /* set by the cycle that starts a frame */
  /* --- The window */
  uint8_t window;             /* VIC6561_WINDOW_* */
  uint8_t columns;            /* `$9002`'s and `$9003`'s counts as taken at the line's and the field's start */
  uint8_t rows;
  uint8_t charLine;           /* the line inside the row */
  uint16_t rowStart;          /* the matrix offset of the row's first character, in half characters (rounded up) */
  uint16_t rowNext;           /* the next row's, taken by the fetches of a row's last line */
  uint8_t startIn;            /* cycles until the line's first fetch, 0: none due */
  uint8_t started;            /* `$9000` started this line: it does so once */
  uint8_t fetching;           /* this line's fetches are running */
  uint8_t fetches;            /* those done: even ones read the matrix, odd ones the character */
  uint8_t code, codeColor;
  /* --- The dots: the character fetched last, four dots a cycle, and the four sent before them */
  uint8_t pattern, color, dotsLeft;
  uint8_t dots, dotsColor, dotsHires;
  uint8_t reverse;            /* `$900F` bit 3 as the dots see it: two dots behind the colours */
  /* --- The light pen */
  uint8_t penLow, penTaken, penLate, penX, penY;
  /* --- A pen held at a dot of the frame buffer sees the beam pass: the horizontal counter there, VIC6561_NO_PEN without
     one, the row, the dot's half of the cycle, and the cycles its line stays low */
  uint8_t penSpotH, penSpotHalf, penSees;
  uint16_t penSpotRow;
  /* --- The bus the VIC shares with the internal memory: the last byte on it (VIC20 §2.2) */
  uint8_t bus;
  uint8_t *pixels;            /* one colour index a dot, every cycle of every row */
} Vic6561;

/* The machine's memory as the VIC sees it (`vic20-memory.c`), and its colour RAM */
static inline uint8_t vic20VicFetch(uint16_t address);
static inline uint8_t vic20VicColor(uint16_t address);

static void vic6561Reset(Vic6561 *v, uint8_t chip, uint8_t *pixels) {
  const uint8_t ntsc = chip == VIC6561_NTSC;
  /* --- Byte by byte: the core has no `memset`, which a struct this size would call */
  for (uint32_t i = 0; i < sizeof(Vic6561); i++) ((volatile uint8_t *)v)[i] = 0;
  v->chip = chip;
  v->cyclesPerLine = ntsc ? 65u : 71u;
  v->hStep = ntsc ? 28u : 0u;
  v->hHalf = 61u;
  v->h = v->cyclesPerLine - 1u;
  v->bus = 0xFF;
  v->dots = VIC6561_BORDER;
  v->pixels = pixels;
  v->penSpotH = VIC6561_NO_PEN;
}

/* The cycle in the raster register's line, from 0 where the register steps (VIC20 §2.3) */
static inline uint8_t vic6561LineCycle(const Vic6561 *v) {
  return (uint8_t)(v->h >= v->hStep ? v->h - v->hStep : v->h + v->cyclesPerLine - v->hStep);
}

/* The line inside a character: with 8 lines a character the counter's upper bit is not used */
static inline uint8_t vic6561CharLine(const Vic6561 *v) { return v->charLine & ((v->reg[3] & 1u) ? 15u : 7u); }
static inline uint8_t vic6561OnLastCharLine(const Vic6561 *v) {
  return vic6561CharLine(v) == ((v->reg[3] & 1u) ? 15u : 7u);
}
static inline uint16_t vic6561LastLine(const Vic6561 *v) {
  return v->chip == VIC6561_PAL ? 311u : ((v->reg[0] & 0x80u) ? 262u : 261u);
}

static inline void vic6561StartField(Vic6561 *v, uint8_t halfField) {
  v->line = 0;
  v->halfField = halfField;
  v->fieldStarted = 1;
  v->penTaken = 0;
  /* --- A window still open repeats its row's first line in line 0, and closes after it (VIC20 §2.3) */
  v->window = v->window >= VIC6561_WINDOW_RUNS ? VIC6561_WINDOW_SPILLS : VIC6561_WINDOW_WAITS;
  v->charLine = 0;
  if (v->window == VIC6561_WINDOW_WAITS) v->rowStart = v->rowNext = 0;
  v->frames++;
  v->frameCompleted = 1;
}

/* Four dots. A character's first dot comes 11 dots after the start of its matrix fetch's cycle, so three of the four
   belong to the four before. The colour registers act on the dot sent, not on the fetch */
static inline void vic6561Dots(Vic6561 *v) {
  const uint32_t column = v->h >= VIC6561_FETCH_DELAY ? v->h - VIC6561_FETCH_DELAY : v->h + v->cyclesPerLine - VIC6561_FETCH_DELAY;
  uint8_t *out = v->pixels + ((uint32_t)v->row * v->cyclesPerLine + column) * VIC6561_DOTS;
  const uint8_t border = (uint8_t)(v->reg[0xF] & 7u);
  const uint8_t reverseBefore = v->reverse;
  v->reverse = (v->reg[0xF] & 0x08u) ? 0u : 0xAAu;
  if (v->dots == VIC6561_BORDER && !v->dotsHires && !v->dotsLeft) {
    out[0] = out[1] = out[2] = out[3] = border;
    return;
  }
  uint8_t inks[4] = {(uint8_t)(v->reg[0xF] >> 4), border, v->dotsColor, (uint8_t)(v->reg[0xE] >> 4)};
  uint8_t dots = v->dotsHires ? (uint8_t)(v->dots ^ ((reverseBefore & 0xFCu) | (v->reverse & 0x03u))) : v->dots;
  out[0] = inks[(dots >> 4) & 3u];
  out[1] = inks[(dots >> 2) & 3u];
  out[2] = inks[dots & 3u];
  if (v->dotsLeft) {
    const uint8_t four = v->pattern >> 4;
    v->dotsColor = v->color & 7u;
    v->dotsHires = !(v->color & 8u);
    v->dots = v->dotsHires ? vic6561Hires[four] : (uint8_t)(((four >> 2) * 0x50u) | ((four & 3u) * 0x05u));
    v->pattern = (uint8_t)(v->pattern << 4);
    v->dotsLeft--;
  } else {
    v->dots = VIC6561_BORDER;
    v->dotsHires = 0;
  }
  inks[2] = v->dotsColor;
  dots = v->dotsHires ? (uint8_t)(v->dots ^ v->reverse) : v->dots;
  out[3] = inks[dots >> 6];
}

/* The raster register's step, and the vertical reset */
static inline void vic6561StepLine(Vic6561 *v) {
  if (v->chip == VIC6561_PAL) {
    if (++v->line >= 312u) vic6561StartField(v, 0);
  } else if (++v->line > 262u) {
    vic6561StartField(v, 0);
  }
}

static inline void vic6561PenLatch(Vic6561 *v, uint8_t bit0) {
  const uint32_t x = v->h + 1u == v->cyclesPerLine ? 0u : v->h + 1u;
  v->penX = (uint8_t)(x * 2u + bit0);
  v->penY = (uint8_t)(v->line >> 1);
}

/*
 * The light pen (VIC20 §2.6): the first cycle of a field in which its line is low latches the beam, in half cycles and
 * line pairs. Nothing latches from cycle 2 of the last line to the vertical reset. A line still low then latches in the
 * cycle after it, but the registers change a cycle later, and bit 0 of `$9006` one more. A line that a VIA pulls falls at
 * a cycle's end; a pen on the screen sees its dot inside the cycle, so one in the second half latches a half cycle more
 */
static inline void vic6561Pen(Vic6561 *v) {
  uint8_t half = 0;
  if (v->penSees) v->penSees--;
  if (v->h == v->penSpotH && v->row == v->penSpotRow) {
    half = v->penSpotHalf;
    v->penSees = VIC6561_PEN_PULSE;
  }
  if (v->penLate) {
    if (--v->penLate) vic6561PenLatch(v, 0);
    else v->penX |= 1u;
  }
  if (v->frameCompleted) return;
  const uint8_t afterReset = v->fieldStarted;
  v->fieldStarted = 0;
  if (!(v->penLow | v->penSees) || v->penTaken) return;
  if (v->line >= vic6561LastLine(v) && vic6561LineCycle(v) >= 2u) return;
  v->penTaken = 1;
  if (afterReset) v->penLate = 2;
  else {
    vic6561PenLatch(v, 1);
    if (half && !v->penLow) v->penX = (uint8_t)(v->penX + 1u == v->cyclesPerLine * 2u ? 0u : v->penX + 1u);
  }
}

/* Holds a light pen at a dot of the frame buffer, `pixels`' own coordinates; out of it, no pen */
static void vic6561SetPen(Vic6561 *v, uint32_t x, uint32_t row) {
  const uint32_t column = x / VIC6561_DOTS;
  if (column >= v->cyclesPerLine || row >= VIC6561_MAX_LINES) {
    v->penSpotH = VIC6561_NO_PEN;
    return;
  }
  v->penSpotH = (uint8_t)((column + VIC6561_FETCH_DELAY) % v->cyclesPerLine);
  v->penSpotHalf = (uint8_t)((x % VIC6561_DOTS) / (VIC6561_DOTS / 2u));
  v->penSpotRow = (uint16_t)row;
}

/* A line's end for the window: the row's next line, or the next row */
static inline void vic6561NextCharLine(Vic6561 *v) {
  if (v->window == VIC6561_WINDOW_SPILLS && !v->frameCompleted) {
    v->window = VIC6561_WINDOW_WAITS;
    v->rowStart = v->rowNext = 0;
  }
  if (v->window != VIC6561_WINDOW_RUNS) return;
  /* --- A line that is the row's last when it ends or was during any of its fetches moves the start of the next: `$9003`
     can make it the last, or not the last any more, in mid-line */
  if (vic6561OnLastCharLine(v) && v->fetches) v->rowNext = (uint16_t)(v->rowStart + v->fetches);
  v->rowStart = v->rowNext;
  if (!vic6561OnLastCharLine(v)) {
    v->charLine = (uint8_t)((v->charLine + 1u) & 15u);
    return;
  }
  v->charLine = 0;
  if (--v->rows == 0u) v->window = VIC6561_WINDOW_CLOSED;
}

static inline void vic6561Fetch(Vic6561 *v) {
  /* --- On a row's last line every fetch takes its place as the next row's start: a line cut off by its end leaves less */
  if (vic6561OnLastCharLine(v)) v->rowNext = (uint16_t)(v->rowStart + v->fetches + 1u);
  if (!(v->fetches & 1u)) {
    const uint16_t matrix = (uint16_t)(((v->reg[5] & 0xF0u) << 6) | ((v->reg[2] & 0x80u) << 2));
    const uint16_t address = (uint16_t)((matrix + ((uint16_t)(v->rowStart + v->fetches + 1u) >> 1)) & 0x3FFFu);
    v->code = vic20VicFetch(address);
    v->codeColor = vic20VicColor(address);
    v->bus = v->code;
  } else {
    const uint16_t characters = (uint16_t)((v->reg[5] & 0x0Fu) << 10);
    const uint8_t shift = (v->reg[3] & 1u) ? 4u : 3u;
    v->pattern = vic20VicFetch((uint16_t)((characters + ((uint16_t)v->code << shift) + vic6561CharLine(v)) & 0x3FFFu));
    v->color = v->codeColor;
    v->dotsLeft = 2;
    v->bus = v->pattern;
  }
  if (++v->fetches >= v->columns * 2u) v->fetching = 0;
}

static inline void vic6561Phi1(Vic6561 *v) {
  v->frameCompleted = 0;
  if (++v->h >= v->cyclesPerLine) v->h = 0;
  if (v->h == 1u) v->windowLine = v->line;
  if (v->h == VIC6561_FETCH_DELAY) v->row = v->windowLine;
  if ((v->windowLine >> 1) == v->reg[1] && (v->window == VIC6561_WINDOW_WAITS || v->window == VIC6561_WINDOW_SPILLS) && v->rows) {
    v->window = VIC6561_WINDOW_OPEN;
    v->charLine = 0;
    v->rowStart = v->rowNext = 0;
  }
  if (v->h == v->hStep) vic6561StepLine(v);
  /* --- NTSC: a field ends in the middle of a line, and with interlace every other one at its end */
  if (v->h == v->hHalf && v->chip == VIC6561_NTSC && v->line >= 261u) {
    if (!(v->reg[0] & 0x80u) || (!v->halfField && v->line >= 262u)) vic6561StartField(v, 1);
  }
  vic6561Pen(v);
  vic6561Dots(v);

  /* --- The line's end: it cuts off the fetches, a start due among them, and the next line's columns are taken */
  if (v->h == 1u) {
    v->fetching = v->fetches = 0;
    if (v->startIn < VIC6561_FETCH_DELAY) v->startIn = 0;
    v->columns = v->reg[2] & 0x7Fu;
    if (v->columns > VIC6561_MAX_COLUMNS) v->columns = VIC6561_MAX_COLUMNS;
  }
  if (v->startIn && --v->startIn == 0u) {
    v->fetching = v->columns != 0u;
    v->fetches = 0;
  }
  if (v->fetching) vic6561Fetch(v);
  if (v->h == 0u) {
    vic6561NextCharLine(v);
    v->started = 0;
  }
  if (v->line == 0u && v->h == 2u) v->rows = (v->reg[3] >> 1) & 0x3Fu;
  if (v->h == (v->reg[0] & 0x7Fu) && v->window >= VIC6561_WINDOW_OPEN && !v->started) {
    v->startIn = VIC6561_FETCH_DELAY;
    v->started = 1;
    if (v->window == VIC6561_WINDOW_OPEN) v->window = VIC6561_WINDOW_RUNS;
  }
}

/* Registers (VIC20 §2.4). Reading has no side effects */
static inline uint8_t vic6561Read(const Vic6561 *v, uint8_t reg) {
  switch (reg & 0x0Fu) {
    case 0x3: return (uint8_t)((v->reg[3] & 0x7Fu) | ((v->line & 1u) << 7));
    case 0x4: return (uint8_t)(v->line >> 1);
    case 0x6: return v->penX;
    case 0x7: return v->penY;
    case 0x8:
    case 0x9: return v->pot[reg & 1u];
    default: return v->reg[reg & 0x0Fu];
  }
}

static inline void vic6561Write(Vic6561 *v, uint8_t reg, uint8_t value) { v->reg[reg & 0x0Fu] = value; }

/* The VIC panel's view of what no register shows. The field numbers are `VIC20_VIC_F` in `Vic20DebugState.ts`; keep the
   two lists in step */
static uint32_t vic6561GetField(const Vic6561 *v, uint32_t field) {
  switch (field) {
    case 0: return v->chip;
    case 1: return v->window;
    case 2: return v->columns;                       /* taken at the line's start */
    case 3: return v->rows;                          /* left in this field */
    case 4: return vic6561CharLine(v);
    case 5: return ((uint32_t)v->rowStart + 1u) >> 1; /* the row's first character in the matrix */
    case 6: return v->fetching;
    case 7: return v->fetches;
    case 8: return v->code;
    case 9: return v->codeColor;
    case 10: return v->bus;
    case 11: return v->halfField;
    case 12: return v->penTaken;
    case 13: return v->penLow | (v->penSees != 0u);
    default: return 0;
  }
}
