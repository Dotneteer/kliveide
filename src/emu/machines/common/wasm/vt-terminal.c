/*
 * A serial terminal: a VT100 as programs see it (`dev/plans/Z80_MBC2_PLAN.md` §3.1, D6), shared by any machine whose screen
 * is a terminal. Klive's own code, written from the VT100 User Guide (Digital, EK-VT100-UG, chapter 3 and Appendix A) and,
 * for ICH, DCH, IL and DL, the VT102 User Guide (EK-VT102-UG): the behaviour is cited there, not here.
 *
 * Bytes come in with `vtReceive`; the screen is a grid of characters and attributes; `<prefix>TerminalRender` draws the
 * grid into the pixel buffer when the host asks for a picture. All of it but the picture and its colours is machine
 * state, so state files and reverse debugging restore the text on the screen.
 *
 * - 80 columns; the number of rows is `vtRows`, 24 or 30.
 * - The delayed wrap: a character in the last column leaves the cursor on it, and the *next* character wraps.
 * - Not modelled: 132 columns (DECCOLM clears the screen as on a VT100, and stays at 80), double-size lines, smooth scroll, the VT52
 *   mode, the printer. A sequence it does not know is swallowed whole and counted.
 *
 * The including core defines, before including this file:
 *   VT_EXPORT_PREFIX   its export prefix (`mbc2`)
 *   VT_REPLY(byte)     sends a byte of an answer to the machine
 *   VT_FRAME()         a frame counter, for blinking
 *   VT_BLINK_FRAMES    frames in half a blink
 */

#ifndef VT_EXPORT_PREFIX
#error "Define VT_EXPORT_PREFIX before including vt-terminal.c"
#endif

#include "vt-font.h"

#define VT_COLUMNS 80u
#define VT_MAX_ROWS 30u
#define VT_CELL_WIDTH 8u
#define VT_CELL_HEIGHT 16u
#define VT_MAX_PARAMS 16u

#define VT_BOLD 0x01u
#define VT_UNDERLINE 0x02u
#define VT_BLINK 0x04u
#define VT_INVERSE 0x08u

/* The modes a program sets, in one word */
#define VT_MODE_INSERT 0x001u        /* IRM: 4 */
#define VT_MODE_NEWLINE 0x002u       /* LNM: 20 */
#define VT_MODE_CURSOR_KEYS 0x004u   /* DECCKM: ?1 */
#define VT_MODE_REVERSE 0x008u       /* DECSCNM: ?5 */
#define VT_MODE_ORIGIN 0x010u        /* DECOM: ?6 */
#define VT_MODE_WRAP 0x020u          /* DECAWM: ?7 */
#define VT_MODE_CURSOR 0x040u        /* The cursor shows: ?25, a VT220 mode many programs use */
#define VT_MODE_KEYPAD 0x080u        /* DECKPAM: ESC = */
#define VT_MODES_AT_RESET (VT_MODE_WRAP | VT_MODE_CURSOR)

enum { VT_GROUND, VT_ESCAPE, VT_ESCAPE_INTERMEDIATE, VT_CSI, VT_CSI_IGNORE, VT_STRING, VT_STRING_ESCAPE };

/* --- The configuration: rows, and whether the terminal answers questions */
static uint32_t vtRows = 24u;
static uint8_t vtAnswers = 1u;

/* --- The screen: a glyph (`vt-font.h`) and its attributes per cell */
static uint8_t vtGlyph[VT_COLUMNS * VT_MAX_ROWS];
static uint8_t vtAttr[VT_COLUMNS * VT_MAX_ROWS];

/* --- The cursor and what a character is written with */
typedef struct {
  uint8_t x, y, attr, wrapPending, origin;
  uint8_t shift;       /* 0: G0, 1: G1 */
  uint8_t graphics[2]; /* whether G0 and G1 are the special graphics; `british` whether # is the pound sign */
  uint8_t british[2];
} VtCursor;
static VtCursor vtCursor;
static VtCursor vtSaved;

