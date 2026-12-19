/*
 * The expansion cards (`dev/plans/TEC1G_PLAN.md` §3.9, D16): compiled in, fitted by the configuration
 * (`tec1gSetCards`, a bit per card; a host setting the machine restarts for). A port the board's decoders leave to the
 * connectors (F8h-FDh, 05h/06h, 07h/87h) reaches each fitted card in turn; the first that claims a read answers it.
 * Cards keep their state in the core, so state files and replays carry them.
 */

#define TEC1G_CARD_TEST 0x01u
#define TEC1G_CARD_RTC 0x02u
#define TEC1G_CARD_SD 0x04u

static uint32_t tec1gCardsFitted;

#include "cards/card-test.c"
#include "cards/card-rtc.c"
#include "cards/card-sd.c"

static uint8_t tec1gCardsRead(uint16_t address, uint8_t device, uint8_t *value) {
  (void)device;
  if ((tec1gCardsFitted & TEC1G_CARD_TEST) && tec1gTestCardRead(address, value)) return 1u;
  if ((tec1gCardsFitted & TEC1G_CARD_RTC) && tec1gRtcCardRead(address, value)) return 1u;
  if ((tec1gCardsFitted & TEC1G_CARD_SD) && tec1gSdCardRead(address, value)) return 1u;
  return 0u;
}

static void tec1gCardsWrite(uint16_t address, uint8_t device, uint8_t value) {
  (void)device;
  if (tec1gCardsFitted & TEC1G_CARD_TEST) tec1gTestCardWrite(address, value);
  if (tec1gCardsFitted & TEC1G_CARD_RTC) tec1gRtcCardWrite(address, value);
  if (tec1gCardsFitted & TEC1G_CARD_SD) tec1gSdCardWrite(address, value);
}

/* A card waits for the host (the SD card's sector): the frame and the debug loop stop until it answers */
static uint8_t tec1gCardsHostWaiting(void) {
  return (uint8_t)((tec1gCardsFitted & TEC1G_CARD_SD) && zxSdGetHostCommand() != ZX_SD_HOST_COMMAND_NONE);
}

/* RESET (the board's /RSET): every card's latches */
static void tec1gCardsReset(void) {
  tec1gTestCardReset();
  tec1gRtcCardReset();
  tec1gSdCardReset();
}

/* Power-on: the cards' chips start afresh (the RTC's battery keeps it, so it is not here) */
static void tec1gCardsPowerOn(void) { tec1gSdCardPowerOn(); }

/* The end of a frame: the RTC keeps its seconds current */
static void tec1gCardsEndFrame(void) {
  if (tec1gCardsFitted & TEC1G_CARD_RTC) rtcAdvance();
}

void tec1gSetCards(uint32_t cards) {
  /* A card fitted now starts its time base from the present */
  if ((cards & TEC1G_CARD_RTC) && !(tec1gCardsFitted & TEC1G_CARD_RTC)) rtcLastTacts = tec1gMonoTacts;
  tec1gCardsFitted = cards & (TEC1G_CARD_TEST | TEC1G_CARD_RTC | TEC1G_CARD_SD);
}
uint32_t tec1gGetCards(void) { return tec1gCardsFitted; }
