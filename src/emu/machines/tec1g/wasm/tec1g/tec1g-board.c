/*
 * The TEC-1G's configuration as data (`dev/plans/TEC1G_PLAN.md` §3.4, §5.1, D9, D10): the ROM chip in U7 and its
 * switches, the NMI jumper JP1, the CONFIG DIP switches, G.INPUT, the cartridge line, what sits in U9, and the
 * joystick. The host sets these through `tec1gSetBoard`, `tec1gSetSwitches` and `tec1gSetConfig`; they are part
 * of the machine state. Sources are the research pack `dev/research/tec-1g/README.md` (RP §n).
 *
 * When each setting takes effect, as on the board where it matters and at RESET where a change under a running CPU
 * would only crash it (§3.4):
 *   the chip, U9                  at power-on (the host uploads the images)
 *   SW3 (ROM Lo/Hi), SW4 (SELECT)  at the next RESET (the board's switches act at once; Klive's choice, D9)
 *   JP1, CONFIG, G.INPUT, CART    at once (DIP switches and jumpers read live through port 03h, RP §5.2)
 */

/* The NMI jumper JP1 (RP §8): KB is the keypad's /KDA, HALT the CPU's /HALT, None leaves /NMI pulled up */
#define TEC1G_NMI_KEYPAD 0u
#define TEC1G_NMI_HALT 1u
#define TEC1G_NMI_NONE 2u

/* U9, the expansion socket (RP §4.4): empty (reads FFh), a 32K RAM (A14 = EXPAND), or a ROM image */
#define TEC1G_U9_EMPTY 0u
#define TEC1G_U9_RAM 1u
#define TEC1G_U9_ROM 2u

/* The CONFIG DIP switch bits as port 03h reads them (RP §5.2): K matrix keyboard, P protect, E expand */
#define TEC1G_CONFIG_K 0x01u
#define TEC1G_CONFIG_P 0x02u
#define TEC1G_CONFIG_E 0x04u

/* What the host asks for */
static uint32_t tec1gTargetChipSize = 0x8000u;
static uint32_t tec1gTargetU9Size;
static uint8_t tec1gTargetU9 = TEC1G_U9_EMPTY;
static uint8_t tec1gTargetRomA14;
static uint8_t tec1gTargetRomA15;

/* The board in use */
static uint32_t tec1gChipSize = 0x8000u;
static uint32_t tec1gU9Size;
static uint8_t tec1gU9 = TEC1G_U9_EMPTY;
/* SW3 and SW4 as the ROM sees them since the last RESET: 1 = the address line high */
static uint8_t tec1gRomA14;
static uint8_t tec1gRomA15;
static uint8_t tec1gNmiSource = TEC1G_NMI_NONE;
static uint8_t tec1gConfig;
static uint8_t tec1gGInput;
static uint8_t tec1gCart;
static uint8_t tec1gJoystick;

static void tec1gApplyBoard(void) {
  tec1gChipSize = tec1gTargetChipSize;
  tec1gU9 = tec1gTargetU9;
  tec1gU9Size = tec1gTargetU9Size;
}

static void tec1gApplySwitches(void) {
  tec1gRomA14 = tec1gTargetRomA14;
  tec1gRomA15 = tec1gTargetRomA15;
}

static uint32_t tec1gValidChip(uint32_t size) {
  switch (size) {
    case 0x0800u:
    case 0x1000u:
    case 0x2000u:
    case 0x4000u:
    case 0x8000u:
    case 0x10000u:
      return size;
    default:
      return 0x8000u;
  }
}

/* The chip in U7 (2K-64K) and what U9 holds (`u9Size` for a ROM: 2K-32K); from the next power-on */
void tec1gSetBoard(uint32_t chipSize, uint32_t u9, uint32_t u9Size) {
  tec1gTargetChipSize = tec1gValidChip(chipSize);
  tec1gTargetU9 = u9 <= TEC1G_U9_ROM ? (uint8_t)u9 : TEC1G_U9_EMPTY;
  tec1gTargetU9Size = u9 == TEC1G_U9_RAM ? 0x8000u : (u9Size >= 0x800u && u9Size <= 0x8000u ? u9Size : 0x8000u);
}

/* SW3 (ROM A14, or A11 of a 2732) and SW4 (ROM A15): from the next RESET */
void tec1gSetRomSwitches(uint32_t a14, uint32_t a15) {
  tec1gTargetRomA14 = a14 ? 1u : 0u;
  tec1gTargetRomA15 = a15 ? 1u : 0u;
}

/* JP1, the CONFIG switches (bits K, P, E), G.INPUT, the cartridge line and the joystick: at once */
void tec1gSetConfig(uint32_t nmiSource, uint32_t config, uint32_t gInput, uint32_t cart, uint32_t joystick) {
  tec1gNmiSource = nmiSource <= TEC1G_NMI_NONE ? (uint8_t)nmiSource : TEC1G_NMI_NONE;
  tec1gConfig = (uint8_t)(config & 0x07u);
  tec1gGInput = gInput ? 1u : 0u;
  tec1gCart = cart ? 1u : 0u;
  tec1gJoystick = joystick ? 1u : 0u;
}

uint32_t tec1gGetChipSize(void) { return tec1gChipSize; }
uint32_t tec1gGetRomA14(void) { return tec1gRomA14; }
uint32_t tec1gGetRomA15(void) { return tec1gRomA15; }
uint32_t tec1gGetPendingRomA14(void) { return tec1gTargetRomA14; }
uint32_t tec1gGetPendingRomA15(void) { return tec1gTargetRomA15; }
uint32_t tec1gGetNmiSource(void) { return tec1gNmiSource; }
uint32_t tec1gGetConfig(void) { return tec1gConfig; }
uint32_t tec1gGetU9(void) { return tec1gU9; }
