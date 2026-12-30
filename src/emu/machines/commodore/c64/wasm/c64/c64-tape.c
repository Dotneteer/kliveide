/*
 * The C64's cassette port (C64 §6.1; `common/wasm/cbm-tape.c`, IDE_INTEGRATION.md step 7m): the 6510's port drives
 * the motor (P5, 0 = on; as an input the motor driver pulls it low, so the motor runs) and the write line (P3; as an
 * input it does not reach the deck: read as low); the sense line is P4, low while a key is held; the read line is
 * CIA1's /FLAG. Included by `c64.c` after the CPU and the CIAs.
 */
#include "../../../common/wasm/cbm-tape.c"

static CbmTape c64Tape;

/* The 6510's port input with the deck's sense line: P4 low while PLAY (or RECORD & PLAY) is held */
static void c64TapeApplySense(void) {
  if (c64Tape.mode != CBM_TAPE_EMPTY) c64Cpu.portIn = (uint8_t)(c64Cpu.portIn & ~0x10u);
  else c64Cpu.portIn = (uint8_t)(c64Cpu.portIn | 0x10u);
}

/* One cycle of the deck, before the CIAs' tick: a pulse's end is a falling edge on /FLAG */
static inline void c64TapeCycle(void) {
  const uint8_t ddr = c64Cpu.portDdr;
  const uint8_t data = c64Cpu.portData;
  const uint8_t motor = (ddr & 0x20u) ? (uint8_t)((data & 0x20u) == 0u) : 1u;
  const uint8_t write = (uint8_t)((ddr & data & 0x08u) != 0u);
  if (cbmTapeCycle(&c64Tape, motor, write)) cia6526Raise(&c64Cia1, CIA_ICR_FLAG);
}

/* The motor's line as the port drives it */
static uint32_t c64TapeMotorLine(void) {
  return (c64Cpu.portDdr & 0x20u) ? (uint32_t)((c64Cpu.portData & 0x20u) == 0u) : 1u;
}

#include "../../../common/wasm/cbm-tape-exports.c"
