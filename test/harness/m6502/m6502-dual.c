/*
 * A test-only machine with two 6502s (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §4, step 8): each
 * CPU has its own 64K address space, as a C64 and its 1541 drive have, and both tick once per cycle. It
 * proves the multi-CPU debugging the drive will need:
 *   - each CPU has its own breakpoint table (`m6502DualFlagsPtr(cpu)`);
 *   - one CPU is the debug target (`m6502DualSetTarget`): the shared in-core loop steps its instructions,
 *     reads its PC and checks its breakpoints and conditions;
 *   - a breakpoint on the other CPU stops the whole machine at that CPU's instruction boundary, and
 *     `m6502DualGetStopCpu` says which CPU stopped;
 *   - the registers are exported per CPU index (`m6502DualGetCpuPc(cpu)`, `m6502-cpu-exports.c`'s indexed
 *     mode).
 * Built by `dev/scripts/build-m6502-bare-wasm.cjs` (`buildM6502DualWasm`); never shipped.
 */
#include "../../../src/emu/m6502/wasm/m6502.c"

#define DUAL_FRAME_CYCLES 20000u
#define DUAL_NONE 0xffffffffu

static M6502 dualCpu[2];
static uint8_t dualMemory[2][65536];
static M6502AccessLog dualLog[2];
static uint8_t dualCapture;
static uint16_t dualFlags[2][0x10000];
static uint32_t dualTarget;
static uint32_t dualStopCpu = DUAL_NONE;
static uint32_t dualRunMask;
static uint32_t dualRunAccessMask;
static uint8_t dualOtherStop;
static uint8_t m6502DualFrameCompleted;
static uint64_t dualFrameEnd = DUAL_FRAME_CYCLES;

uint8_t *m6502DualMemory(uint32_t cpu) { return dualMemory[cpu & 1u]; }
uint32_t m6502DualFlagsPtr(uint32_t cpu) { return (uint32_t)(uintptr_t)dualFlags[cpu & 1u]; }
void m6502DualSetTarget(uint32_t cpu) { dualTarget = cpu & 1u; }
uint32_t m6502DualGetTarget(void) { return dualTarget; }
/* Which CPU's breakpoint (or the target's step) ended the last run; DUAL_NONE before any */
uint32_t m6502DualGetStopCpu(void) { return dualStopCpu; }
uint32_t m6502DualGetFrameCompleted(void) { return m6502DualFrameCompleted; }
void m6502DualSetCapture(uint32_t on) { dualCapture = (uint8_t)(on != 0); }

void m6502DualInit(uint32_t variant0, uint32_t variant1) {
  m6502Init(&dualCpu[0], (uint8_t)variant0);
  m6502Init(&dualCpu[1], (uint8_t)variant1);
  for (uint32_t i = 0; i < 65536; i++) {
    dualMemory[0][i] = 0;
    dualMemory[1][i] = 0;
    dualFlags[0][i] = 0;
    dualFlags[1][i] = 0;
  }
  dualTarget = 0;
  dualStopCpu = DUAL_NONE;
}

void m6502DualSetState(uint32_t cpu, uint32_t pc, uint32_t a, uint32_t x, uint32_t y, uint32_t s, uint32_t p) {
  M6502 *c = &dualCpu[cpu & 1u];
  c->a = (uint8_t)a;
  c->x = (uint8_t)x;
  c->y = (uint8_t)y;
  c->s = (uint8_t)s;
  c->p = (uint8_t)p;
  m6502SetPc(c, (uint16_t)pc);
}

/* One cycle of both CPUs: each serves its request from its own space, then ticks */
static inline void dualCycle(void) {
  for (uint32_t i = 0; i < 2u; i++) {
    M6502 *c = &dualCpu[i];
    uint8_t *mem = dualMemory[i];
    const uint8_t port = c->hasPort && c->addr < 2;
    if (c->rw) {
      c->data = port ? m6502PortRead(c, c->addr) : mem[c->addr];
    } else {
      if (port) m6502PortWrite(c, c->addr, c->data);
      mem[c->addr] = c->data;
    }
    if (dualCapture && !c->dummy && !c->code && !(c->rdy && c->rw)) {
      m6502AccessLogRecord(&dualLog[i], c->addr, c->data, !c->rw);
    }
    m6502Tick(c);
  }
  if (dualCpu[0].cycles >= dualFrameEnd) {
    dualFrameEnd += DUAL_FRAME_CYCLES;
    m6502DualFrameCompleted = 1;
  }
}

