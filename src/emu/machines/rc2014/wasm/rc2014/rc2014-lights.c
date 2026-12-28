/*
 * The board strip's lights, on the shared light model (`common/wasm/indicators.c`). HALT and RAM are the
 * states of lines on the bus, which no kit shows (plan §3.8):
 *
 *   0 HALT    /HALT low
 *   1 CF      the Compact Flash card at work
 *   2 RAM     PAGE = 1: RAM is at 0000h, where the ROM was
 *   3-10      the Digital I/O module's LEDs, bit 0 first (RP §10)
 */

#define RC2014_LIGHT_HALT 0x01u
#define RC2014_LIGHT_CF 0x02u
#define RC2014_LIGHT_RAM 0x04u
#define RC2014_LIGHT_DIGITAL_SHIFT 3u

#define IND_EXPORT_PREFIX rc2014
#define IND_LIGHT_COUNT 11u
#define IND_DUTY_REF 0.25
#define IND_FLOOR 0.04
#define IND_PERSIST_K 0.6321205588285577
#include "../../../common/wasm/indicators.c"

/* Switches lights on or off, now */
static void rc2014SetLights(uint32_t mask, uint8_t on) {
  uint32_t lit = on ? (indLitSet[0] | mask) : (indLitSet[0] & ~mask);
  if (lit != indLitSet[0]) indSetLit(&lit, rc2014FrameTacts);
}

/*
 * The Digital I/O module: eight LEDs behind a latch, eight push buttons that read 1 while pressed (RP §10). Nothing resets
 * the latch, so the LEDs stay as they are at a RESET. ASSUMED: they are dark at power-on; the real latch comes up at random.
 */
static uint8_t rc2014DigitalLatch;
static uint8_t rc2014DigitalButtons;

static void rc2014DigitalWrite(uint8_t value) {
  const uint32_t all = 0xffu << RC2014_LIGHT_DIGITAL_SHIFT;
  const uint32_t lit = (indLitSet[0] & ~all) | ((uint32_t)value << RC2014_LIGHT_DIGITAL_SHIFT);
  rc2014DigitalLatch = value;
  if (lit != indLitSet[0]) indSetLit(&lit, rc2014FrameTacts);
}

uint32_t rc2014DigitalGetLeds(void) { return rc2014DigitalLatch; }
/* The buttons the user holds, a bit each */
void rc2014DigitalSetButtons(uint32_t buttons) { rc2014DigitalButtons = (uint8_t)buttons; }
uint32_t rc2014DigitalGetButtons(void) { return rc2014DigitalButtons; }
