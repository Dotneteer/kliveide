# The Bare 6502 Machine

A test-only machine for the shared 6502 core (`src/emu/m6502/wasm/`, read its README first): 64K of flat
RAM and one CPU of any variant, nothing else. The CPU's own tests in `test/m6502-hw/` run on it.

- `m6502-bare.c` is the machine (one translation unit that includes `m6502.c`); every bus request is
  served from RAM, or from the processor port at `$00`/`$01` on a variant that has one (the write also
  reaches the RAM). Built by `dev/scripts/build-m6502-bare-wasm.cjs` into
  `src/emu/m6502/wasm/dist/m6502-bare.wasm` when a source is newer; never shipped.
- `bare.ts` is the TypeScript side: `new BareM6502(variant)`, `ram`, `setState`, `registers`, the input
  pins (`irq`, `nmi`, `rdy`, `so`, `portIn`), `run(cycles)`, `step()` (to the next opcode fetch),
  `runToTrap()` (until an instruction jumps to itself) and a bus log (`startLog`/`log`).
- `harte.ts` runs one of Tom Harte's single-instruction cases and lists its differences.

`run(n)` runs n bus cycles: each serves the pending request, then ticks. Set an input pin between runs
to change it from a given cycle on; `setState` makes the opcode fetch at `pc` the pending request.

The exports start with `m6502`, so `test/vitest.setup.ts` keeps it out of the unit tier; its tests are
listed in `build/e2e-tests.ts`.
