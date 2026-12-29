/*
 * The VIC-20's keyboard and the two VIAs' pins (`dev/plans/commodore/VIC20.md` §4, step 9c). Klive's own code,
 * written from `dev/research/commodore/VIC20.md` §4 (cited as VIC20 §n). Part of `vic20.c`'s translation unit.
 *
 * VIA1 ($9110, its interrupt on /NMI): PA0 serial CLK in, PA1 serial DATA in, PA2-PA5 the joystick, PA6 the cassette
 * switch, PA7 serial ATN out; CA1 RESTORE. VIA2 ($9120, on /IRQ): port B drives the keyboard's lines, port A reads
 * them; CA2 serial CLK out, CB2 serial DATA out. The three serial outputs go through inverters: a pin that is high
 * pulls its line low.
 *
 * PA5, the joystick's button, is the VIC's light pen input too: whatever pulls it low, VIA1 itself included, latches the
 * beam (VIC20 §2.6).
 *
 * The control port (VIC20 §2.6, §4.1) takes one device: a joystick, whose five switches ground VIA1's PA2 (up), PA3 (down),
 * PA4 (left) and PA5 (fire) and VIA2's PB7 (right), the keyboard's line 7 too; two paddles on the VIC's POT inputs, whose
 * buttons are left and right; or a light pen.
 *
 * The cassette switch reads the deck of `vic20-tape.c`.
 */

/* Pressed keys: bit `pa` of `vic20KeyMatrix[pb]` joins VIA2's port B line `pb` to its port A line `pa` */
static uint8_t vic20KeyMatrix[8];

static void vic20ClearKeys(void) {
  for (int i = 0; i < 8; i++) vic20KeyMatrix[i] = 0;
}

/* Presses or releases the key at port B line `pb` and port A line `pa` */
void vic20SetKey(uint32_t pb, uint32_t pa, uint32_t down) {
  const uint8_t bit = (uint8_t)(1u << (pa & 7u));
  if (down) vic20KeyMatrix[pb & 7u] |= bit;
  else vic20KeyMatrix[pb & 7u] &= (uint8_t)~bit;
}

void vic20ReleaseAllKeys(void) { vic20ClearKeys(); }

/* The light pen's line as the control port drives it: 1 pulls it low */
static uint8_t vic20PenLow;

/* The control port's switches that are closed: VIC20_JOY_* */
#define VIC20_JOY_UP 0x01u
#define VIC20_JOY_DOWN 0x02u
#define VIC20_JOY_LEFT 0x04u
#define VIC20_JOY_RIGHT 0x08u
#define VIC20_JOY_FIRE 0x10u
static uint8_t vic20Joystick;

static void vic20UpdatePen(void) {
  vic20Vic.penLow = (uint8_t)(vic20PenLow | (vic20Joystick >> 4) | ((uint8_t)(vic20Via1.ddra & (uint8_t)~vic20Via1.ora) >> 5 & 1u));
}

void vic20SetLightPen(uint32_t low) {
  vic20PenLow = (uint8_t)(low != 0);
  vic20UpdatePen();
}

void vic20SetJoystick(uint32_t switches) {
  vic20Joystick = (uint8_t)(switches & 0x1Fu);
  vic20UpdatePen();
}

/* Holds a light pen at a dot of the frame buffer, whose line then falls as the beam passes; out of the buffer: no pen */
void vic20SetLightPenAt(uint32_t x, uint32_t row) { vic6561SetPen(&vic20Vic, x, row); }

/*
 * The paddles (V5): a measurement takes 512 cycles, as `VIC20/paddlescope` samples it, and is taken to work as the SID's
 * (`c64-pot.c`): 256 cycles discharge the capacitors, then a counter runs until each input crosses the threshold, and stops at
 * 255 on an input with nothing on it. Where the measurement stands at power-on, and the split into halves, no source gives
 */
#define VIC20_POT_NONE 0x100u
static uint16_t vic20PotValue[2]; /* the count each input crosses at, or VIC20_POT_NONE */
static uint16_t vic20PotPhase;
static uint8_t vic20PotDone;      /* the inputs latched in this measurement */
static uint32_t vic20PotReads;    /* CPU reads of the POT registers: the host hides its pointer while a program uses them */

static inline void vic20PotTick(void) {
  const uint32_t phase = vic20PotPhase;
  vic20PotPhase = (uint16_t)((phase + 1u) & 511u);
  if (phase < 256u) {
    vic20PotDone = 0;
    return;
  }
  if (vic20PotDone == 3u) return;
  const uint32_t count = phase - 256u;
  for (uint32_t i = 0; i < 2u; i++) {
    if ((vic20PotDone & (1u << i)) || (vic20PotValue[i] > count && count != 255u)) continue;
    vic20Vic.pot[i] = (uint8_t)count;
    vic20PotDone |= (uint8_t)(1u << i);
  }
}

