/*
 * The SID's paddle inputs, POTX ($D419) and POTY ($D41A), and the control-port devices on them
 * (`dev/plans/commodore/C64.md` §5). Klive's own code, written from `dev/research/commodore/SID.md` §5.1 and
 * `C64_SYSTEM.md` §4.4 (cited as SID §n, C64 §n) and the VICE testprogs' SID/paddles readme (facts only).
 * Part of `c64.c`'s translation unit.
 *
 * The measurement (SID §5.1): every 512 cycles the SID discharges the POT capacitors for 256 cycles, then
 * releases them and counts for 256 cycles; a register latches the count at which its pin crosses the
 * threshold, or $FF if it never does. A device is the count it crosses at: a paddle's resistance, or the
 * 1351's position, which the mouse sets by driving the line at that time. The crossing is evaluated in every
 * counting cycle against the ports selected then, so switching ports mid-measurement reads what the hardware
 * would. A 4066 switch picks the ports (C64 §4.4): CIA1 PA6 joins port 1, PA7 port 2; neither reads $FF, and
 * both put the two ports' resistances in parallel (the readme's r = 1 / (1/r1 + 1/r2)).
 *
 * The 1351 answers only after it has seen the SID's discharge pulses for a while: its developer's guide asks
 * for the port to be selected more than 1.6 ms first. Here it needs `C64_1351_SYNC` consecutive discharges
 * begun with its port selected (4: 1.56 ms between the first and the fourth); before that it does not drive
 * the line, which reads as nothing attached.
 */

#define C64_POT_NONE 0x100u
#define C64_POT_PADDLES 1u
#define C64_POT_1351 2u
#define C64_1351_SYNC 4u

static uint16_t c64PotValue[2][2]; /* [port][axis]: the count the device crosses at, or C64_POT_NONE */
static uint8_t c64PotKind[2];      /* what is plugged in: 0 nothing on the POT lines (a joystick), 1 paddles, 2 1351 */
static uint8_t c64PotSync[2];      /* the 1351: discharges begun while its port was selected, in a row */
static uint16_t c64PotPhase;       /* the cycle of the 512-cycle measurement */
static uint8_t c64PotLatch[2];     /* POTX, POTY */
static uint8_t c64PotLatched;      /* the axes latched in this measurement */
static uint32_t c64PotReads;       /* CPU reads of POTX/POTY (the host hides its pointer while software reads) */

static void c64PotReset(void) {
  for (int p = 0; p < 2; p++) {
    c64PotKind[p] = 0;
    c64PotSync[p] = 0;
    c64PotValue[p][0] = C64_POT_NONE;
    c64PotValue[p][1] = C64_POT_NONE;
  }
  c64PotPhase = 0;
  c64PotLatch[0] = 0xFF;
  c64PotLatch[1] = 0xFF;
  c64PotLatched = 0;
  c64PotReads = 0;
}

/* The ports the 4066 joins to the SID: bit 0 port 1 (PA6 high), bit 1 port 2 (PA7 high) */
static inline uint8_t c64PotSelected(void) {
  const uint8_t pa = cia6526PortA(&c64Cia1);
  return (uint8_t)(((pa >> 6) & 1u) | ((pa >> 6) & 2u));
}

/* The count a port's device crosses at on `axis`, if it drives the line now */
static inline uint32_t c64PotPortValue(int port, int axis) {
  if (c64PotKind[port] == C64_POT_1351 && c64PotSync[port] < C64_1351_SYNC) return C64_POT_NONE;
  return c64PotValue[port][axis];
}

/* The count the selected ports cross at together: one device's, or two resistances in parallel */
static inline uint32_t c64PotEffective(uint8_t selected, int axis) {
  const uint32_t v1 = (selected & 1u) ? c64PotPortValue(0, axis) : C64_POT_NONE;
  const uint32_t v2 = (selected & 2u) ? c64PotPortValue(1, axis) : C64_POT_NONE;
  if (v1 == C64_POT_NONE) return v2;
  if (v2 == C64_POT_NONE) return v1;
  return v1 + v2 ? (v1 * v2) / (v1 + v2) : 0;
}

/* One phi2 cycle of the measurement */
static inline void c64PotTick(void) {
  const uint16_t phase = c64PotPhase;
  c64PotPhase = (uint16_t)((phase + 1u) & 511u);
  if (phase == 0) {
    /* --- A discharge begins: the 1351 on a selected port sees it */
    const uint8_t selected = c64PotSelected();
    for (int p = 0; p < 2; p++) {
      c64PotSync[p] = (selected & (1u << p)) ? (uint8_t)(c64PotSync[p] < 255 ? c64PotSync[p] + 1 : 255) : 0;
    }
    c64PotLatched = 0;
    return;
  }
  if (phase < 256 || c64PotLatched == 3) return;
  if (!c64PotKind[0] && !c64PotKind[1]) {
    /* --- Nothing on either port's POT lines: no pin ever crosses */
    c64PotLatch[0] = c64PotLatch[1] = 0xFF;
    c64PotLatched = 3;
    return;
  }
  const uint32_t count = phase - 256u;
  const uint8_t selected = c64PotSelected();
  for (int axis = 0; axis < 2; axis++) {
    if (c64PotLatched & (1u << axis)) continue;
    const uint32_t crossing = c64PotEffective(selected, axis);
    if (crossing <= count || count == 255) {
      c64PotLatch[axis] = (uint8_t)(crossing <= count ? count : 0xFF);
      c64PotLatched |= (uint8_t)(1u << axis);
    }
  }
}

/* What is plugged into control port `port` (1 or 2) as far as the POT lines see: 0 nothing (or a joystick),
   1 paddles, 2 a 1351 mouse (proportional mode). A new device starts unsynchronised. */
void c64SetPotDevice(uint32_t port, uint32_t kind) {
  const int p = port == 2 ? 1 : 0;
  c64PotKind[p] = (uint8_t)(kind <= C64_POT_1351 ? kind : 0);
  c64PotSync[p] = 0;
  if (!c64PotKind[p]) c64PotValue[p][0] = c64PotValue[p][1] = C64_POT_NONE;
}

/* The counts control port `port`'s device crosses at: `x` on POTX, `y` on POTY (0-255; 256: it does not
   drive that line) */
void c64SetPot(uint32_t port, uint32_t x, uint32_t y) {
  const int p = port == 2 ? 1 : 0;
  c64PotValue[p][0] = (uint16_t)(x > 255u ? C64_POT_NONE : x);
  c64PotValue[p][1] = (uint16_t)(y > 255u ? C64_POT_NONE : y);
}

uint32_t c64GetPotReads(void) { return c64PotReads; }

/* A CPU read of POTX ($19) or POTY ($1A) */
static inline uint8_t c64PotRead(uint8_t reg) {
  c64PotReads++;
  return c64PotLatch[reg == 0x1A ? 1 : 0];
}
