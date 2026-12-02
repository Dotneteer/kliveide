/*
 * A bare VIA for its tests (`dev/plans/commodore/DRIVE_1541.md` §3, step 6b): one `via6522.c` and exports to drive its
 * pins, access its registers and step it a cycle at a time. Test-only (`dev/scripts/build-via-bare-wasm.cjs`).
 */
#include <stdint.h>

#include "../../../src/emu/machines/commodore/common/wasm/via6522.c"

static Via6522 via;

void viaBarePowerOn(void) { via6522PowerOn(&via); }
void viaBareReset(void) { via6522Reset(&via); }
uint32_t viaBareRead(uint32_t reg) { return via6522Read(&via, (uint8_t)reg); }
void viaBareWrite(uint32_t reg, uint32_t value) { via6522Write(&via, (uint8_t)reg, (uint8_t)value); }
void viaBareTick(uint32_t cycles) {
  while (cycles--) via6522Tick(&via);
}
void viaBareSetPortA(uint32_t levels) { via6522SetPortA(&via, (uint8_t)levels); }
void viaBareSetPortB(uint32_t levels) { via6522SetPortB(&via, (uint8_t)levels); }
void viaBareSetCa1(uint32_t level) { via6522SetCa1(&via, (uint8_t)level); }
void viaBareSetCa2(uint32_t level) { via6522SetCa2(&via, (uint8_t)level); }
void viaBareSetCb1(uint32_t level) { via6522SetCb1(&via, (uint8_t)level); }
void viaBareSetCb2(uint32_t level) { via6522SetCb2(&via, (uint8_t)level); }
uint32_t viaBarePinsA(void) { return via6522PinsA(&via); }
uint32_t viaBarePinsB(void) { return via6522PinsB(&via); }
uint32_t viaBareCa2(void) { return via6522Ca2(&via); }
uint32_t viaBareCb1(void) { return via6522Cb1(&via); }
uint32_t viaBareCb2(void) { return via6522Cb2(&via); }
uint32_t viaBareIrq(void) { return via.irq; }
/* Without the side effects of a register read */
uint32_t viaBareIfr(void) { return via6522IfrRead(&via); }
uint32_t viaBareT1(void) { return via.t1Counter; }
uint32_t viaBareT2(void) { return via.t2Counter; }
uint32_t viaBareSr(void) { return via.sr; }
