# The VIC-20 Test Harness

Runs the real VIC-20 WASM core (`src/emu/machines/commodore/vic20/wasm/`, read its README first) and drives it only
through its exports: memory as the CPU sees it, the keyboard matrix, the CPU's registers, the beam and the frame
buffer. No mocks. Hardware tests live in `test/vic20-hw/`. It follows the C64's harness (`../c64/README.md`).

```ts
import { createVic20Session, VIC20_RAM } from "../harness/vic20";

const vic = createVic20Session("ntsc", VIC20_RAM.blk1).bootToBasic(); // the real ROMs, 8K, to READY
vic.typeText("PRINT 2+3\n").runFrames(5);
expect(vic.screenText()).toContain(" 5");
```

- `createVic20Session(model, ram)` powers a machine on: `VIC20_MODELS` (`pal`, `ntsc`, `vic1001`: the VIC and the ROMs)
  and the RAM expansion, `VIC20_RAM`'s bits ORed (any combination).
- `createTestRomSession(program, { model, ram, ... })` runs **Klive's test ROM** (`../commodore/testRom.ts`) in place of
  the KERNAL: no Commodore code runs, so a hardware test sees only its own program.
- `bootToBasic()` runs until the KERNAL waits for a key: the PC in the key-wait loop $E5E8-$E5EF (found by running the
  three KERNALs to READY; it is at the same address in all of them), an empty keyboard buffer ($C6) and "READY.".
- `runFrames`, `runCycles`, `step`, `runUntil` advance the machine; a frame starts at line 0, cycle 0 (33 on NTSC). `storeIn(line,
  cycle)` places a store of the test ROM's `storeRoutine` in an exact cycle.
- `peek` is the CPU's view without side effects; `ram`, `poke` and `colorRam` are the memory underneath. `vic(n)` is a
  VIC register as written.
- The control port: `x.vic20SetJoystick(switches)` (`JOY` in `vicInput.ts`), `x.vic20SetPot(x, y)`, `x.vic20SetLightPenAt(dot,
  line)`. `setLightPen(low)` pulls the light pen's line; `autostartPrg(prg)` puts a program in memory at READY and types RUN.
- Drive 8: `mountD64(image)` puts a disk in it and `readDisk()` reads the disk back as a D64; `command(line)` types a line and waits
  for READY, `untilDriveIdle()` until the motor stops. Boot, then wait before the first disk command (the core's README, "The
  hardware model": the DOS is not ready yet).
- The Datasette: `insertTap(tap)` puts a tape in with PLAY held, `recordTape()` a blank with RECORD, `ejectTape()` takes it out; `recording()` is what the
  KERNAL wrote, as TAP pulse data, and `tape` the deck's state.
- `insertCartridge(image)` puts ROM into its blocks; `powerOn()` starts the machine with it.
- `typeText` types through the matrix (`keys.ts`, read from the running KERNAL).
- `frame()` is the frame buffer: one colour index a dot, every cycle (4 dots) of every line (284 x 312 on PAL, 260 x 261
  on NTSC).

`vicProbes.ts` builds ROMs that write VIC registers at exact cycles of every frame (`Probe`); `vicPictures.ts` lists the picture
cases and compares them with xvic's (`test/vic20-hw/xvic-references/README.md`). `viceTestprogs.ts` runs VICE's testprogs and
compares scans with real machines' dumps; `runViceTestprogs.ts` reports them and, with `PIN=1`, rewrites the lists.

`vicSounds.ts` lists the sound cases, plays them on the core and measures a recording, Klive's or xvic's. `vicInput.ts` has
the ROM that reads the control port, for Klive and xvic alike, and `vicDisk.ts` the disk sessions both run.

`machine.ts` creates the IDE's host instead (`createVic20Machine(config, modelId)`, `bootMachineToBasic`,
`machineScreenText`, and `machineImage` to compare two machines' states), for tests of what the host adds to the core: `test/vic20-hw/machine-host.test.ts`.

The core is built by `dev/scripts/build-vic20-wasm.cjs` when a source is newer than the artifact. Its exports start with
`vic20`, so `test/vitest.setup.ts` keeps it out of the unit tier; `test/vic20-hw/` is listed in `build/e2e-tests.ts`.
