# The Shared 6502-Family CPU

The CPU of every Commodore machine Klive emulates (`dev/plans/commodore/CPU_6502_CORE.md`, decision D5):
the NMOS 6502 and its relatives, the 6510, 8500, 8502 and 7501. A machine translation unit includes
`m6502.c` once and holds as many `M6502` instances as it needs (a C64 and its 1541 run two).

| File | What it is |
|---|---|
| `m6502.h` | The instance (pins, registers, decoder state, interrupts, port, config) and the API |
| `m6502.c` | The tick, interrupts, RDY, SO, the processor port, the ALU (decimal mode included) |
| `m6502-ops.gen.c` | The per-cycle decoder, **generated** by `dev/scripts/m6502-gen.cjs`; never edit it |
| `m6502-cpu-exports.c` | Registers and debugger state under a core's prefix (the twin of `z80-cpu-exports.c`); its export list is `dev/scripts/m6502-cpu-exports.cjs` |
| `m6502-condition.h` | The 6502's registers for the shared condition evaluator (`z80-condition.c`) |
| `m6502-history.h` / `.c` | The execution-history recorder: a ring of 64-byte 6502 records, read by `WasmHistoryReader.ts` |

## The bus contract

The core is cycle-stepped: one `m6502Tick(c)` per CPU cycle, and it never touches memory. Each tick
finishes the cycle whose data the machine just served and leaves the **next** request on the pins:
`addr`, `rw` (1 = read), `sync` (an opcode fetch) and `dummy` (a dummy access of the addressing mode, or
the old-value write of a read-modify-write). The machine's loop is:

```c
/* serve the pending request, then tick */
if (c->rw) c->data = read(c->addr); else write(c->addr, c->data);
m6502Tick(c);
```