static uint32_t vtModes = VT_MODES_AT_RESET;
static uint8_t vtTop;
static uint8_t vtBottom = 23u;
static uint8_t vtTabs[VT_COLUMNS];
static uint32_t vtBells;
static uint32_t vtUnknown;

/* --- The parser */
static uint8_t vtState;
static uint8_t vtPrivate;
static uint8_t vtIntermediate;
static uint8_t vtParamCount;
static uint16_t vtParams[VT_MAX_PARAMS];

/* --- The picture and its colours: the host's, volatile */
static uint32_t vtPixels[VT_COLUMNS * VT_CELL_WIDTH * VT_MAX_ROWS * VT_CELL_HEIGHT];
static uint32_t vtColourNormal = 0xffc0c0c0u;
static uint32_t vtColourBold = 0xffffffffu;
static uint32_t vtColourPaper = 0xff000000u;

/* Erased cells have no attributes, as on a VT100 */
static void vtErase(uint32_t from, uint32_t to) {
  for (uint32_t i = from; i < to; i++) {
    vtGlyph[i] = ' ';
    vtAttr[i] = 0u;
  }
}

static void vtMoveCells(uint32_t to, uint32_t from, uint32_t count) {
  if (to < from) {
    for (uint32_t i = 0u; i < count; i++) {
      vtGlyph[to + i] = vtGlyph[from + i];
      vtAttr[to + i] = vtAttr[from + i];
    }
  } else {
    for (uint32_t i = count; i-- > 0u;) {
      vtGlyph[to + i] = vtGlyph[from + i];
      vtAttr[to + i] = vtAttr[from + i];
    }
  }
}

/* Rows `top`..`bottom` move up (or down) by `n`; blank rows come in */
static void vtScrollUp(uint32_t top, uint32_t bottom, uint32_t n) {
  const uint32_t rows = bottom - top + 1u;
  if (n > rows) n = rows;
  vtMoveCells(top * VT_COLUMNS, (top + n) * VT_COLUMNS, (rows - n) * VT_COLUMNS);
  vtErase((bottom + 1u - n) * VT_COLUMNS, (bottom + 1u) * VT_COLUMNS);
}
static void vtScrollDown(uint32_t top, uint32_t bottom, uint32_t n) {
  const uint32_t rows = bottom - top + 1u;
  if (n > rows) n = rows;
  vtMoveCells((top + n) * VT_COLUMNS, top * VT_COLUMNS, (rows - n) * VT_COLUMNS);
  vtErase(top * VT_COLUMNS, (top + n) * VT_COLUMNS);
}

static void vtSetTabs(void) {
  for (uint32_t x = 0u; x < VT_COLUMNS; x++) vtTabs[x] = x != 0u && x % 8u == 0u ? 1u : 0u;
}

/* Power-on, RIS and the board's RESET */
static void vtReset(void) {
  vtErase(0u, VT_COLUMNS * VT_MAX_ROWS);
  const VtCursor home = {0};
  vtCursor = home;
  vtSaved = home;
  vtModes = VT_MODES_AT_RESET;
  vtTop = 0u;
  vtBottom = (uint8_t)(vtRows - 1u);
  vtSetTabs();
  vtBells = 0u;
  vtUnknown = 0u;
  vtState = VT_GROUND;
  vtPrivate = vtIntermediate = vtParamCount = 0u;
  for (uint32_t i = 0u; i < VT_MAX_PARAMS; i++) vtParams[i] = 0u;
}

static void vtLineFeed(void) {
  if (vtCursor.y == vtBottom) vtScrollUp(vtTop, vtBottom, 1u);
  else if (vtCursor.y < vtRows - 1u) vtCursor.y++;
}
static void vtReverseLineFeed(void) {
  if (vtCursor.y == vtTop) vtScrollDown(vtTop, vtBottom, 1u);
  else if (vtCursor.y > 0u) vtCursor.y--;
}

