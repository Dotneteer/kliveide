# Klive.Emulation

The emulated machines, in plain C# with no Avalonia, and AOT-compatible (ZX Spectrum 48K plan,
N6). Its tests are in `tests/Klive.Emulation.Tests`.

The code is a port of the current Klive IDE's C cores (the wasm folders under its src/emu), not a
redesign (N2). Each C file becomes one C# file with the same functions in the same order, under
the C# naming rules, and each starts with a comment naming its C source and the commit it was
ported from. A fix made in one IDE's core is carried to the other by hand, and a difference in
behavior points to one function.

## The Z80

`Z80/` holds the CPU, ported from the current Klive IDE's src/emu/z80/wasm/z80.c.

- `Z80Core` holds the state: the registers (`RegisterPair` keeps a pair and its two halves in one
  place, as the C union does), the signals, the interrupt state, the tact counter and the debug
  data (the step-out stack, the data-access log, the last port and Next register access).
  `Reset` is power-on; `SoftReset` is the reset button, which keeps BC, DE, HL, their alternates,
  IX and IY.
- `Z80Cpu<TBus>` runs it. `ExecuteCpuCycle` runs one cycle: an interrupt, a prefix or an
  instruction, as the C function does. The instructions are split over partial files by table:
  `Standard`, `Extended` (ED, with the ZX Spectrum Next's Z80N instructions when `Z80NMode` is
  on), `Indexed` (DD and FD) and `Bit` (CB, DDCB and FDCB). The C core's jump tables became
  `switch` statements, and its macro families (the shifts, BIT, RES and SET over every register)
  became one method each that decodes the opcode's register and bit fields.
- `IZ80Bus` is what a machine connects: memory, ports, timing and the points where the machine
  takes part in an instruction. Each member stands for one of the C core's hook macros. The bus
  is a struct type argument, so the JIT makes a copy of the CPU for each machine and inlines the
  hooks, as the C macros were (N3). Measured on the plan's workload, this is 1.4 times as fast as
  calling the hooks through the interface; `build/z80-bus-benchmark.cs` repeats the measurement.

A bus implements every member, with an empty method for a hook it does not need; a default
interface method would box the struct. The timing hooks add the tacts themselves: a plain machine
adds 3 for a memory cycle and 4 for an I/O cycle.

Not ported yet: the history, profile, condition and debug-loop parts, which come with the
debugging plans (the code keeps a `History:` or `Profile:` comment where the C calls them), the
CMOS and T80N variants, and the hooks only one other machine defines (the Videoton TVC's
opcode-fetch delay, the ZX81's NMI acknowledge wait, the split I/O cycles, the Next's suppressed
write).

## Rules

- No Avalonia, no I/O, no threads: a machine is an object the caller drives (N4). Several can run
  in one process.
- Nothing allocates while a machine runs (N8).
- The tact counter is a `long`, so it never wraps (N5).
- Port faithfully first; clean-ups wait until the machine's tests pass (N2).