Because the request is known before it is served, the machine can see that the next cycle is a read
and hold it with RDY (the VIC-II's BA), as the hardware does (CPU §4.2).

Inputs are set before a tick, 1 meaning asserted: `rdy`, `irq` (level), `nmi` (edge), `so` (edge, NMOS
only). `m6502SetPc` starts execution at an address; `m6502Reset` runs the reset sequence on the next tick.

**The processor port** (6510/8500/8502/7501): the machine routes the CPU's accesses of `$00`/`$01` to
`m6502PortRead`/`m6502PortWrite`. On the C64 the write also reaches the RAM underneath, with the byte the
VIC-II left on the bus (CPU §1.3); that is the machine's job. `portIn` holds the levels the machine puts
on the connected input pins (pull-ups included).

## How the decoder works

`ir` is `(opcode << 3) | step`. The tick that receives an opcode (the fetch cycle) latches it and runs
step 0, which sets up cycle 2; step k runs in the tick that receives cycle k+1's data. The last step does
the instruction's final ALU work and requests the next opcode fetch. A page-crossing penalty is a skipped
step. `dev/scripts/m6502-gen.cjs` writes every opcode's steps from a table of mnemonics and addressing
modes; `test/m6502-hw/m6502-gen.test.ts` fails when the committed file is not current.

**Interrupts** (CPU §3) are shift registers, one bit per cycle: `irqPip` records "IRQ asserted with I
clear", `nmiPip` an NMI edge (saturating, so it stays latched). At an opcode fetch, bit 2 is the
previous instruction's second-to-last cycle: if it is set, the opcode becomes the BRK sequence. That
gives CLI/SEI/PLP their one-instruction latency and RTI none, because I changes before or after the
sampled cycle. A taken branch that stays in its page shifts the pipelines back one bit (no poll in its
last cycle); an NMI edge that arrived in that cycle stays in bit 0, because an edge shifted out is never
seen again (a level IRQ is simply sampled again). The vector is chosen when its fetch starts, so an NMI detected in the first four cycles of
BRK or IRQ hijacks it. The fetch right after any BRK/interrupt sequence polls nothing.

## Debugging support (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §2)

- **Pins for the debugger.** `sync` marks an opcode fetch, `code` any instruction-byte read (opcode,
  operand, BRK's padding), `dummy` a dummy access. A machine's **access log** (`M6502AccessLog`, kept
  outside the CPU and listed volatile) records data accesses only, in the Z80 log's entry format
  (address, value << 16, `M6502_ACCESS_WRITE`): no instruction bytes, no dummy accesses, no held reads.
- **The shadow call stack** lives in the instance (machine state, saved with it): JSR pushes a frame
  returning past it, BRK/IRQ/NMI a frame returning to the pushed PC; every instruction's end drops the
  frames S has left (RTS, RTI, a dropped return, TXS), so a host reading at a boundary sees it current.
  64 frames; when full, the oldest goes. Step-out reads the top frame; the interrupt depth counts IRQ/NMI
  frames. A stack that wraps past $00 is not followed.
- **The in-core debug loop** is the Z80's `z80-debug-loop.c`, with `Z80_DEBUG_LOOP_PC()`,
  `Z80_DEBUG_LOOP_STEP()` (bus cycles until the next opcode fetch is pending),
  `Z80_DEBUG_LOOP_HISTORY_STOP_NOW()` and `Z80_DEBUG_LOOP_ACCESS_HIT()` defined by the core. The bare
  machine is the example (`test/harness/m6502/m6502-bare.c`).
- **Execution history** (`m6502-history.c`): the core calls `M6502_HISTORY_HOOK(c)` at each opcode fetch,
  after deciding whether an IRQ, NMI or reset replaces the opcode, with the registers still as they were.
  A record keeps the Z80 record's shared fields at their offsets (sequence, frame, kind, PC, SP as
  $0100 + S at 38, the bytes, the context) and puts A X Y S P, the CPU index and the cycle count where the
  Z80 has register pairs; the header's magic "KH65" tells the reader which layout it holds. Reverse
  debugging's positions, stop target, rewind and verification are the Z80 recorder's (C64 Phase 7f): a position's
  phase (`M6502_HISTORY_PHASE`, 0 by default) is 1 while the CPU is inside the newest record's instruction, and a
  core asks `m6502HistoryStopNow()` at its instruction boundaries. The ring logic is a copy of the Z80's (sharing it would rebuild every Z80 core).
- **The access profile** is the Z80 cores' `z80-profile.c`, shared: its CPU reads are macros
  (`Z80_PROFILE_PC/SP/INTERRUPT_DEPTH/INT_IM2`, Z80 defaults), which a 6502 core sets to its PC, $0100 + S,
  the shadow stack's interrupt depth and 0. The machine's bus loop calls the hooks: `FETCH` for code
  bytes (the opcode only once the tick knows no interrupt replaced it), `READ`/`WRITE` for data accesses,
  `END` at each instruction's end, `MARK`/`INT`/`ACK_END` around an IRQ/NMI sequence, and the call events
  (JSR a call, BRK a call through a vector, RTS/RTI returns). The bare machine's `bareCycle` is the
  example. Instruction lengths for the analyses: `src/common/profile/m6502InstructionLength.ts`.
- **Several CPUs in one machine** (CPU_NEUTRAL_DEBUGGING.md §4): each CPU keeps its own breakpoint table and
  the machine picks a *debug target*. The shared loop takes the target's PC, flags
  (`Z80_DEBUG_LOOP_FLAGS`) and steps; `Z80_DEBUG_LOOP_BEGIN` hands the machine the run's masks, so its
  step can end at another CPU's instruction boundary when that CPU reaches a breakpoint (or touched a
  flagged address), which `Z80_DEBUG_LOOP_STOP()` then reports. The exports take a CPU index in
  `m6502-cpu-exports.c`'s indexed mode (`M6502_EXPORT_CPU_AT`). `test/harness/m6502/m6502-dual.c` is the
  example (two 6502s, each with its own 64K, like a C64 and its drive).
- **Conditions** run on the shared bytecode VM; the 6502's registers are ids 64-69 (A, X, Y, S, P, PC),
  a flag test reads P, and the time is the cycle count.

## Variants and configuration

