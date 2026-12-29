/*
 * The VIC, MOS 6560 (NTSC) and 6561 (PAL): the picture (`dev/plans/commodore/VIC20.md` §3, step 9c). Klive's own
 * code, written from `dev/research/commodore/VIC20.md` §2 (cited as VIC20 §n). Part of `vic20.c`'s translation unit.
 *
 * One call of `vic6561Phi1` is the VIC's half of one cycle (VIC20 §2.2): one fetch, and 4 dots out. A character
 * takes two cycles: the matrix fetch reads its code, and with it the 4-bit colour, the character fetch its pattern.
 * The VIC never stalls the CPU.
 *
 * The window: `$9001` opens it on the line where line / 2 equals it, `$9000` (in cycles) places each line's first
 * matrix fetch; a line then fetches `$9002`'s columns, and `$9003`'s rows close it. What step 9e settles against
 * the VICE testprogs and real-chip dumps, each in one place here: the dots' delay behind their fetch (V10), what the
 * registers do when written in mid-line, the raster register's offset and late change on NTSC (V7), interlace, and
 * the light pen. The sound is `vic20-audio.c`'s (step 9f), the paddles step 9g's.
 */

#define VIC6561_NTSC 0u   /* 6560: 65 cycles by 261 lines */
#define VIC6561_PAL 1u    /* 6561: 71 cycles by 312 lines (VIC20 §1.3) */
#define VIC6561_MAX_CYCLES 71u
#define VIC6561_MAX_LINES 312u
#define VIC6561_DOTS 4u   /* dots a cycle */

typedef struct Vic6561 {
  uint8_t reg[16];
  uint8_t chip;
  uint16_t cyclesPerLine, linesPerFrame;
  /* --- The beam: the cycle and line being run, from 0 */
  uint16_t cycle, line;
  uint32_t frames;
  uint8_t frameCompleted;     /* set by the cycle that starts a frame */
  /* --- The window */
  uint8_t rowsLeft;           /* character rows still to show; 0: outside the window's lines */
  uint8_t charLine;           /* the line inside the row */
  uint16_t rowStart;          /* the matrix offset of the row's first character */
  uint8_t fetching;           /* this line's fetches are running */
  uint8_t fetched;            /* this line's window has opened */
  uint8_t half;               /* 0: the matrix fetch is next, 1: the character fetch */
  uint8_t column;
  /* --- The character being fetched, and the one the dots come from */
  uint8_t code, codeColor;
  uint8_t pattern, color;
  uint8_t dotsLeft;           /* 8, 4, or 0: the border */
  /* --- The byte the VIC fetched last: what stays on the bus for an unconnected address (VIC20 §2.2) */
  uint8_t lastPhi1;
  uint8_t *pixels;            /* one colour index a dot, every cycle of every line */
} Vic6561;

/* The machine's memory as the VIC sees it (`vic20-memory.c`), and its colour RAM */
static inline uint8_t vic20VicFetch(uint16_t address);
static inline uint8_t vic20VicColor(uint16_t address);

static void vic6561Reset(Vic6561 *v, uint8_t chip, uint8_t *pixels) {
  *v = (Vic6561){0};
  v->chip = chip;
  v->cyclesPerLine = chip == VIC6561_NTSC ? 65u : 71u;
  v->linesPerFrame = chip == VIC6561_NTSC ? 261u : 312u;
  v->lastPhi1 = 0xFF;
  v->pixels = pixels;
}

/* The next four dots of the current character: hires, reversed ($900F bit 3 = 0), or multicolour (VIC20 §2.5) */
static inline void vic6561Character(Vic6561 *v, uint8_t *out) {
  const uint8_t background = (uint8_t)(v->reg[0xF] >> 4);
  if (v->color & 0x08u) {
    const uint8_t inks[4] = {background, (uint8_t)(v->reg[0xF] & 7u), (uint8_t)(v->color & 7u), (uint8_t)(v->reg[0xE] >> 4)};
    out[0] = out[1] = inks[v->pattern >> 6];
    out[2] = out[3] = inks[(v->pattern >> 4) & 3u];
  } else {
    const uint8_t bits = (v->reg[0xF] & 0x08u) ? v->pattern : (uint8_t)~v->pattern;
    for (uint32_t i = 0; i < 4u; i++) out[i] = (bits & (0x80u >> i)) ? (uint8_t)(v->color & 7u) : background;
  }
  v->pattern = (uint8_t)(v->pattern << 4);
  v->dotsLeft = (uint8_t)(v->dotsLeft - 4u);
}