/* CUP: 0-based, inside the scrolling region in origin mode */
static void vtGoTo(uint32_t x, uint32_t y) {
  const uint8_t origin = (vtModes & VT_MODE_ORIGIN) != 0u;
  const uint32_t top = origin ? vtTop : 0u;
  const uint32_t bottom = origin ? vtBottom : vtRows - 1u;
  y += top;
  vtCursor.y = (uint8_t)(y > bottom ? bottom : y);
  vtCursor.x = (uint8_t)(x > VT_COLUMNS - 1u ? VT_COLUMNS - 1u : x);
  vtCursor.wrapPending = 0u;
}

static void vtPut(uint8_t character) {
  if (vtCursor.wrapPending && (vtModes & VT_MODE_WRAP)) {
    vtCursor.x = 0u;
    vtLineFeed();
  }
  vtCursor.wrapPending = 0u;
  const uint8_t set = vtCursor.shift;
  uint8_t glyph = character;
  if (vtCursor.graphics[set] && character >= 0x5fu) glyph = character == 0x5fu ? ' ' : (uint8_t)(character - 0x5fu);
  else if (vtCursor.british[set] && character == '#') glyph = 0x1eu;
  const uint32_t cell = vtCursor.y * VT_COLUMNS + vtCursor.x;
  if (vtModes & VT_MODE_INSERT) vtMoveCells(cell + 1u, cell, VT_COLUMNS - 1u - vtCursor.x);
  vtGlyph[cell] = glyph;
  vtAttr[cell] = vtCursor.attr;
  if (vtCursor.x < VT_COLUMNS - 1u) vtCursor.x++;
  else vtCursor.wrapPending = 1u;
}

static void vtSaveCursor(void) {
  vtSaved = vtCursor;
  vtSaved.origin = (vtModes & VT_MODE_ORIGIN) != 0u;
}
static void vtRestoreCursor(void) {
  vtCursor = vtSaved;
  vtModes = vtSaved.origin ? vtModes | VT_MODE_ORIGIN : vtModes & ~VT_MODE_ORIGIN;
}

/* The control characters, which work inside a sequence too */
static void vtControl(uint8_t value) {
  switch (value) {
    case 0x07u:
      vtBells++;
      break;
    case 0x08u:
      if (vtCursor.x > 0u) vtCursor.x--;
      vtCursor.wrapPending = 0u;
      break;
    case 0x09u:
      while (vtCursor.x < VT_COLUMNS - 1u && !vtTabs[++vtCursor.x]) {
      }
      break;
    case 0x0au:
    case 0x0bu:
    case 0x0cu:
      if (vtModes & VT_MODE_NEWLINE) vtCursor.x = 0u;
      vtCursor.wrapPending = 0u;
      vtLineFeed();
      break;
    case 0x0du:
      vtCursor.x = 0u;
      vtCursor.wrapPending = 0u;
      break;
    case 0x0eu:
      vtCursor.shift = 1u;
      break;
    case 0x0fu:
      vtCursor.shift = 0u;
      break;
    case 0x18u:
    case 0x1au:
      /* --- CAN and SUB end a sequence and show the error character */
      if (vtState != VT_GROUND) {
        vtState = VT_GROUND;
        const uint8_t shift = vtCursor.shift;
        const uint8_t graphics = vtCursor.graphics[shift];
        vtCursor.graphics[shift] = 1u;
        vtPut('a');
        vtCursor.graphics[shift] = graphics;
      }
      break;
    case 0x1bu:
      vtState = VT_ESCAPE;
      vtIntermediate = 0u;
      break;
    default:
      break;
  }
}

static void vtReplyText(const char *text) {
  while (*text) VT_REPLY((uint8_t)*text++);
}
static void vtReplyNumber(uint32_t value) {
  if (value >= 10u) vtReplyNumber(value / 10u);
  VT_REPLY((uint8_t)('0' + value % 10u));
}

/* DA: a VT100 with the advanced video option */
static void vtIdentify(void) {
  if (vtAnswers) vtReplyText("\x1b[?1;2c");
}