| Variant | Port | Floating bits (fade, cycles) | NMI |
|---|---|---|---|
| `M6502_NMOS` | none | - | yes |
| `M6502_6510` | bits 0-5 | 6, 7 (350,000) | yes |
| `M6502_8500` | bits 0-5 | 6, 7 (1,500,000) | yes |
| `M6502_8502` | bits 0-6 | 7 (53,000) | yes |
| `M6502_7501` | bits 0-4, 6, 7 (no P5 latch: reads 0) | - | no pin |

`aneMagic`/`lxaMagic` are the ANE ($8B) and LXA ($AB) constants (CPU §6.3). `m6502Init` sets Harte's
$EE/$EE; a C64 machine sets VICE's game-compatible $EF/$EE.

## Open questions and the defaults chosen

| # | Question | Default here |
|---|---|---|
| CQ1 | ANE/LXA constants per model | $EE/$EE in the core; the machine sets its own |
| CQ2 | Port fade time per variant | the table above: the most cited values, without VICE's random part (reproducible runs) |
| CQ3 | Dummy accesses in watchpoints | the `dummy` pin is there; the debugger's choice (Phase 2) |
| CQ4 | 8500 vs 6510 beyond the fade | none modelled |
| CQ5 | Interrupt samples during a RDY hold | the held cycle's sample is replaced in place (IRQ) or accumulated (NMI edge); not shifted. To be checked against the VICE testprogs in Phase 4 |
| CQ6 | When an SO edge becomes visible to `BVC` (CPU OQ1) | V is set at the end of the tick that sees the edge. To be checked with the 1541 (Phase 6) |
| CQ7 | SHx under RDY (CPU §6.4) | "& (H+1)" drops when RDY held the cycle before the write; the address keeps it |
| CQ8 | Power-on registers (CPU OQ9) | A = X = Y = 0, S = 0 (the reset sequence leaves $FD), P = I set, D clear |

## Tests

`test/m6502-hw/` runs the bare machine in `test/harness/m6502/` (64K of RAM and one core; its build is
`dev/scripts/build-m6502-bare-wasm.cjs`, test-only):

- `harte-sample.test.ts`: 16 of Tom Harte's cases per opcode (MIT, committed with its notice), every bus
  cycle checked. `harte-full.test.ts` (slow tier) runs all 2.56 million when they are fetched
  (`npm run cbm-tests:fetch -- harte`). **On 2026-11-28 every one of them passed**, bus cycles included, and again after the shadow call stack and the `code` pin (Phase 2, step 2).
- `dormann.test.ts`: Klaus Dormann's functional test (GPL-3, fetched, never committed), decimal mode on.
  **Passed on 2026-11-28.**
- `decimal.test.ts`: ADC and SBC in decimal mode for every input, against Bruce Clark's published rules.
- `m6502-debug.test.ts`: the shadow stack, the exports, the in-core debug loop stopping exactly where
  single steps do (execution, access and extra stops, frame ends, conditions decided in the core).
- `m6502-behaviour.test.ts`: what single-instruction tests cannot see: IRQ/NMI timing, hijacking, RDY,
  SO, JAM, RESET, the ports, SHx under RDY, the magic constants.
- `m6502-history.test.ts`, `m6502-profile.test.ts`, `m6502-host.test.ts`, `m6502-dual.test.ts`: the
  history recorder, the profile, the machine base and two CPUs in one machine.
- `m6502-equivalence.test.ts`: in-core stops equal instruction-by-instruction stops (single and two-CPU);
  `m6502-determinism.test.ts`: no run mode changes machine state; `m6502-debug-budgets.perf.test.ts`
  (`npm run test:perf`): the D14 budgets.
- `npm run benchmark:m6502`: 231 M cycles/s measured on 2026-11-28 (target: above 50 M).

## Provenance

Klive's own code (plan D1). It was written from the research pack
(`dev/research/commodore/CPU_6502_FAMILY.md`) and the 6502's published documentation. The pack's
facts include some taken from VICE (GPL, facts only: the ANE/LXA constants, the SHx rules, the fade
times) and a prose description of floooh's cycle-stepped design (zlib), which the plan names as the
reference model. No emulator's source code was opened, copied or translated for it. Harte's tests decided
one behaviour, the bus pattern of the JAM opcodes, which is recorded in them.
