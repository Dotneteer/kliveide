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
 * Not here yet: the joystick, the paddles and the light pen's place under the mouse (step 9g), the Datasette (step 9i).
 * Their lines are released.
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

static void vic20UpdatePen(void) {
  vic20Vic.penLow = (uint8_t)(vic20PenLow | ((uint8_t)(vic20Via1.ddra & (uint8_t)~vic20Via1.ora) >> 5 & 1u));
}

void vic20SetLightPen(uint32_t low) {
  vic20PenLow = (uint8_t)(low != 0);
  vic20UpdatePen();
}

/* RESTORE grounds VIA1's CA1; the KERNAL lets that edge raise the VIA's interrupt, which is the CPU's /NMI */
void vic20SetRestore(uint32_t down) { via6522SetCa1(&vic20Via1, (uint8_t)!down); }

/*
 * VIA2's pins from the matrix: a low spreads through every chain of pressed keys, either way, so three keys at a
 * rectangle's corners read as four (ghosting), as on the C64 (`c64-input.c`)
 */
static void vic20UpdateVia2Pins(void) {
  uint8_t any = 0;
  for (int line = 0; line < 8; line++) any |= vic20KeyMatrix[line];
  if (!any) {
    via6522SetPortA(&vic20Via2, 0xFF);
    via6522SetPortB(&vic20Via2, 0xFF);
    return;
  }
  const uint8_t ownLowA = (uint8_t)~(vic20Via2.ora | (uint8_t)~vic20Via2.ddra);
  const uint8_t ownLowB = (uint8_t)~via6522DrivenB(&vic20Via2);
  uint8_t lowA = ownLowA;
  uint8_t lowB = ownLowB;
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
  via6522SetPortB(&vic20Via2, (uint8_t)~(lowB & (uint8_t)~ownLowB));
}

/* What the VIAs pull on the serial bus. An input pin floats high, so it pulls its line too, through the inverter */
static void vic20IecFromVias(void) {
  vic20Iec.hostAtn = (uint8_t)(((vic20Via1.ora | (uint8_t)~vic20Via1.ddra) >> 7) & 1u);
  vic20Iec.hostClk = via6522Ca2(&vic20Via2);
  vic20Iec.hostData = via6522Cb2(&vic20Via2);
}

/* VIA1's port A pins: the serial lines' levels, the light pen; the joystick, the cassette switch and the user port released */
static void vic20UpdateVia1Pins(void) {
  vic20IecFromVias();
  uint8_t pa = 0xFF;
  if (!iecClkLine(&vic20Iec, vic20BusDrive())) pa &= (uint8_t)~0x01u;
  if (!iecDataLine(&vic20Iec, vic20BusDrive())) pa &= (uint8_t)~0x02u;
  if (vic20PenLow) pa &= (uint8_t)~0x20u;
  via6522SetPortA(&vic20Via1, pa);
}