static void vtEscape(uint8_t final) {
  vtState = VT_GROUND;
  if (vtIntermediate == '(' || vtIntermediate == ')') {
    const uint32_t set = vtIntermediate == ')' ? 1u : 0u;
    vtCursor.graphics[set] = final == '0' || final == '2' ? 1u : 0u;
    vtCursor.british[set] = final == 'A' ? 1u : 0u;
    return;
  }
  if (vtIntermediate == '#') {
    /* --- DECALN: the screen full of E. Double-size lines (3-6) are not modelled */
    if (final == '8') {
      for (uint32_t i = 0u; i < VT_COLUMNS * vtRows; i++) {
        vtGlyph[i] = 'E';
        vtAttr[i] = 0u;
      }
    } else {
      vtUnknown++;
    }
    return;
  }
  if (vtIntermediate) {
    vtUnknown++;
    return;
  }
  switch (final) {
    case '7':
      vtSaveCursor();
      break;
    case '8':
      vtRestoreCursor();
      break;
    case '=':
      vtModes |= VT_MODE_KEYPAD;
      break;
    case '>':
      vtModes &= ~VT_MODE_KEYPAD;
      break;
    case 'D':
      vtCursor.wrapPending = 0u;
      vtLineFeed();
      break;
    case 'E':
      vtCursor.x = 0u;
      vtCursor.wrapPending = 0u;
      vtLineFeed();
      break;
    case 'H':
      vtTabs[vtCursor.x] = 1u;
      break;
    case 'M':
      vtCursor.wrapPending = 0u;
      vtReverseLineFeed();
      break;
    case 'Z':
      vtIdentify();
      break;
    case 'c':
      vtReset();
      break;
    default:
      vtUnknown++;
      break;
  }
}

static void vtSetMode(uint32_t mode, uint8_t on) {
  uint32_t bit = 0u;
  if (vtPrivate) {
    switch (mode) {
      case 1u:
        bit = VT_MODE_CURSOR_KEYS;
        break;
      case 3u:
        /* --- DECCOLM clears the screen and the margins; the width stays */
        vtErase(0u, VT_COLUMNS * vtRows);
        vtTop = 0u;
        vtBottom = (uint8_t)(vtRows - 1u);
        vtGoTo(0u, 0u);
        return;
      case 5u:
        bit = VT_MODE_REVERSE;
        break;
      case 6u:
        vtModes = on ? vtModes | VT_MODE_ORIGIN : vtModes & ~VT_MODE_ORIGIN;
        vtGoTo(0u, 0u);
        return;
      case 7u:
        bit = VT_MODE_WRAP;
        break;
      case 25u:
        bit = VT_MODE_CURSOR;
        break;
      case 2u: /* ANSI/VT52, smooth scroll, auto repeat, interlace: nothing to do here */
      case 4u:
      case 8u:
      case 9u:
        return;
      default:
        break;
    }
  } else if (mode == 4u) {
    bit = VT_MODE_INSERT;
  } else if (mode == 20u) {
    bit = VT_MODE_NEWLINE;
  }
  if (!bit) vtUnknown++;
  vtModes = on ? vtModes | bit : vtModes & ~bit;
}

static void vtSelectGraphics(uint32_t value) {
  switch (value) {
    case 0u:
      vtCursor.attr = 0u;
      break;
    case 1u:
      vtCursor.attr |= VT_BOLD;
      break;
    case 4u:
      vtCursor.attr |= VT_UNDERLINE;
      break;
    case 5u:
      vtCursor.attr |= VT_BLINK;
      break;
    case 7u:
      vtCursor.attr |= VT_INVERSE;
      break;
    /* --- Each off by itself: the VT220's, which programs written for later terminals send */
    case 22u:
      vtCursor.attr &= (uint8_t)~VT_BOLD;
      break;
    case 24u:
      vtCursor.attr &= (uint8_t)~VT_UNDERLINE;
      break;
    case 25u:
      vtCursor.attr &= (uint8_t)~VT_BLINK;
      break;
    case 27u:
      vtCursor.attr &= (uint8_t)~VT_INVERSE;
      break;
    default:
      /* --- Colours and the rest have no meaning on a VT100, which ignores them */
      break;
  }
}

