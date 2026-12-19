/*
 * The TEC-1G's 20x4 LCD (`dev/research/tec-1g/README.md` §7.2; plan §3.5, D11): the shared HD44780
 * (`../../../common/wasm/hd44780.c`) on ports 04h (RS = 0) and 84h (RS = 1), A7 being RS. The board's RESET does
 * not reach the LCD: only power-on resets it.
 *
 * Time is the core's own monotonic T-state counter (`tec1gLcdClock`), advanced with every CPU step: the host may set
 * `cpu.tacts`, so the LCD's deadline does not hang on it.
 */

static uint32_t tec1gLcdClock;

#define HD_NOW() tec1gLcdClock
#define HD_CLOCK_HZ() (tec1gClockFrequency * tec1gClockMultiplier)
#include "../../../common/wasm/hd44780.c"

#define TEC1G_LCD_COLUMNS 20u
#define TEC1G_LCD_ROWS 4u

/* The host's view: the visible cells, refreshed on request (volatile: the machine never reads it) */
static uint8_t tec1gLcdView[TEC1G_LCD_COLUMNS * TEC1G_LCD_ROWS];

static inline uint8_t tec1gLcdRead(uint8_t rs) { return hdRead(rs); }
static inline void tec1gLcdWrite(uint8_t rs, uint8_t value) { hdWrite(rs, value); }
static inline uint8_t tec1gLcdPeekStatus(void) { return hdPeekStatus(); }

/*
 * Fills the view and returns the controller's flags: bit 0 display on, 1 cursor, 2 blink, 3 8-bit, 4 two lines,
 * 5 5x10 font, 6 busy, 7 AC in CGRAM
 */
uint32_t tec1gLcdRefresh(void) {
  hdVisibleCells(tec1gLcdView, TEC1G_LCD_COLUMNS, TEC1G_LCD_ROWS);
  return (uint32_t)(hdDisplayOn | (hdCursorOn << 1) | (hdBlinkOn << 2) | (hdEightBit << 3) | (hdTwoLines << 4) |
                    (hdFont5x10 << 5) | (hdIsBusy() << 6) | (hdAcCgram << 7));
}
uint32_t tec1gLcdViewPtr(void) { return (uint32_t)(uintptr_t)tec1gLcdView; }
uint32_t tec1gLcdCgramPtr(void) { return (uint32_t)(uintptr_t)hdCgram; }
uint32_t tec1gLcdDdramPtr(void) { return (uint32_t)(uintptr_t)hdDdram; }
int32_t tec1gLcdGetCursorCell(void) { return hdCursorCell(TEC1G_LCD_COLUMNS, TEC1G_LCD_ROWS); }
uint32_t tec1gLcdGetAc(void) { return hdAc; }
uint32_t tec1gLcdGetShift(void) { return hdShift; }
uint32_t tec1gLcdGetEntryMode(void) { return (uint32_t)((hdIncrement << 1) | hdShiftOnWrite); }
uint32_t tec1gLcdGetWritesWhileBusy(void) { return hdWritesWhileBusy; }
/* T-states until the controller is free, 0 when it is */
uint32_t tec1gLcdGetBusyTacts(void) { return hdIsBusy() ? hdBusyUntil - tec1gLcdClock : 0u; }
