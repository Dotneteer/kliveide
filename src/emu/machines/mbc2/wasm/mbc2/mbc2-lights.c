/*
 * The board's lights (`dev/research/z80-mbc2/README.md` §10), on the shared light model (`common/wasm/indicators.c`):
 *
 *   0 HALT    /HALT low
 *   1 IO_OP   the WAIT flip-flop is set: IOS serves an I/O operation
 *   2 IOS     the WAIT_RES line high: on while a program runs
 *   3 USER    the USER LED operation
 *   4 SD      on the card module: assumed lit while a sector moves
 *
 * The DMA light (D2) is left out: IOS asks for the bus once in every I/O cycle, so it would always show what IO_OP does.
 * A program doing any amount of I/O shows IO_OP dimly on the board; full brightness is set at a 25 % duty here, a
 * choice of Klive's, not a measurement.
 */

#define MBC2_LIGHT_HALT 0x01u
#define MBC2_LIGHT_IO_OP 0x02u
#define MBC2_LIGHT_IOS 0x04u
#define MBC2_LIGHT_USER 0x08u
#define MBC2_LIGHT_SD 0x10u

#define IND_EXPORT_PREFIX mbc2
#define IND_LIGHT_COUNT 5u
#define IND_DUTY_REF 0.25
#define IND_FLOOR 0.04
#define IND_PERSIST_K 0.6321205588285577
#include "../../../common/wasm/indicators.c"

/* Switches lights on or off, now */
static void mbc2SetLights(uint32_t mask, uint8_t on) {
  uint32_t lit = on ? (indLitSet[0] | mask) : (indLitSet[0] & ~mask);
  if (lit != indLitSet[0]) indSetLit(&lit, mbc2FrameTacts);
}