/* A sequence's count: absent or 0 is 1 */
static inline uint32_t vtCount(uint32_t index) { return vtParams[index] ? vtParams[index] : 1u; }

static void vtControlSequence(uint8_t final) {
  vtState = VT_GROUND;
  const uint32_t line = vtCursor.y * VT_COLUMNS;
  const uint32_t cell = line + vtCursor.x;
  const uint32_t lineEnd = line + VT_COLUMNS;
  if (vtIntermediate || (vtPrivate && final != 'h' && final != 'l')) {
    vtUnknown++;
    return;
  }
  uint32_t n = vtCount(0u);
  switch (final) {
    case 'A': {
      /* --- Cursor movement stops at a margin the cursor is inside of, else at the edge */
      const uint32_t top = vtCursor.y >= vtTop ? vtTop : 0u;
      vtCursor.y = (uint8_t)(vtCursor.y > top + n ? vtCursor.y - n : top);
      vtCursor.wrapPending = 0u;
      break;
    }
    case 'B': {
      const uint32_t bottom = vtCursor.y <= vtBottom ? vtBottom : vtRows - 1u;
      vtCursor.y = (uint8_t)(vtCursor.y + n > bottom ? bottom : vtCursor.y + n);
      vtCursor.wrapPending = 0u;
      break;
    }
    case 'C':
      vtCursor.x = (uint8_t)(vtCursor.x + n > VT_COLUMNS - 1u ? VT_COLUMNS - 1u : vtCursor.x + n);
      vtCursor.wrapPending = 0u;
      break;
    case 'D':
      vtCursor.x = (uint8_t)(vtCursor.x > n ? vtCursor.x - n : 0u);
      vtCursor.wrapPending = 0u;
      break;
    case 'H':
    case 'f':
      vtGoTo(vtCount(1u) - 1u, n - 1u);
      break;
    case 'J':
      if (vtParams[0] == 0u) vtErase(cell, VT_COLUMNS * vtRows);
      else if (vtParams[0] == 1u) vtErase(0u, cell + 1u);
      else if (vtParams[0] == 2u) vtErase(0u, VT_COLUMNS * vtRows);
      break;
    case 'K':
      if (vtParams[0] == 0u) vtErase(cell, lineEnd);
      else if (vtParams[0] == 1u) vtErase(line, cell + 1u);
      else if (vtParams[0] == 2u) vtErase(line, lineEnd);
      break;
    case 'L':
    case 'M':
      if (vtCursor.y < vtTop || vtCursor.y > vtBottom) break;
      if (final == 'L') vtScrollDown(vtCursor.y, vtBottom, n);
      else vtScrollUp(vtCursor.y, vtBottom, n);
      vtCursor.x = 0u;
      vtCursor.wrapPending = 0u;
      break;
    case '@':
    case 'P':
      if (n > lineEnd - cell) n = lineEnd - cell;
      if (final == '@') {
        vtMoveCells(cell + n, cell, lineEnd - cell - n);
        vtErase(cell, cell + n);
      } else {
        vtMoveCells(cell, cell + n, lineEnd - cell - n);
        vtErase(lineEnd - n, lineEnd);
      }
      vtCursor.wrapPending = 0u;
      break;
    case 'c':
      vtIdentify();
      break;
    case 'g':
      if (vtParams[0] == 0u) vtTabs[vtCursor.x] = 0u;
      else if (vtParams[0] == 3u) for (uint32_t x = 0u; x < VT_COLUMNS; x++) vtTabs[x] = 0u;
      break;
    case 'h':
    case 'l':
      for (uint32_t i = 0u; i < vtParamCount; i++) vtSetMode(vtParams[i], final == 'h');
      break;
    case 'm':
      for (uint32_t i = 0u; i < vtParamCount; i++) vtSelectGraphics(vtParams[i]);
      break;
    case 'n':
      if (!vtAnswers) break;
      if (vtParams[0] == 5u) {
        vtReplyText("\x1b[0n");
      } else if (vtParams[0] == 6u) {
        vtReplyText("\x1b[");
        vtReplyNumber(vtCursor.y + 1u - ((vtModes & VT_MODE_ORIGIN) ? vtTop : 0u));
        VT_REPLY(';');
        vtReplyNumber(vtCursor.x + 1u);
        VT_REPLY('R');
      }
      break;
    case 'q': /* DECLL: the keyboard's lights */
      break;
    case 'r': {
      const uint32_t top = n - 1u;
      const uint32_t bottom = vtParams[1] == 0u || vtParams[1] > vtRows ? vtRows - 1u : vtParams[1] - 1u;
      /* --- A region has at least two lines */
      if (top >= bottom) break;
      vtTop = (uint8_t)top;
      vtBottom = (uint8_t)bottom;
      vtGoTo(0u, 0u);
      break;
    }
    default:
      vtUnknown++;
      break;
  }
}

