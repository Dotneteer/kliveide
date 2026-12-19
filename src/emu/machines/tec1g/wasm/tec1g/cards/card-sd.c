/*
 * The GPIO SD card (`dev/research/tec-1g/README.md` §13.2): a micro-SD breakout on port FDh, bit-banged SPI.
 *
 * The board (GPIO SD-Card schematic v1.4): OUT FDh loads a 74HCT273, cleared by RESET: Q0 MOSI, Q1 SCK, Q2 the card's
 * CS (SEL); Q3-Q7 are general outputs. IN FDh enables a 74HCT245 onto the bus: A7 is the card's MISO, A6 the
 * breakout's CD pin, A0-A5 the general inputs. Klive reads the inputs as 1 (nothing plugged in) and CD as 1 (open
 * question Q17).
 *
 * The card is the shared SPI-mode SD card (`zxSpectrum/wasm/common/zx-spectrum-sd.c`, the Next's and the DivMMC's),
 * which works a byte at a time. This file turns the bit stream into its bytes, as SPI mode 0 (SD Physical Layer
 * Simplified Specification, "SPI Bus Protocol"): the card takes MOSI on SCK's rising edge and shows the bit it sends
 * from the falling edge before, MSB first. The byte it sends is chosen when the first bit is due. A byte of all ones
 * is the host reading (MON3's `spiRead` sends FFh with MOSI high), unless the card is taking a data block; any other
 * byte goes to the card. MON3 raises CS between bytes (`spiRead`/`spiWrite` end with the idle state, 05h); the card
 * keeps its command state across that, as the board's cards do, and CS only realigns the bit count.
 *
 * A sector is the host's: a read or a write sets the shared host command, the frame stops
 * (`tec1gCardsHostWaiting`), and the host answers with the sector before the CPU goes on.
 */

#define ZX_SD_TACTS tec1gMonoTacts
#define ZX_SD_CONFIG_MODE_OR_FLASH_RESET() 0u
#include "../../../../zxSpectrum/wasm/common/zx-spectrum-sd.c"

static uint8_t sdLatch;
static uint8_t sdBitCount;
static uint8_t sdInByte;
static uint8_t sdOutByte;
static uint8_t sdMiso = 1u;

#define SD_MOSI 0x01u
#define SD_SCK 0x02u
#define SD_CS 0x04u

static uint8_t tec1gSdCardTakingData(void) {
  const uint8_t state = sdCards[0].state;
  return (uint8_t)(state == ZX_SD_STATE_WRITE_WAITFE || state == ZX_SD_STATE_WRITE_DATA);
}

static void tec1gSdCardPowerOn(void) {
  zxSdReset();
  sdLatch = 0u;
  sdBitCount = 0u;
  sdInByte = 0u;
  sdOutByte = 0xffu;
  sdMiso = 1u;
}

static void tec1gSdCardReset(void) {
  /* RESET clears the latch: CS goes low (selected), SCK and MOSI low; the card keeps its state */
  sdLatch = 0u;
  zxSdSpiCsWrite(0xfeu);
  sdBitCount = 0u;
  sdMiso = 1u;
}

static void tec1gSdCardRisingEdge(void) {
  if (sdBitCount == 0u) {
    /* The card's next byte, decided as its first bit is due */
    sdOutByte = (uint8_t)zxSdReadMmcData();
    sdInByte = 0u;
  }
  sdMiso = (uint8_t)((sdOutByte >> (7u - sdBitCount)) & 1u);
  sdInByte = (uint8_t)((sdInByte << 1) | (sdLatch & SD_MOSI));
  if (++sdBitCount < 8u) return;
  sdBitCount = 0u;
  if (sdInByte != 0xffu || tec1gSdCardTakingData()) zxSdWriteMmcData(sdInByte);
}

static uint8_t tec1gSdCardRead(uint16_t address, uint8_t *value) {
  if ((address & 0xffu) != 0xfdu) return 0u;
  /* MISO floats high while the card does not drive it (CS high, no card) */
  const uint8_t miso = (sdLatch & SD_CS) || !zxSdCardPresent(0u) ? 1u : sdMiso;
  *value = (uint8_t)(0x7fu | (miso << 7));
  return 1u;
}

static void tec1gSdCardWrite(uint16_t address, uint8_t value) {
  if ((address & 0xffu) != 0xfdu) return;
  const uint8_t old = sdLatch;
  sdLatch = value;
  if ((value ^ old) & SD_CS) {
    zxSdSpiCsWrite((value & SD_CS) ? 0xffu : 0xfeu);
    sdBitCount = 0u;
  }
  if (value & SD_CS) return;
  if ((value & SD_SCK) && !(old & SD_SCK)) tec1gSdCardRisingEdge();
}

/* The host's side, under the DivMMC bridge's names (`divMmcCoreBridge.ts`) */
void tec1gSetSdCardInfo(uint32_t totalSectors) { zxSdSetCardInfo(0u, totalSectors); }
uint32_t tec1gGetSdHostCommand(void) { return zxSdGetHostCommand(); }
uint32_t tec1gGetSdHostSector(void) { return zxSdGetHostSector(); }
uint32_t tec1gGetSdWriteBufferPtr(void) { return zxSdWriteBufferPtr(); }
uint32_t tec1gGetSdWriteBufferLength(void) { return zxSdGetWriteBufferLength(); }
void tec1gClearSdHostCommand(void) { zxSdClearHostCommand(); }
void tec1gSetSdReadResponse(uint32_t dataPtr, uint32_t length) { zxSdSetReadResponse(0u, dataPtr, length); }
void tec1gSetSdWriteResponse(uint32_t success) { zxSdSetWriteResponse(0u, success); }
