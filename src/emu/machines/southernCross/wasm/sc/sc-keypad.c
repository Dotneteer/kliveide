/*
 * The keypad buffer, port 86h (`dev/research/southern-cross/README.md` §5-§6; plan §3.3). In milestone (a)
 * the 74C923 is idle: no key is ever down. Bits 0-4 hold the last latched code (0 after power-on),
 * bit 5 (DA) is 0, bit 6 is the 100K pull-up (1) and bit 7 is serial RX idle (1, Q7).
 */

static uint8_t scKeyCode;
static uint8_t scKeyDa;

static void scResetKeypad(uint8_t powerOn) {
  scKeyDa = 0u;
  if (powerOn) scKeyCode = 0u;
}

static inline uint8_t scReadKeyBuffer(void) {
  return (uint8_t)((scKeyCode & 0x1fu) | (scKeyDa ? 0x20u : 0x00u) | 0x40u | SC_SERIAL_RX_IDLE);
}
