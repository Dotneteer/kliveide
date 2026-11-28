/*
 * The bare 6502 machine (`dev/plans/commodore/CPU_6502_CORE.md` §3): 64K of flat RAM and one core,
 * for the CPU's own tests. Test-only: built by `dev/scripts/build-m6502-bare-wasm.cjs`, never shipped.
 *
 * The machine serves each bus request from RAM (or from the processor port at $00/$01 on a variant
 * that has one, with the write also reaching the RAM underneath), optionally logs it, then ticks.
 */
#include "../../../src/emu/m6502/wasm/m6502.h"
/* --- The execution history (`m6502-history.c`): its hook is called at every opcode fetch */
#include "../../../src/emu/m6502/wasm/m6502-history.h"
#define M6502_HISTORY_HOOK(c) \
  do { \
    if (m6502HistoryHeader.enabled) m6502HistoryRecord((c), 0u); \
  } while (0)
#include "../../../src/emu/m6502/wasm/m6502.c"

#define LOG_CAPACITY 4096

static M6502 bareCpu;
static uint8_t bareMemory[65536];
static uint16_t logAddress[LOG_CAPACITY];
static uint8_t logData[LOG_CAPACITY];
static uint8_t logFlags[LOG_CAPACITY]; /* bit 0: read, bit 1: sync, bit 2: dummy, bit 3: held by RDY */
static uint32_t logCount;
static uint8_t logEnabled;

uint8_t *m6502BareMemory(void) { return bareMemory; }
uint16_t *m6502BareLogAddress(void) { return logAddress; }
uint8_t *m6502BareLogData(void) { return logData; }
uint8_t *m6502BareLogFlags(void) { return logFlags; }
uint32_t m6502BareLogCount(void) { return logCount; }
uint32_t m6502BareLogCapacity(void) { return LOG_CAPACITY; }

void m6502BareInit(uint32_t variant) {
  m6502Init(&bareCpu, (uint8_t)variant);
  for (uint32_t i = 0; i < 65536; i++) bareMemory[i] = 0;
  logCount = 0;
}

void m6502BareReset(void) { m6502Reset(&bareCpu); }

void m6502BareSetLog(uint32_t enabled) {
  logEnabled = (uint8_t)enabled;
  logCount = 0;
}

/* Sets the registers and makes the opcode fetch at `pc` the pending request */
void m6502BareSetState(uint32_t pc, uint32_t a, uint32_t x, uint32_t y, uint32_t s, uint32_t p) {
  bareCpu.a = (uint8_t)a;
  bareCpu.x = (uint8_t)x;
  bareCpu.y = (uint8_t)y;
  bareCpu.s = (uint8_t)s;
  /* As given: Harte's states sometimes have B set in P, and only PLP/RTI clear it */
  bareCpu.p = (uint8_t)p;
  bareCpu.irqPip = 0;
  bareCpu.nmiPip = 0;
  bareCpu.halted = 0;
  bareCpu.haltedPrev = 0;
  m6502SetPc(&bareCpu, (uint16_t)pc);
}

uint32_t m6502BareGetPc(void) { return bareCpu.pc; }
uint32_t m6502BareGetA(void) { return bareCpu.a; }
uint32_t m6502BareGetX(void) { return bareCpu.x; }
uint32_t m6502BareGetY(void) { return bareCpu.y; }
uint32_t m6502BareGetS(void) { return bareCpu.s; }
uint32_t m6502BareGetP(void) { return bareCpu.p; }
uint32_t m6502BareGetJammed(void) { return bareCpu.jammed; }
uint32_t m6502BareGetSync(void) { return bareCpu.sync; }
uint32_t m6502BareGetOpStart(void) { return bareCpu.opStart; }
uint32_t m6502BareGetAddr(void) { return bareCpu.addr; }
uint32_t m6502BareGetRw(void) { return bareCpu.rw; }
double m6502BareGetCycles(void) { return (double)bareCpu.cycles; }
uint32_t m6502BareGetPortDdr(void) { return bareCpu.portDdr; }
uint32_t m6502BareGetPortData(void) { return bareCpu.portData; }

void m6502BareSetIrq(uint32_t on) { bareCpu.irq = (uint8_t)(on != 0); }
void m6502BareSetNmi(uint32_t on) { bareCpu.nmi = (uint8_t)(on != 0); }
void m6502BareSetRdy(uint32_t on) { bareCpu.rdy = (uint8_t)(on != 0); }
void m6502BareSetSo(uint32_t on) { bareCpu.so = (uint8_t)(on != 0); }
void m6502BareSetPortIn(uint32_t levels) { bareCpu.portIn = (uint8_t)levels; }
void m6502BareSetMagic(uint32_t ane, uint32_t lxa) {
  bareCpu.aneMagic = (uint8_t)ane;
  bareCpu.lxaMagic = (uint8_t)lxa;
}

/* --- The debug run's bus record (volatile debugging state) */
static M6502AccessLog bareAccessLog;
static uint8_t bareCapture;

void m6502BareSetCapture(uint32_t on) { bareCapture = (uint8_t)(on != 0); }

