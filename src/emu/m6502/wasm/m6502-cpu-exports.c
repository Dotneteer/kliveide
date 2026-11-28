/*
 * A 6502-family CPU's registers and debugger state, exported under a core's prefix: the twin of
 * `src/emu/z80/wasm/z80-cpu-exports.c` (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §2.1), with the
 * same export-name pattern so a host reads either the same way.
 *
 * A core defines, then includes this file after `m6502.c`:
 *   - `M6502_EXPORT_PREFIX`: its export prefix (`c64`, `m6502Bare`, ...);
 *   - `M6502_EXPORT_CPU`: an expression for the `M6502 *` the exports read (`&c64Cpu`);
 *   - optionally `M6502_EXPORT_ACCESS_LOG`: an expression for its `M6502AccessLog *`, which turns on the
 *     access-log exports.
 * A machine with several CPUs will export them per CPU index (§4); that comes with the first such
 * machine. Every forwarder is defined; the core's build script decides which are exported.
 */

#ifndef M6502_EXPORT_PREFIX
#error "Define M6502_EXPORT_PREFIX before including m6502-cpu-exports.c"
#endif
#ifndef M6502_EXPORT_CPU
#error "Define M6502_EXPORT_CPU before including m6502-cpu-exports.c"
#endif

#define M6502X_PASTE2(a, b) a##b
#define M6502X_PASTE(a, b) M6502X_PASTE2(a, b)
#define M6502X(name) M6502X_PASTE(M6502_EXPORT_PREFIX, name)

/* An 8-bit register the debugger reads and a state load or the register editor writes */
#define M6502X_REGISTER(Name, field)                                          \
  uint32_t M6502X(GetCpu##Name)(void) { return (M6502_EXPORT_CPU)->field; } \
  void M6502X(SetCpu##Name)(uint32_t value) { (M6502_EXPORT_CPU)->field = (uint8_t)value; }

M6502X_REGISTER(A, a)
M6502X_REGISTER(X, x)
M6502X_REGISTER(Y, y)
M6502X_REGISTER(S, s)

uint32_t M6502X(GetCpuP)(void) { return (M6502_EXPORT_CPU)->p; }
/* Bit 5 always reads 1; B exists only in a pushed byte */
void M6502X(SetCpuP)(uint32_t value) {
  (M6502_EXPORT_CPU)->p = (uint8_t)((value & ~M6502_FB) | M6502_FU);
}

/* The PC at an instruction boundary: the address of the pending opcode fetch */
uint32_t M6502X(GetCpuPc)(void) { return (M6502_EXPORT_CPU)->pc; }
/* Moves execution: the opcode fetch at `value` becomes the pending request */
void M6502X(SetCpuPc)(uint32_t value) { m6502SetPc(M6502_EXPORT_CPU, (uint16_t)value); }

/* The family member (`M6502_NMOS`, `M6502_6510`, ...) */
uint32_t M6502X(GetCpuKind)(void) { return (M6502_EXPORT_CPU)->variant; }
/* Where the instruction being executed started */
uint32_t M6502X(GetCpuOpStart)(void) { return (M6502_EXPORT_CPU)->opStart; }
/* The CPU's cycles since it was created (a double: it outgrows 32 bits) */
double M6502X(GetCpuCycles)(void) { return (double)(M6502_EXPORT_CPU)->cycles; }
/* A JAM opcode stopped the CPU; only a reset releases it */
uint32_t M6502X(GetCpuJammed)(void) { return (M6502_EXPORT_CPU)->jammed; }
/* The pending request is an opcode fetch: the CPU is at an instruction boundary */
uint32_t M6502X(GetCpuAtFetch)(void) { return (M6502_EXPORT_CPU)->sync; }
/* The interrupt inputs as the machine drives them (1 = asserted) */
uint32_t M6502X(GetCpuIrqLine)(void) { return (M6502_EXPORT_CPU)->irq; }
uint32_t M6502X(GetCpuNmiLine)(void) { return (M6502_EXPORT_CPU)->nmi; }
/* The processor port (0 on a CPU without one) */
uint32_t M6502X(GetCpuPortDdr)(void) { return (M6502_EXPORT_CPU)->portDdr; }
uint32_t M6502X(GetCpuPortData)(void) { return (M6502_EXPORT_CPU)->portData; }

/* Where a step-out lands: the top frame's return address, 0xFFFFFFFF when nothing has been called */
uint32_t M6502X(GetStepOutAddress)(void) { return m6502StepOutAddress(M6502_EXPORT_CPU); }
/* Interrupt handlers running now, from the shadow stack */
uint32_t M6502X(GetInterruptDepth)(void) { return m6502InterruptDepth(M6502_EXPORT_CPU); }
/* The shadow stack itself, for the Call Stack panel: depth, then frame i's return address and kind */
uint32_t M6502X(GetCallDepth)(void) { return (M6502_EXPORT_CPU)->callDepth; }
uint32_t M6502X(GetCallFrame)(uint32_t index) {
  const M6502 *c = M6502_EXPORT_CPU;
  if (index >= c->callDepth) return 0xFFFFFFFFu;
  const M6502Frame *frame = &c->callStack[index];
  return (uint32_t)frame->returnAddress | ((uint32_t)frame->kind << 16) | ((uint32_t)frame->sBefore << 24);
}

#ifdef M6502_EXPORT_ACCESS_LOG
/* The per-instruction data-access log */
uint32_t M6502X(GetAccessLogPtr)(void) { return (uint32_t)(uintptr_t)(M6502_EXPORT_ACCESS_LOG)->entries; }
uint32_t M6502X(GetAccessLogCount)(void) { return (M6502_EXPORT_ACCESS_LOG)->count; }
uint32_t M6502X(GetAccessLogOverflows)(void) { return (M6502_EXPORT_ACCESS_LOG)->overflows; }
#endif

#undef M6502X_REGISTER
#undef M6502X
#undef M6502X_PASTE
#undef M6502X_PASTE2
#undef M6502_EXPORT_PREFIX
#undef M6502_EXPORT_CPU
#undef M6502_EXPORT_ACCESS_LOG
