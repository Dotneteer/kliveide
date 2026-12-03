/*
 * The C64's keyboard and the CIA pins it shares (`dev/plans/commodore/C64.md` §5). Klive's own code,
 * written from `dev/research/commodore/C64_SYSTEM.md` §3.6, §4 (cited as C64 §n). Part of `c64.c`'s
 * translation unit.
 *
 * The matrix (C64 §4.1) is passive: a key joins a CIA1 port A line (written to $DC00) to a port B line
 * (read from $DC01), so a line driven low on either side pulls the other side low. The joysticks (C64 §4.2)
 * ground CIA1's lines: port 1's on PB0-PB4, port 2's on PA0-PA4 (up, down, left, right, fire), so they
 * share the matrix's lines and a joystick reads as keys and keys as a joystick.
 */

/* Pressed keys: bit `pb` of `c64KeyMatrix[pa]` is the key on PA line `pa` and PB line `pb` */
static uint8_t c64KeyMatrix[8];

/* The control ports' joystick switches, active high in CIA order: bit 0 up, 1 down, 2 left, 3 right, 4 fire */
static uint8_t c64Joystick[2];

static void c64ClearKeys(void) {
  for (int i = 0; i < 8; i++) c64KeyMatrix[i] = 0;
  c64Joystick[0] = 0;
  c64Joystick[1] = 0;
}

/* Presses or releases the key at port A line `pa` (0-7) and port B line `pb` (0-7) */
void c64SetKey(uint32_t pa, uint32_t pb, uint32_t down) {
  const uint8_t bit = (uint8_t)(1u << (pb & 7u));
  if (down) c64KeyMatrix[pa & 7u] |= bit;
  else c64KeyMatrix[pa & 7u] &= (uint8_t)~bit;
  c64UpdateLightPen(); /* a key on PB4 pulls the light-pen line (VIC-II §5.3) */
}

/* Holds exactly these switches of the joystick in control port `port` (1 or 2), bit 0 up ... bit 4 fire */
void c64SetJoystick(uint32_t port, uint32_t bits) {
  c64Joystick[port == 2 ? 1 : 0] = (uint8_t)(bits & 0x1Fu);
  c64UpdateLightPen(); /* port 1's fire is PB4, the light-pen line */
}

void c64ReleaseAllKeys(void) {
  c64ClearKeys();
  c64UpdateLightPen();
}

/*
 * CIA1's external pin levels, from the matrix and the lines the CIA drives. A line the CIA drives low is a
 * strong low; a line it drives high, or leaves as an input, is only pulled up, so a pressed key joins it to
 * whatever the other side carries (the CIA reads a port as its own drive AND the pin, `cia6526PortA`). The
 * low spreads through every chain of pressed keys: with three keys at three corners of a rectangle the fourth
 * reads as pressed (ghosting, C64 §4.1), and a key can pull a line the CIA drives high low.
 */
static void c64UpdateCia1Pins(void) {
  /* --- The joysticks' switches ground their lines: strong lows from outside */
  const uint8_t joyA = c64Joystick[1];
  const uint8_t joyB = c64Joystick[0];
  uint8_t any = 0;
  for (int line = 0; line < 8; line++) any |= c64KeyMatrix[line];
  if (!any) {
    c64Cia1.paIn = (uint8_t)~joyA;
    c64Cia1.pbIn = (uint8_t)~joyB;
    return;
  }
  const uint8_t ownLowA = (uint8_t)~cia6526DrivenA(&c64Cia1);
  const uint8_t ownLowB = (uint8_t)~cia6526DrivenB(&c64Cia1);
  uint8_t lowA = (uint8_t)(ownLowA | joyA);
  uint8_t lowB = (uint8_t)(ownLowB | joyB);
  for (;;) {
    uint8_t nextB = lowB;
    for (int line = 0; line < 8; line++) {
      if (lowA & (1u << line)) nextB |= c64KeyMatrix[line];
    }
    uint8_t nextA = lowA;
    for (int line = 0; line < 8; line++) {
      if (c64KeyMatrix[line] & nextB) nextA |= (uint8_t)(1u << line);
    }
    if (nextA == lowA && nextB == lowB) break;
    lowA = nextA;
    lowB = nextB;
  }
  /* --- The pins carry only what the outside pulls; the CIA ANDs its own drive in when it reads */
  c64Cia1.paIn = (uint8_t)~((lowA & (uint8_t)~ownLowA) | joyA);
  c64Cia1.pbIn = (uint8_t)~((lowB & (uint8_t)~ownLowB) | joyB);
}

/*
 * CIA2's external pin levels: PA6/PA7 read the serial bus's CLK and DATA lines (C64 §3.6), which only
 * the C64 itself pulls low while no drive is attached (PA4/PA5, through inverting drivers)
 */
/* What CIA2 pulls on the IEC bus: PA3 ATN, PA4 CLK, PA5 DATA through the 7406 inverters (1 = pull low); an input pin
   floats high, so it pulls its line too, as on the board (DRIVE_1541.md §2) */
static void c64IecFromCia2(void) {
  const uint8_t paDriven = cia6526DrivenA(&c64Cia2);
  c64Iec.hostAtn = (uint8_t)((paDriven >> 3) & 1u);
  c64Iec.hostClk = (uint8_t)((paDriven >> 4) & 1u);
  c64Iec.hostData = (uint8_t)((paDriven >> 5) & 1u);
}

/* CIA2's port A inputs: PA6 CLK in, PA7 DATA in, the bus lines' levels with every device's pulls */
static void c64UpdateCia2Pins(void) {
  c64IecFromCia2();
  uint8_t pa = 0xFF;
  if (!iecClkLine(&c64Iec, c64BusDrive())) pa &= (uint8_t)~0x40;
  if (!iecDataLine(&c64Iec, c64BusDrive())) pa &= (uint8_t)~0x80;
  c64Cia2.paIn = pa;
  c64Cia2.pbIn = 0xFF;
}
