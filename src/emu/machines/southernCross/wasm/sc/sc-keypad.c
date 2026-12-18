/*
 * The keypad: the MM74C923 encoder (IC9) and its buffer, port 86h (`dev/research/southern-cross/README.md`
 * §5-§6; plan §3.3, D7).
 *
 * - Key down: after the debounce delay the encoder latches the key's 5-bit code and sets DA (bit 5).
 * - Key up: DA falls after the debounce delay; the code bits keep the last key.
 * - Two keys: the first held key owns the encoder until it is released; then a key still held is taken.
 * - A key released before its debounce ends is never seen.
 * - The buffer reads bits 0-4 = the latched code, bit 5 = DA, bit 6 = 1 (the 100K pull-up), bit 7 = serial
 *   RX idle (1, Q7). Nothing drives INT or NMI: the monitor polls DA.
 *
 * SC_KEY_DEBOUNCE_TACTS is an ASSUMPTION (research pack Q4): the board's KBM capacitor (C10, 3.3 uF) and
 * the datasheet's formula set the real delay, which has not been measured. The plan asks for "a named
 * constant of a few ms"; 5 ms at 4 MHz. It counts CPU T-states, so it scales with the SLOW clock.
 *
 * RESET is not on the encoder: it pulls /RESET (`scResetLine` in sc.c). The encoder is not reset by it.
 */

#define SC_KEY_COUNT 20u
#define SC_KEY_DEBOUNCE_TACTS 20000u

#define SC_KEY_IDLE 0u
#define SC_KEY_RISING 1u
#define SC_KEY_FALLING 2u

static uint8_t scKeyCode;
static uint8_t scKeyDa;
/* The keys the user holds, one bit per code */
static uint32_t scKeysDown;
/* The key the encoder follows (its code), or 0xFF for none */
static uint8_t scKeyOwner;
/* A change of DA under way, and the T-states left until it shows */
static uint8_t scKeyPhase;
static uint32_t scKeyTimer;

static void scResetKeypad(uint8_t powerOn) {
  /* --- /RESET does not reach the encoder; only power-on clears it */
  if (!powerOn) return;
  scKeyCode = 0u;
  scKeyDa = 0u;
  scKeysDown = 0u;
  scKeyOwner = 0xffu;
  scKeyPhase = SC_KEY_IDLE;
  scKeyTimer = 0u;
}

static inline uint8_t scReadKeyBuffer(void) {
  return (uint8_t)((scKeyCode & 0x1fu) | (scKeyDa ? 0x20u : 0x00u) | 0x40u | SC_SERIAL_RX_IDLE);
}

/* The encoder takes the lowest held key, if any, and starts its debounce */
static void scKeyTakeHeld(void) {
  scKeyOwner = 0xffu;
  scKeyPhase = SC_KEY_IDLE;
  for (uint8_t code = 0u; code < SC_KEY_COUNT; code++) {
    if (scKeysDown & (1u << code)) {
      scKeyOwner = code;
      scKeyPhase = SC_KEY_RISING;
      scKeyTimer = SC_KEY_DEBOUNCE_TACTS;
      return;
    }
  }
}

/* Called from the clock while a DA change is under way */
static void scAdvanceKeypad(uint32_t tacts) {
  if (scKeyTimer > tacts) {
    scKeyTimer -= tacts;
    return;
  }
  scKeyTimer = 0u;
  if (scKeyPhase == SC_KEY_RISING) {
    scKeyCode = scKeyOwner;
    scKeyDa = 1u;
    scKeyPhase = SC_KEY_IDLE;
  } else if (scKeyPhase == SC_KEY_FALLING) {
    scKeyDa = 0u;
    scKeyTakeHeld();
  }
}

/* A key of the encoder (00h-13h) goes down or up */
void scSetKeyStatus(uint32_t code, uint32_t down) {
  if (code >= SC_KEY_COUNT) return;
  uint32_t bit = 1u << code;
  if (down) {
    if (scKeysDown & bit) return;
    scKeysDown |= bit;
    if (scKeyOwner == 0xffu) scKeyTakeHeld();
    return;
  }
  if (!(scKeysDown & bit)) return;
  scKeysDown &= ~bit;
  if (code != scKeyOwner) return;
  if (scKeyPhase == SC_KEY_RISING) {
    /* --- Released inside the debounce: never seen; another held key may take over */
    scKeyTakeHeld();
  } else {
    scKeyPhase = SC_KEY_FALLING;
    scKeyTimer = SC_KEY_DEBOUNCE_TACTS;
  }
}

uint32_t scGetKeyDebounceTacts(void) { return SC_KEY_DEBOUNCE_TACTS; }