/* Whether a CPU's last instruction read or wrote a flagged address of its own space */
static uint32_t dualAccessHit(uint32_t cpu, uint32_t accessMask) {
  const M6502AccessLog *log = &dualLog[cpu];
  const uint32_t count = log->count < M6502_ACCESS_LOG_CAPACITY ? log->count : M6502_ACCESS_LOG_CAPACITY;
  for (uint32_t i = 0u; i < count; i++) {
    const uint32_t entry = log->entries[i];
    const uint32_t bit = (entry & M6502_ACCESS_WRITE) != 0u ? 0x10u : 0x08u;
    if ((dualFlags[cpu][entry & 0xffffu] & bit & accessMask) != 0u) return 1u;
  }
  return 0u;
}

/*
 * One instruction of the target CPU; the other CPU runs the same cycles. When the other CPU reaches an
 * instruction boundary at a flagged address (or after an instruction that touched one), the step ends
 * there, mid-instruction for the target, and `dualOtherStop` says so. Its own breakpoints are checked by
 * the debug loop, after the step.
 */
static void dualStep(void) {
  M6502 *target = &dualCpu[dualTarget];
  const uint32_t other = dualTarget ^ 1u;
  M6502 *o = &dualCpu[other];
  m6502DualFrameCompleted = 0;
  dualOtherStop = 0;
  dualLog[dualTarget].count = 0;
  do {
    dualCycle();
    if (o->sync) {
      if ((dualFlags[other][o->pc] & dualRunMask) != 0u ||
          (dualRunAccessMask != 0u && dualAccessHit(other, dualRunAccessMask))) {
        dualOtherStop = 1;
        dualStopCpu = other;
        dualLog[other].count = 0;
        return;
      }
      dualLog[other].count = 0;
    }
  } while (!target->sync && !target->jammed);
}

/* A single step of the target from the host: no breakpoint of the other CPU stops it */
void m6502DualExecuteInstruction(void) {
  dualRunMask = 0u;
  dualRunAccessMask = 0u;
  dualStopCpu = dualTarget;
  dualStep();
}

static inline void dualBegin(uint32_t mask, uint32_t accessMask) {
  dualRunMask = mask;
  dualRunAccessMask = accessMask;
  dualStopCpu = dualTarget;
  dualOtherStop = 0;
}

/* Runs `cycles` cycles of both CPUs, without debugging */
void m6502DualRun(uint32_t cycles) {
  for (uint32_t i = 0; i < cycles; i++) dualCycle();
}

#define M6502_EXPORT_PREFIX m6502Dual
#define M6502_EXPORT_CPU_AT(index) (&dualCpu[(index) & 1u])
#define M6502_EXPORT_ACCESS_LOG_AT(index) (&dualLog[(index) & 1u])
#include "../../../src/emu/m6502/wasm/m6502-cpu-exports.c"

#define Z80_DEBUG_LOOP_PREFIX m6502Dual
#define Z80_DEBUG_LOOP_PC() (dualCpu[dualTarget].pc)
#define Z80_DEBUG_LOOP_STEP() dualStep()
#define Z80_DEBUG_LOOP_HISTORY_STOP_NOW() 0u
#define Z80_DEBUG_LOOP_FRAME_COMPLETED m6502DualFrameCompleted
#define Z80_DEBUG_LOOP_STOP() dualOtherStop
#define Z80_DEBUG_LOOP_FLAGS(pc) (dualFlags[dualTarget][pc])
#define Z80_DEBUG_LOOP_BEGIN(extraStop, mask, accessMask) dualBegin(mask, accessMask)
#define Z80_DEBUG_LOOP_ACCESS_HIT(accessMask) dualAccessHit(dualTarget, accessMask)
#include "../../../src/emu/z80/wasm/z80-debug-loop.c"

/* Conditions read the target CPU's registers */
#define M6502_CONDITION_CPU (&dualCpu[dualTarget])
#define COND_PEEK(address) dualMemory[dualTarget][(address) & 0xffffu]
#include "../../../src/emu/m6502/wasm/m6502-condition.h"
#include "../../../src/emu/z80/wasm/z80-condition.c"