/* The line is over: the row counter follows a line that showed the window */
static inline void vic6561NextLine(Vic6561 *v) {
  if (v->fetched) {
    const uint8_t height = (v->reg[3] & 1u) ? 16u : 8u;
    if (++v->charLine >= height) {
      v->charLine = 0;
      v->rowStart = (uint16_t)(v->rowStart + (v->reg[2] & 0x7Fu));
      v->rowsLeft--;
    }
  }
  v->fetching = v->fetched = 0;
  v->dotsLeft = 0;
  if (++v->line >= v->linesPerFrame) {
    v->line = 0;
    v->rowsLeft = 0;
    v->frames++;
    v->frameCompleted = 1;
  }
  if (!v->rowsLeft && (v->line >> 1) == v->reg[1] && !(v->line & 1u)) {
    v->rowsLeft = (uint8_t)((v->reg[3] >> 1) & 0x3Fu);
    v->charLine = 0;
    v->rowStart = 0;
  }
}

static inline void vic6561Phi1(Vic6561 *v) {
  v->frameCompleted = 0;
  if (++v->cycle >= v->cyclesPerLine) {
    v->cycle = 0;
    vic6561NextLine(v);
  }

  /* --- The dots: a character's follow its pattern's fetch by a cycle */
  uint8_t *out = v->pixels + ((uint32_t)v->line * v->cyclesPerLine + v->cycle) * VIC6561_DOTS;
  if (v->dotsLeft) {
    vic6561Character(v, out);
  } else {
    out[0] = out[1] = out[2] = out[3] = (uint8_t)(v->reg[0xF] & 7u);
  }

  /* --- The fetch */
  if (v->rowsLeft && !v->fetched && v->cycle == (v->reg[0] & 0x7Fu)) {
    v->fetching = v->fetched = 1;
    v->half = 0;
    v->column = 0;
  }
  if (!v->fetching) return;
  if (!v->half) {
    if (v->column >= (v->reg[2] & 0x7Fu)) {
      v->fetching = 0;
      return;
    }
    const uint16_t matrix = (uint16_t)(((v->reg[5] & 0xF0u) << 6) | ((v->reg[2] & 0x80u) << 2));
    const uint16_t address = (uint16_t)((matrix + v->rowStart + v->column) & 0x3FFFu);
    v->code = vic20VicFetch(address);
    v->codeColor = vic20VicColor(address);
    v->lastPhi1 = v->code;
    v->half = 1;
  } else {
    const uint16_t characters = (uint16_t)((v->reg[5] & 0x0Fu) << 10);
    const uint8_t shift = (v->reg[3] & 1u) ? 4u : 3u;
    v->pattern = vic20VicFetch((uint16_t)((characters + ((uint16_t)v->code << shift) + v->charLine) & 0x3FFFu));
    v->color = v->codeColor;
    v->dotsLeft = 8;
    v->lastPhi1 = v->pattern;
    v->half = 0;
    v->column++;
  }
}

/* Registers (VIC20 §2.4). Reading has no side effects */
static inline uint8_t vic6561Read(const Vic6561 *v, uint8_t reg) {
  switch (reg & 0x0Fu) {
    case 0x3: return (uint8_t)((v->reg[3] & 0x7Fu) | ((v->line & 1u) << 7));
    case 0x4: return (uint8_t)(v->line >> 1);
    case 0x6:
    case 0x7: return 0;      /* the light pen: step 9e */
    case 0x8:
    case 0x9: return 0xFF;   /* no paddles: step 9g */
    default: return v->reg[reg & 0x0Fu];
  }
}

static inline void vic6561Write(Vic6561 *v, uint8_t reg, uint8_t value) { v->reg[reg & 0x0Fu] = value; }
