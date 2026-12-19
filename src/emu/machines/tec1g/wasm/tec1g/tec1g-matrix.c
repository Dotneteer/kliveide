/*
 * The TEC-1G's matrix keyboard and joystick (`dev/research/tec-1g/README.md` §6.2-§6.3; plan §3.6, milestone d).
 *
 * - Rows are A8-A15 (row 0 is A8), columns are D0-D7; a key reads as 0 (RP §6.2, FD L183-185). `IN` from FEh returns
 *   the AND of every row whose address line is low: software drives one row low at a time (M3 2191-2229), and all
 *   rows low reads every key at once.
 * - The joystick's directions and fire put its column bits on row A11 (RP §6.3: up D0, down D1, left D2, right D3,
 *   fire D4), shared with the keys 5-9 and `;` there, which the board does not separate. Only a joystick plugged in
 *   (`tec1gJoystick`, Machine > Joystick) adds its bits.
 *
 * Key state is machine state (a state file keeps a held key), as the keypad's is.
 */

#define TEC1G_MATRIX_JOYSTICK_ROW 3u

/* The keys down in each row, a bit set per key (the inverse of what the bus reads) */
static uint8_t tec1gMatrixRows[8];
/* The joystick's column bits held down (D0-D4) */
static uint8_t tec1gJoystickBits;

static uint8_t tec1gMatrixRead(uint8_t rows) {
  uint8_t down = 0u;
  for (uint32_t r = 0u; r < 8u; r++) {
    if (rows & (1u << r)) continue;
    down |= tec1gMatrixRows[r];
    if (r == TEC1G_MATRIX_JOYSTICK_ROW && tec1gJoystick) down |= tec1gJoystickBits;
  }
  return (uint8_t)~down;
}

/* A matrix key, `row` 0-7 (A8-A15) and `column` 0-7 (D0-D7), down or up */
void tec1gSetMatrixKey(uint32_t row, uint32_t column, uint32_t down) {
  if (row > 7u || column > 7u) return;
  if (down) tec1gMatrixRows[row] |= (uint8_t)(1u << column);
  else tec1gMatrixRows[row] &= (uint8_t)~(1u << column);
}

/* The joystick's column bits held down (D0 up, D1 down, D2 left, D3 right, D4 fire) */
void tec1gSetJoystickBits(uint32_t bits) { tec1gJoystickBits = (uint8_t)(bits & 0x1fu); }

uint32_t tec1gGetMatrixRow(uint32_t row) { return row < 8u ? tec1gMatrixRows[row] : 0u; }
uint32_t tec1gGetJoystickBits(void) { return tec1gJoystickBits; }

/* Power-on: no key down */
static void tec1gResetMatrix(void) {
  for (uint32_t r = 0u; r < 8u; r++) tec1gMatrixRows[r] = 0u;
  tec1gJoystickBits = 0u;
}
