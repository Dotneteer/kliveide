# ZX80 and ZX81 plan

**Status: built.** The author asked for the whole migration at once, so it was built in one go, without a
review after each step. The questions at the end are open; until the author answers them, the plan's
defaults hold.

## Goal

The Sinclair ZX80 and ZX81 of the current Klive IDE, as accurately as it runs them, with its eight models:

| Machine | Models (the current IDE's ids) |
|---|---|
| ZX81 | `zx81/zx81-16k`, `zx81/zx81-1k`, `zx81/zx81-64k`, `zx81/zx81-16k-us` (Timex Sinclair 1000), `zx81/zx81-1k-us` |
| ZX80 | `zx80/zx80-16k`, `zx80/zx80-1k`, `zx80/zx80-8krom-16k` (the ZX81's ROM in a ZX80) |

It builds on the 48K plan (`ZX_SPECTRUM_48_PLAN.md`) and those after it, and keeps their decisions. What the
current IDE has is in `.ai/current-klive-features.md`, Part 1 §8; the code is ported from `master`'s commit
`9189b86a72`.

**Left out**, as for the machines before: the debugger, the history, the profiler, code injection, the viewers
(the BASIC listing, the disassembler's `RST` rules, the system variables) and the TV noise shown without sync.
The current IDE's own open items stay open: a ZX80 `SAVE` to a `.o` file, the add-on boards and TZX tapes.

## Decisions

### The machine

- **N1. One core, ported file by file.** `Zx8081Machine` is a class of its own, not a `ZxSpectrumCore`: the CPU
  draws the picture, there is no ULA raster, no contention and no sound. Its partial files keep the C files'
  split: memory, keyboard, ULA, video, tape.
- **N2. A model is data, and the host sees two machines.** `Zx8081Model` picks the ULA (`IsZx81`), the ROM
  (`HasZx81Rom`), the RAM and the TV standard at a hard reset. The ZX80 with the 8K ROM is a ZX80: it has no NMI
  generator, so it stays in FAST mode. To the host the ZX80 and the ZX81 are two machine ids of one class, as the
  Scorpion and the 128K are.
- **N3. The notices ship.** The ULA's logic and the tape's pulses come from Clock Signal (MIT), so its licence goes
  with the app (`Licenses/clock-signal-license.txt`), and the ROMs' notice beside the other ROMs'. The ROMs are free
  for non-commercial use only. `kit` fails without the two files.
- **N4. A hook on the Z80's bus.** The ZX81's WAIT needs the tacts of an NMI's acknowledge, so `IZ80Bus` has
  `DelayNmiAck`. The other machines add the 4 tacts the CPU added before.
- **A1. A machine without sound gives silent samples** at the rate asked for, because the host paces nothing by
  sound but fills its ring from every machine.

### Tapes

- **T1. Real-time play** through port $FE's bit 7, with the motor following the ROM's LOAD.
- **T2. Fast load** traps the ROMs' byte routines.
- **T3. A ZX81's SAVE** comes back as a `.p` file, named after the program. The ZX80's does not, as in the current IDE.
- **T4. The program files** `.p`, `.81`, `.o` and `.80` are read by `ZxProgramFile`, which makes the tape's one block.

### The host

- **R1. A tape for each system.** A tape belongs to a `TapeSystem` (Spectrum, ZX80, ZX81), as a disk belongs to
  its system: `MachineController` keeps one of each, so no machine finds another's tape in its deck. The ROM decides,
  so the ZX80 with the 8K ROM plays the ZX81's tapes.
- **U1. The models** have two submenus of Machine › Machine Type.
- **U2. Machine › Tape › Load and Run** restarts the machine and types the ROM's `LOAD`, then `RUN` once the load
  is over. The current IDE does it with the `tape-load` command of its command prompt, which this one does not have yet.
  `RUN` waits in the background, because a real-time load takes minutes and must not block the virtual keyboard. It is
  dropped when the tape stopped without the ROM's report: the program ran itself, or the user broke in.
- **U3. Select Tape File...** offers the machine's files, and a file of another system is refused with the reason.
- **K1. The host's keys** follow the ROM (`Zx8081KeyMapping`): EDIT is SHIFT and 1 on the ZX81's, SHIFT and NEW LINE on
  the ZX80's. The full stop has Symbol Shift's place in the matrix, but is no shift, so a click does not latch it.
- **K2. The virtual keyboards** are the current IDE's (`Zx81Keyboard`, `Zx80Keyboard`), which follow the ROM too. PI is
  written out, as the IDE's font has no Greek letters. A pressed key is tinted with the accent.

### Tests

- **Q1.** `build/zx8081-reference.mjs` records 19 scenarios on the C core, and two boots instruction by instruction.
- **Q2.** The current IDE's core tests are ported, with their picture goldens. Two goldens of animated programs
  depend on the frame a key was typed in: the hi-res one is looked for over some frames, and the DeZog sample's is
  replaced by a check that it fills the screen, as its reference run compares every frame.
- **F1.** `build/zx8081-benchmark.cs` measures the frame.

## Steps

1. [x] The Z80's hook, the core, the models, the ROMs and their notices (N1-N4, A1).
2. [x] The program files, the tape and SAVE (T1-T4), with the reference runs and the ported tests (Q1, Q2).
3. [x] The host: the tapes by system, the models, the menu, Load and Run and the file picker (R1, U1-U3).
4. [x] The host's keys and the two virtual keyboards (K1, K2).
5. [x] The benchmark, the notes and the documentation (F1).

   One run on the author's Mac (arm64). No frame allocates, and every clock multiplier keeps real time:

   | | 1x | 24x |
   |---|---|---|
   | ZX81, SLOW | 0.193 ms | 4.564 ms |
   | ZX81, FAST | 0.198 ms | 4.658 ms |
   | ZX80 | 0.193 ms | 3.663 ms |

   At 24x they take more than the Spectrum's 2.3 ms: the CPU runs an instruction for every character of the
   picture, and the picture is drawn at every multiplier.

   The kit was built and smoke-tested on macOS (arm64) only; Windows and Linux are left to the pull request's `kits` label.
   With a Homebrew `clang` first on the path the kit's link fails (`library 'dl' not found`): run it with `PATH=/usr/bin:$PATH`.

## Questions for the author

- **Q-A. Load and Run** is on the menu for the ZX80 and the ZX81 only. Should the Spectrums get it too? The plan leaves it to
  the command prompt's plan.
- **Q-B. The ROMs' notice** allows non-commercial products only, as the current IDE's does. Is that right for this one?