static void vtReceive(uint8_t byte) {
  /* --- The VT100 has seven data bits here: the eighth is dropped. NUL and DEL are filler */
  const uint8_t value = byte & 0x7fu;
  if (value == 0x00u || value == 0x7fu) return;
  if (vtState == VT_STRING || vtState == VT_STRING_ESCAPE) {
    /* --- A device control or title string: swallowed up to ST, BEL, CAN or SUB */
    if (vtState == VT_STRING) {
      if (value == 0x07u || value == 0x18u || value == 0x1au) vtState = VT_GROUND;
      else if (value == 0x1bu) vtState = VT_STRING_ESCAPE;
      return;
    }
    /* --- ESC \ is ST; any other escape sequence ends the string too */
    vtState = VT_ESCAPE;
    vtIntermediate = 0u;
    if (value == '\\') {
      vtState = VT_GROUND;
      return;
    }
  }
  if (value < 0x20u) {
    vtControl(value);
    return;
  }
  switch (vtState) {
    case VT_ESCAPE:
      if (value == '[') {
        vtState = VT_CSI;
        vtPrivate = 0u;
        vtParamCount = 1u;
        for (uint32_t i = 0u; i < VT_MAX_PARAMS; i++) vtParams[i] = 0u;
        break;
      }
      if (value == ']' || value == 'P' || value == '^' || value == '_') {
        vtState = VT_STRING;
        vtUnknown++;
        break;
      }
      /* falls through */
    case VT_ESCAPE_INTERMEDIATE:
      if (value < 0x30u) {
        vtIntermediate = value;
        vtState = VT_ESCAPE_INTERMEDIATE;
      } else {
        vtEscape(value);
      }
      break;
    case VT_CSI:
      if (value >= '0' && value <= '9') {
        const uint32_t next = vtParams[vtParamCount - 1u] * 10u + (value - '0');
        vtParams[vtParamCount - 1u] = (uint16_t)(next > 9999u ? 9999u : next);
      } else if (value == ';') {
        if (vtParamCount < VT_MAX_PARAMS) vtParamCount++;
        else vtState = VT_CSI_IGNORE;
      } else if (value == '?') {
        vtPrivate = 1u;
      } else if (value >= 0x40u) {
        vtControlSequence(value);
      } else if (value < 0x30u) {
        vtIntermediate = value;
      } else {
        vtState = VT_CSI_IGNORE;
      }
      break;
    case VT_CSI_IGNORE:
      if (value >= 0x40u) {
        vtState = VT_GROUND;
        vtUnknown++;
      }
      break;
    default:
      vtPut(value);
      break;
  }
}

/*
 * Draws the grid. The host asks before it shows or saves a picture, so a restored state shows at once. The cursor is a
 * block; it and blinking text share the blink's phase.
 */
