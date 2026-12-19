/*
 * The test card (`dev/plans/TEC1G_PLAN.md` §3.9, D16): one register at port F8h that reads back what was written,
 * inverted, so a test can tell the card from the open bus (FFh) and from a stuck latch. It proves the card hooks
 * (fitting, the port path, RESET, state); no menu offers it.
 */

static uint8_t tec1gTestCardRegister;

static void tec1gTestCardReset(void) { tec1gTestCardRegister = 0u; }

static uint8_t tec1gTestCardRead(uint16_t address, uint8_t *value) {
  if ((address & 0xffu) != 0xf8u) return 0u;
  *value = (uint8_t)~tec1gTestCardRegister;
  return 1u;
}

static void tec1gTestCardWrite(uint16_t address, uint8_t value) {
  if ((address & 0xffu) == 0xf8u) tec1gTestCardRegister = value;
}