static inline void bareServe(void) {
  M6502 *c = &bareCpu;
  uint8_t port = c->hasPort && c->addr < 2;
  if (c->rw) {
    c->data = port ? m6502PortRead(c, c->addr) : bareMemory[c->addr];
  } else {
    if (port) m6502PortWrite(c, c->addr, c->data);
    bareMemory[c->addr] = c->data;
  }
  /* Data accesses only, as the Z80's log: no instruction bytes, no dummy accesses, no held reads */
  if (bareCapture && !c->dummy && !c->code && !(c->rdy && c->rw)) m6502AccessLogRecord(&bareAccessLog, c->addr, c->data, !c->rw);
  if (logEnabled && logCount < LOG_CAPACITY) {
    logAddress[logCount] = c->addr;
    logData[logCount] = c->data;
    logFlags[logCount] = (uint8_t)((c->rw ? 1 : 0) | (c->sync ? 2 : 0) | (c->dummy ? 4 : 0) |
                                   ((c->rdy && c->rw) ? 8 : 0));
    logCount++;
  }
}

/* Runs `cycles` bus cycles: each serves the pending request, then ticks */
void m6502BareRun(uint32_t cycles) {
  for (uint32_t i = 0; i < cycles; i++) {
    bareServe();
    m6502Tick(&bareCpu);
  }
}

/*
 * Runs until an instruction jumps to itself (a test program's trap: `JMP *` or a branch to itself),
 * or `maxCycles` pass. Returns 1 on a trap (the trap's address is the PC), 0 when time ran out.
 */
uint32_t m6502BareRunToTrap(double maxCycles) {
  uint64_t limit = bareCpu.cycles + (uint64_t)maxCycles;
  int32_t lastFetch = -1;
  while (bareCpu.cycles < limit) {
    if (bareCpu.sync) {
      if ((int32_t)bareCpu.addr == lastFetch) return 1;
      lastFetch = bareCpu.addr;
    }
    bareServe();
    m6502Tick(&bareCpu);
  }
  return 0;
}

/* ------------------------------------------------------------------------------------------------
 * The debugger's side (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §2): the 6502's exports, the
 * shared in-core debug loop and the shared condition evaluator, on the bare machine
 * ---------------------------------------------------------------------------------------------- */

/* A "frame" of the bare machine, so the debug loop has a frame end to return at */
#define BARE_FRAME_CYCLES 20000u

static uint8_t m6502BareFrameCompleted;
static uint64_t bareFrameEnd = BARE_FRAME_CYCLES;

uint32_t m6502BareGetFrameCompleted(void) { return m6502BareFrameCompleted; }

/*
 * Runs one instruction: bus cycles until the next opcode fetch is pending (a jammed CPU: one cycle). The
 * access log then holds the instruction's data accesses (while capturing).
 */
void m6502BareExecuteInstruction(void) {
  m6502BareFrameCompleted = 0;
  bareAccessLog.count = 0;
  do {
    bareServe();
    m6502Tick(&bareCpu);
    if (bareCpu.cycles >= bareFrameEnd) {
      bareFrameEnd += BARE_FRAME_CYCLES;
      m6502BareFrameCompleted = 1;
    }
  } while (!bareCpu.sync && !bareCpu.jammed);
}

#define M6502_EXPORT_PREFIX m6502Bare
#define M6502_EXPORT_CPU (&bareCpu)
#define M6502_EXPORT_ACCESS_LOG (&bareAccessLog)
#include "../../../src/emu/m6502/wasm/m6502-cpu-exports.c"

/* The access-breakpoint test of the last instruction, from the 6502 access log */
static inline uint32_t bareAccessHit(const uint16_t *flags, uint32_t accessMask) {
  const uint32_t count = bareAccessLog.count < M6502_ACCESS_LOG_CAPACITY ? bareAccessLog.count : M6502_ACCESS_LOG_CAPACITY;
  for (uint32_t i = 0u; i < count; i++) {
    const uint32_t entry = bareAccessLog.entries[i];
    const uint32_t bit = (entry & M6502_ACCESS_WRITE) != 0u ? 0x10u : 0x08u;
    if ((flags[entry & 0xffffu] & bit & accessMask) != 0u) return 1u;
  }
  return 0u;
}

#define Z80_DEBUG_LOOP_PREFIX m6502Bare
#define Z80_DEBUG_LOOP_PC() (bareCpu.pc)
#define Z80_DEBUG_LOOP_STEP() m6502BareExecuteInstruction()
#define Z80_DEBUG_LOOP_HISTORY_STOP_NOW() 0u
#define Z80_DEBUG_LOOP_FRAME_COMPLETED m6502BareFrameCompleted
#define Z80_DEBUG_LOOP_ACCESS_HIT(accessMask) bareAccessHit(m6502BareBreakpointFlags, accessMask)
#include "../../../src/emu/z80/wasm/z80-debug-loop.c"

#define M6502_CONDITION_CPU (&bareCpu)
#define COND_PEEK(address) bareMemory[(address) & 0xffffu]
#include "../../../src/emu/m6502/wasm/m6502-condition.h"
#include "../../../src/emu/z80/wasm/z80-condition.c"

/* --- The history recorder: 4096 records, reading through the flat RAM */
#define M6502_HISTORY_CAPACITY 4096u
#define M6502_HISTORY_PEEK(address) bareMemory[(address) & 0xffffu]
#define M6502_HISTORY_FRAME() ((uint32_t)(bareCpu.cycles / BARE_FRAME_CYCLES))
#define M6502_HISTORY_FRAME_TACT() ((uint32_t)(bareCpu.cycles % BARE_FRAME_CYCLES))
#include "../../../src/emu/m6502/wasm/m6502-history.c"