/* Turns the paddles: the counts POT X and POT Y cross at, 0 to 255; more: nothing on that input */
void vic20SetPot(uint32_t x, uint32_t y) {
  vic20PotValue[0] = (uint16_t)(x > 255u ? VIC20_POT_NONE : x);
  vic20PotValue[1] = (uint16_t)(y > 255u ? VIC20_POT_NONE : y);
}
uint32_t vic20GetPotReads(void) { return vic20PotReads; }

/* An empty control port, at power-on */
static void vic20UnplugPort(void) {
  vic20PenLow = 0;
  vic20Joystick = 0;
  vic20SetPot(VIC20_POT_NONE, VIC20_POT_NONE);
  vic20PotPhase = 0;
  vic20PotDone = 0;
  vic20PotReads = 0;
  vic20Vic.pot[0] = vic20Vic.pot[1] = 0xFF;
}

/* RESTORE grounds VIA1's CA1; the KERNAL lets that edge raise the VIA's interrupt, which is the CPU's /NMI */
void vic20SetRestore(uint32_t down) { via6522SetCa1(&vic20Via1, (uint8_t)!down); }

/*
 * VIA2's pins from the matrix: a low spreads through every chain of pressed keys, either way, so three keys at a
 * rectangle's corners read as four (ghosting), as on the C64 (`c64-input.c`). Joystick right grounds line 7 from outside
 */
static void vic20UpdateVia2Pins(void) {
  const uint8_t right = (vic20Joystick & VIC20_JOY_RIGHT) ? 0x80u : 0u;
  uint8_t any = 0;
  for (int line = 0; line < 8; line++) any |= vic20KeyMatrix[line];
  if (!any) {
    via6522SetPortA(&vic20Via2, 0xFF);
    via6522SetPortB(&vic20Via2, (uint8_t)~right);
    return;
  }
  const uint8_t ownLowA = (uint8_t)~(vic20Via2.ora | (uint8_t)~vic20Via2.ddra);
  const uint8_t ownLowB = (uint8_t)~via6522DrivenB(&vic20Via2);
  uint8_t lowA = ownLowA;
  uint8_t lowB = ownLowB | right;
  for (;;) {
    uint8_t nextA = lowA;
    for (int line = 0; line < 8; line++) {
      if (lowB & (1u << line)) nextA |= vic20KeyMatrix[line];
    }
    uint8_t nextB = lowB;
    for (int line = 0; line < 8; line++) {
      if (vic20KeyMatrix[line] & nextA) nextB |= (uint8_t)(1u << line);
    }
    if (nextA == lowA && nextB == lowB) break;
    lowA = nextA;
    lowB = nextB;
  }
  /* --- The pins carry only what the outside pulls: the VIA joins its own drive when it reads */
  via6522SetPortA(&vic20Via2, (uint8_t)~(lowA & (uint8_t)~ownLowA));
  via6522SetPortB(&vic20Via2, (uint8_t)~((lowB & (uint8_t)~ownLowB) | right));
}

/* What the VIAs pull on the serial bus. An input pin floats high, so it pulls its line too, through the inverter */
static void vic20IecFromVias(void) {
  vic20Iec.hostAtn = (uint8_t)(((vic20Via1.ora | (uint8_t)~vic20Via1.ddra) >> 7) & 1u);
  vic20Iec.hostClk = via6522Ca2(&vic20Via2);
  vic20Iec.hostData = via6522Cb2(&vic20Via2);
}

/* VIA1's port A pins: the serial lines' levels, the control port, the cassette switch; the user port released */
static void vic20UpdateVia1Pins(void) {
  vic20IecFromVias();
  uint8_t pa = 0xFF;
  if (!iecClkLine(&vic20Iec, vic20BusDrive())) pa &= (uint8_t)~0x01u;
  if (!iecDataLine(&vic20Iec, vic20BusDrive())) pa &= (uint8_t)~0x02u;
  pa &= (uint8_t)~((vic20Joystick & (VIC20_JOY_UP | VIC20_JOY_DOWN | VIC20_JOY_LEFT)) << 2);
  if (vic20PenLow | vic20Vic.penSees | (vic20Joystick & VIC20_JOY_FIRE)) pa &= (uint8_t)~0x20u;
  if (vic20Tape.mode != CBM_TAPE_EMPTY) pa &= (uint8_t)~0x40u;
  via6522SetPortA(&vic20Via1, pa);
}
