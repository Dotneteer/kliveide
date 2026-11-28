/*
 * The 6502's registers for the shared breakpoint-condition evaluator (`src/emu/z80/wasm/z80-condition.c`;
 * `dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §2.1). The bytecode VM is shared: a 6502 core defines
 * `M6502_CONDITION_CPU` (an expression for its `M6502 *`), includes this file, then `z80-condition.c`.
 *
 * The 6502's registers are a second id range, `COND_REG_6502_*` (`z80-condition.c`), so the Z80's ids
 * keep their numbers. A flag test (`COND_OP_FLAG`) reads the Z80's F id; here that is P, so a flag is its
 * bit in P (C=0, Z=1, I=2, D=3, V=6, N=7). The time a condition sees is the CPU's cycle count.
 */
#ifndef KLIVE_M6502_CONDITION_H
#define KLIVE_M6502_CONDITION_H

#ifndef M6502_CONDITION_CPU
#error "Define M6502_CONDITION_CPU before including m6502-condition.h"
#endif

/* Mirrors `COND_REG_F` and the 6502 range in z80-condition.c, which is included after this file */
#define M6502_COND_REG_F 1u
#define M6502_COND_REG_A 64u
#define M6502_COND_REG_X 65u
#define M6502_COND_REG_Y 66u
#define M6502_COND_REG_S 67u
#define M6502_COND_REG_P 68u
#define M6502_COND_REG_PC 69u

static uint32_t m6502CondRegister(uint32_t id) {
  const M6502 *c = M6502_CONDITION_CPU;
  switch (id) {
    case M6502_COND_REG_A: return c->a;
    case M6502_COND_REG_X: return c->x;
    case M6502_COND_REG_Y: return c->y;
    case M6502_COND_REG_S: return c->s;
    case M6502_COND_REG_F:
    case M6502_COND_REG_P: return c->p;
    case M6502_COND_REG_PC: return c->pc;
    default: return 0u;
  }
}

#define COND_REGISTER(id) m6502CondRegister(id)
#define COND_TSTATES() ((M6502_CONDITION_CPU)->cycles)

#endif
