/*
 * Drive 8's code coverage: the hooks `drive8-host.h` declares, and the exports. Include this file last, after the
 * execution history and the access profile, whose flag bits it uses.
 */

/* --- The drive's access in a cycle, as a machine's profile reads its own CPU's, and the instruction start once the
   --- cycle that fetched the opcode knows no interrupt replaced it */
static __attribute__((noinline)) void CBM(DriveCoverageAccess)(const M6502 *c) {
  if (m6502HistoryHeader.verifyState != 0u) return;
  if (c->code) CBM(DriveCoverage)[c->addr] |= (uint8_t)Z80_PF_C;
  else if (!c->dummy) CBM(DriveCoverage)[c->addr] |= (uint8_t)(c->rw ? Z80_PF_R : Z80_PF_W);
}

static __attribute__((noinline)) void CBM(DriveCoverageCycle)(const M6502 *c, uint8_t wasSync) {
  if (!wasSync || c->halted || m6502HistoryHeader.verifyState != 0u) return;
  if (c->brkFlags & (M6502_BRK_IRQ | M6502_BRK_NMI | M6502_BRK_RESET)) return;
  CBM(DriveCoverage)[c->opStart] |= (uint8_t)Z80_PF_E;
}

/* Starts (clearing the flags) or stops drive 8's coverage */
void CBM(SetDriveCoverage)(uint32_t on) {
  if (on && !CBM(DriveCoverageOn)) {
    for (uint32_t i = 0; i < sizeof CBM(DriveCoverage); i++) CBM(DriveCoverage)[i] = 0;
  }
  CBM(DriveCoverageOn) = (uint8_t)(on != 0u);
}

/* The coverage flags, one byte per drive address */
uint32_t CBM(DriveCoveragePtr)(void) { return (uint32_t)(uintptr_t)CBM(DriveCoverage); }
