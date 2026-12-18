/*
 * The Southern Cross memory map (`dev/research/southern-cross/README.md` §4; plan §2):
 *
 *   0000-1FFF  the monitor ROM (8K; IC2 Y0, /CS0)
 *   2000-3FFF  RAM (8K; IC2 Y1, /CS1)
 *   4000-FFFF  nothing: IC2's Y2-Y7 are not connected, so there are no mirrors
 *
 * Reads of the empty space return the open-bus value (plan D9, Q2: FFh until measured). Writes to the
 * ROM and to the empty space are ignored (D9, Q3).
 */

static inline uint8_t scPeekMemory(uint16_t address) {
  if (address < SC_EMPTY_START) return scMemory[address];
  return SC_OPEN_BUS;
}

static uint8_t scCpuReadMemory(uint16_t address) { return scPeekMemory(address); }

static void scCpuWriteMemory(uint16_t address, uint8_t value) {
  if (address >= SC_RAM_START && address < SC_EMPTY_START) scMemory[address] = value;
}

/* The IDE's writes: RAM as the CPU writes it, and the ROM too (the memory editor may patch it) */
static void scPokeMemory(uint16_t address, uint8_t value) {
  if (address < SC_RAM_START) {
    scMemory[address] = value;
  } else {
    scCpuWriteMemory(address, value);
  }
}

/* Side-effect-free reads and writes for the IDE */
uint32_t scReadMemory(uint32_t address) { return scPeekMemory((uint16_t)address); }
void scWriteMemory(uint32_t address, uint32_t value) { scPokeMemory((uint16_t)address, (uint8_t)value); }