static void vtRender(void) {
  const uint8_t dark = (VT_FRAME() / VT_BLINK_FRAMES) & 1u;
  const uint32_t cursor =
    (vtModes & VT_MODE_CURSOR) && !dark ? vtCursor.y * VT_COLUMNS + vtCursor.x : VT_COLUMNS * VT_MAX_ROWS;
  for (uint32_t cell = 0u; cell < VT_COLUMNS * vtRows; cell++) {
    const uint8_t attr = vtAttr[cell];
    uint32_t ink = attr & VT_BOLD ? vtColourBold : vtColourNormal;
    uint32_t paper = vtColourPaper;
    const uint8_t inverse =
      (uint8_t)(((attr & VT_INVERSE) != 0u) ^ ((vtModes & VT_MODE_REVERSE) != 0u) ^ (cell == cursor));
    if (inverse) {
      paper = ink;
      ink = vtColourPaper;
    }
    if ((attr & VT_BLINK) && dark) ink = paper;
    const uint8_t *glyph = &vtFont[(vtGlyph[cell] & 0x7fu) * VT_CELL_HEIGHT];
    uint32_t *out = &vtPixels[(cell / VT_COLUMNS) * VT_CELL_HEIGHT * VT_COLUMNS * VT_CELL_WIDTH + (cell % VT_COLUMNS) * VT_CELL_WIDTH];
    for (uint32_t row = 0u; row < VT_CELL_HEIGHT; row++) {
      const uint8_t bits = (attr & VT_UNDERLINE) && row == 13u ? 0xffu : glyph[row];
      for (uint32_t x = 0u; x < VT_CELL_WIDTH; x++) out[x] = bits & (0x80u >> x) ? ink : paper;
      out += VT_COLUMNS * VT_CELL_WIDTH;
    }
  }
}

// -----------------------------------------------------------------------------
// Exports
// -----------------------------------------------------------------------------

#define VT_CONCAT_(a, b) a##b
#define VT_CONCAT(a, b) VT_CONCAT_(a, b)
#define VT_EXPORT(name) VT_CONCAT(VT_EXPORT_PREFIX, name)

/* The number of rows (24 or 30) and whether the terminal answers DA and DSR; before a power-on */
void VT_EXPORT(TerminalConfigure)(uint32_t rows, uint32_t answers) {
  vtRows = rows >= 30u ? 30u : 24u;
  vtAnswers = answers ? 1u : 0u;
  vtReset();
}
/* The picture's colours, as pixels: normal and bold text, and the background */
void VT_EXPORT(TerminalSetColours)(uint32_t normal, uint32_t bold, uint32_t paper) {
  vtColourNormal = normal;
  vtColourBold = bold;
  vtColourPaper = paper;
}
void VT_EXPORT(TerminalRender)(void) { vtRender(); }
uint32_t VT_EXPORT(TerminalPixelsPtr)(void) { return (uint32_t)(uintptr_t)vtPixels; }
uint32_t VT_EXPORT(TerminalGlyphPtr)(void) { return (uint32_t)(uintptr_t)vtGlyph; }
uint32_t VT_EXPORT(TerminalAttrPtr)(void) { return (uint32_t)(uintptr_t)vtAttr; }
uint32_t VT_EXPORT(TerminalGetRows)(void) { return vtRows; }
/* Row * 256 + column, and bit 16 while the next character will wrap */
uint32_t VT_EXPORT(TerminalGetCursor)(void) {
  return ((uint32_t)vtCursor.wrapPending << 16) | ((uint32_t)vtCursor.y << 8) | vtCursor.x;
}
/* The modes above; the keyboard reads the cursor key mode and the new line mode */
uint32_t VT_EXPORT(TerminalGetModes)(void) { return vtModes; }
uint32_t VT_EXPORT(TerminalGetBells)(void) { return vtBells; }
uint32_t VT_EXPORT(TerminalGetUnknown)(void) { return vtUnknown; }
