/*
 * The board profile (`dev/plans/TEC1_PLAN.md` §2, §5.1, D3): what differs between the TEC-1 revisions, as
 * data. The host sets it before a power-on (`tec1HardReset`); it is part of the machine state.
 *
 *   model  board                           memory                 ports   Shift  JMON resistor
 *   0      TEC-1, TEC-1A                   2K map, 16K mirror     07h     no     no
 *   1      TEC-1B                          2K map, 16K mirror     07h     yes    no
 *   2      TEC-1B Rev.1, 1C, 1D            2K map, no mirror      0Fh     yes    yes
 *   3      TEC-1F in 8K mode               8K ROM, 8K RAM         0Fh     yes    yes
 *
 * Sources (RP = `dev/research/tec-1/README.md`): the memory maps RP §4 (TE10 p67, TN-MEM, MAME); the
 * 16-port decode from the 1B Rev.1 on RP §5 (TN-IO, PCB-HIST); Shift from the 1B RP §6 (TE14 p10); the
 * resistor, standard from the 1B Rev.1, RP §6 (PCB-HIST). The TEC-1F's decoder width is open question Q3:
 * 0Fh, as the 1D, until its schematic says otherwise.
 */

#define TEC1_MODEL_TEC1 0u
#define TEC1_MODEL_TEC1B 1u
#define TEC1_MODEL_TEC1D 2u
#define TEC1_MODEL_TEC1F 3u

/* The ROM socket (§3.5): a 2716, a 2732 (two monitors, A11 on the MON SELECT switch) or the 1F's 8K */
#define TEC1_SOCKET_2716 0u
#define TEC1_SOCKET_2732 1u
#define TEC1_SOCKET_8K 2u

/* What the host asks for; it takes effect at the next power-on */
static uint8_t tec1TargetModel = TEC1_MODEL_TEC1D;
static uint8_t tec1TargetSocket = TEC1_SOCKET_2732;
static uint8_t tec1TargetExpansionRam;
static uint8_t tec1TargetUtilitiesRom;

/* The board in use */
static uint8_t tec1Model = TEC1_MODEL_TEC1D;
static uint8_t tec1Socket = TEC1_SOCKET_2732;
static uint8_t tec1Mirror16k;
static uint8_t tec1PortMask = 0x0fu;
static uint8_t tec1ShiftFitted = 1u;
static uint8_t tec1ResistorFitted = 1u;
static uint8_t tec1Memory8k;
/* The 2K RAM in the expansion socket at 1000h (D6) */
static uint8_t tec1ExpansionRam;
/* A utilities ROM image at 3800h (D6; the user's file) */
static uint8_t tec1UtilitiesRom;
/*
 * The 2732's MON SELECT switch: 1 leaves A11 high (pin 21 pulled up), the upper half, MON-1B; 0 grounds it,
 * the lower half, MON-2 (TE14 p12). The board says to switch it with RESET held, so it takes effect at the
 * next reset.
 */
static uint8_t tec1TargetMonSelect = 1u;
static uint8_t tec1MonSelect = 1u;

static void tec1ApplyBoard(void) {
  tec1Model = tec1TargetModel;
  tec1Socket = tec1TargetSocket;
  tec1Mirror16k = tec1Model <= TEC1_MODEL_TEC1B ? 1u : 0u;
  tec1PortMask = tec1Model <= TEC1_MODEL_TEC1B ? 0x07u : 0x0fu;
  tec1ShiftFitted = tec1Model >= TEC1_MODEL_TEC1B ? 1u : 0u;
  tec1ResistorFitted = tec1Model >= TEC1_MODEL_TEC1D ? 1u : 0u;
  tec1Memory8k = tec1Model == TEC1_MODEL_TEC1F ? 1u : 0u;
  tec1ExpansionRam = tec1Memory8k ? 0u : tec1TargetExpansionRam;
  tec1UtilitiesRom = tec1Memory8k ? 0u : tec1TargetUtilitiesRom;
}

void tec1SetBoard(uint32_t model, uint32_t socket, uint32_t expansionRam, uint32_t utilitiesRom) {
  tec1TargetModel = model <= TEC1_MODEL_TEC1F ? (uint8_t)model : TEC1_MODEL_TEC1D;
  tec1TargetSocket = socket <= TEC1_SOCKET_8K ? (uint8_t)socket : TEC1_SOCKET_2716;
  tec1TargetExpansionRam = expansionRam ? 1u : 0u;
  tec1TargetUtilitiesRom = utilitiesRom ? 1u : 0u;
}

uint32_t tec1GetModel(void) { return tec1Model; }
uint32_t tec1GetPortMask(void) { return tec1PortMask; }
void tec1SetMonSelect(uint32_t high) { tec1TargetMonSelect = high ? 1u : 0u; }
uint32_t tec1GetMonSelect(void) { return tec1MonSelect; }
