# The C64 Test Harness

Runs the real C64 WASM core (`src/emu/machines/commodore/c64/wasm/`, read its README first) and drives it
only through its exports: memory as the CPU sees it, the keyboard matrix, the CPU's registers, the
raster position and the frame buffer. No mocks. Hardware tests live in `test/c64-hw/`.

```ts
import { createC64Session, createTestRomSession } from "../harness/c64";

const c64 = createC64Session().bootToBasic(); // the real ROMs, to READY
c64.typeText("PRINT 2+3\n").runFrames(5);
expect(c64.screenText()).toContain(" 5");
```

- `createC64Session()` powers on a PAL C64 with the bundled ROMs (`test/harness/commodore/roms.ts`).
- `createTestRomSession(program, options)` runs **Klive's test ROM** (`../commodore/testRom.ts`) in place of the
  KERNAL: the program sits at $E000, RESET points there, NMI and IRQ point at an `RTI` unless given. No
  Commodore code runs, so a hardware test sees only its own program.
- `bootToBasic()` runs until the KERNAL waits for a key: the PC in the key-wait loop $E5CD-$E5D4 (found
  by running the KERNAL 901227-03 to READY), an empty keyboard buffer ($C6) and "READY." on the screen.
- `createC64Machine()` (`machine.ts`) is the IDE's host, `C64WasmV2Machine`, on the same core and ROMs: for
  tests of what the host adds (the debug loop, code injection, the CLI's runs). `bootMachineToBasic(machine)`
  runs its plain frames to READY.
- `runFrames`, `runCycles`, `step`, `runTo`, `runUntil` advance the machine; a frame starts at raster
  line 0, cycle 1.
- `peek` is the CPU's view without side effects (an I/O read that would clear a register does not);
  `ram` and `poke` are the RAM underneath.
- `typeText` types through the keyboard matrix (`keys.ts`, C64_SYSTEM.md §4.1): each key is held for 3
  frames and released for 3, so the KERNAL's scan (once per interrupt) sees every press.
- `frame()` is the frame buffer: one colour index per pixel, every cycle of every line (504 × 312 on PAL).
- `pixelAt(x, line)` reads it at the VIC's X coordinate (the one the border comparators and sprite X use;
  PAL). `sprite(n)` is sprite n's DMA, display, MC, MCBASE and expansion flip-flop.
- `stores([address, value], ...)` assembles `LDA #value; STA address` pairs and `program(...)` appends
  `JMP *`, for setting chips up from the test ROM. `jump(address)` moves the CPU at an instruction
  boundary, so a test can place a write in an exact cycle (`step` until `raster` says the next cycle,
  then jump into a run of NOPs before the store; `test/c64-hw/sprites.test.ts`, crunching).
- `storeIn(line, cycle)` does that for the test ROM's `storeRoutine(store)` ($E100: NOP, NOP, a 4-cycle
  store, `JMP *`): the store writes in phi2 of that cycle. `cyclePixels(line, cycle)` is the 8 pixels a
  cycle rendered, `matrix(i)` the VIC's line buffer.
- `createC64Session(chip)` and `createTestRomSession(program, { chip })` pick the VIC-II (`VIC2_CHIPS`);
  the default is the PAL 6569.
- The Datasette (step 7m, `cbm-tape.c`): `insertTap(tap)` puts a `.tap` file in the deck with PLAY held,
  `recordTape()` holds RECORD & PLAY on a blank, `ejectTape()` releases the keys; `tape` is the deck's mode, motor,
  counter (cycles), end and the recording's revision; `recording()` is the recorded pulse data (TAP v1, without a
  header: `writeTap` from `TapFile.ts` makes the file). A KERNAL LOAD plays about 11 s of tape (the header's leader),
  about 3.7 s of a test's time: `test/c64-hw/tape-load.test.ts`, `tape-save.test.ts`.
- The cartridge port (step 7n, `c64-cart.c`): `insertCart(image)` lays a `CrtImage` (`CrtFile.ts`: `readCrt`,
  `rawCartridge`) out in the core and powers the machine on, as the IDE does; `removeCart()` empties the port (and
  powers on); `reset()` pulls RESET (the cartridge's registers clear); `cart` is the type, the bank and control
  registers and the lines the PLA sees (1 = high). `test/c64-hw/cartridges.test.ts` builds its cartridges with
  Klive's 6502 assembler.
- `autostartPrg(prg)` loads a PRG at the READY prompt as VICE's inject mode does and types RUN;
  `columnX()` maps frame-buffer columns to VIC X on every chip.
- `viceTestprogs.ts` runs VICE's testbench programs (fetched by `npm run cbm-tests:fetch -- vice`);
  `runViceTestprogs.ts` writes a report, `probeViceTestprog.ts <folder/program> <rows>` prints one test's
  rows against the reference's. The core README's "VICE testprogs" section has the commands.
- `demoEffects.ts` assembles the demo-effect programs (`test/c64-hw/effects/`, Klive's 6502 assembler) into
  PRGs and runs them to their debug-cartridge exit; `vicePicture()` (in `viceTestprogs.ts`) frames the
  picture as VICE's screenshots do. The core README's "Demo effects" section says how they were checked.

The core is built by `dev/scripts/build-c64-wasm.cjs` when a source is newer than the artifact. Its
exports start with `c64`, so `test/vitest.setup.ts` keeps it out of the unit tier; `test/c64-hw/` is
listed in `build/e2e-tests.ts`.
