# The Commodore 64 and the VIC-20 in Klive

What a session needs before working on either machine: where things are, the rules, the models, and what is open.
The plans hold the full record: `dev/plans/commodore/COMMODORE_PLAN.md` (the phases and decisions D1-D16),
`C64.md` (the machine, its models and Phase 8, §11), `IDE_INTEGRATION.md` (Phase 7, D-7.x),
`DRIVE_1541.md`, `CPU_6502_CORE.md`, `SID_STAGE_A.md`/`SID_STAGE_B.md`. The research pack is
`dev/research/commodore/`.

## Where things are

- **The core:** one C/WASM core, `src/emu/machines/commodore/c64/wasm/` (read its `README.md` first): the
  shared 6502 (`src/emu/m6502/`), the VIC-II (`vic2.c`), the CIAs, the SID with its analog stages, the glue,
  the cartridge port, the Datasette and drive 8 (the shared 1541 in `src/emu/machines/commodore/common/wasm/`,
  its own 6502 and VIAs). Build with `node dev/scripts/build-c64-wasm.cjs`; benchmark with
  `npm run benchmark:c64-wasm`.
- **Shared by the Commodore machines** (step 9b): in the core, drive 8's block (`drive8-host.h` and companions, see the
  common README); on the host, `CbmMachineBase.ts` (registers, history, profile, the two-CPU debugger, frames, disks,
  tape, state files, typing), `CbmDisks.ts`, `CbmTape.ts` and `cbmDriveState.ts`, which read a core through its neutral
  names (`cbmCore.ts`: `c64DiskInsert` is `diskInsert`). Shared code asks the machine (its abstract members), never
  names one. Persisted names keep the C64's (`c64DrivePanel`, `c64Cartridge`, `c64.runFromDisk`).
- **The VIC-20** (milestone M2, `dev/plans/commodore/VIC20.md`): its core is `vic20/wasm/` (read its README),
  its harness `test/harness/vic20/`, its tests `test/vic20-hw/`. The VIC is judged by real chips' dumps and xvic's pictures and recordings
  (`test/vic20-hw/xvic-references/README.md`); a real machine's report beats xvic. In the IDE it
  is `Vic20WasmV2Machine.ts` on `CbmMachineBase`, models in `vic20Profiles.ts`, the RAM
  expansion a machine setting (`MC_VIC20_RAM`, Settings › Machine), the cartridge a medium of its own (`MEDIA_VIC20_CARTRIDGE`,
  `Vic20CartFile.ts`), the control port's device another
  (`MC_VIC20_PORT_DEVICE`, Machine › Input). `node dev/scripts/vic20-ide-check.cjs` types BASIC, tapes, cartridges, the debugger, a state file and projects in
  the running app (`projects`: only those; `panels`: the virtual keyboard, the panels and the listings); `dev/scripts/vic20-tape-oracle.ts` exchanges tapes with xvic; `cbm-disk-ide-check.cjs vic20` (or `c64`) checks drive 8 there.
  Its placement rules are `src/common/commodore/vic20CodePlacement.ts`, keyed by the RAM blocks; Run refuses code the RAM does not fit and never
  changes the machine, but opening a `.prg` does. `dev/scripts/vic20-export-oracle.ts` starts the exports on xvic. The user docs' tables and programs are
  checked on the core by `test/vic20-hw/docs-examples.test.ts`: change the page and the test sees it.
- **Shared by both machines' views:** the virtual keyboard (`CbmKeyboard.tsx`; a machine gives a `CbmKeyboardModel` and its colour tokens; the
  legends are generated from the ROMs by `dev/scripts/cbm-key-legends.cjs`), the VIA rows (`CbmViaSections.tsx`, also the
  drive's), the BASIC listing (`cbmBasicListing.ts`), the KERNAL's names (`kernalJumpTable.ts`, one table per machine).
- **The host:** `C64WasmV2Machine.ts`, on `CbmMachineBase`. A model is a profile (`c64Profiles.ts`): the VIC-II chip and its timing
  (`C64_TIMINGS` in `c64MachineInfo.ts`), the CIAs, the SID, the KERNAL, and the parts the model has
  (keyboard, Datasette, serial port, BASIC). Nothing reads "which C64" from a literal; it comes from the profile.
- **The ROMs:** committed in `src/public/roms/commodore/`, described by `src/common/commodore/cbmRomSets.json`
  (hashes checked by a test), the provenance in `cbm-roms-readme.txt`. Klive ships them by the author's
  decision (plan D2) and claims no licence.
- **The IDE:** machine menus `src/main/machine-menus/c64-*.ts`, both machines' drive 8 in `cbm-disk-menus.ts` and Datasette in `cbm-tape-menus.ts`; panels VIC-II, CIA, SID and 1541 Drive in the
  Debug activity; the media strip in `src/renderer/appEmu/machines/spectrumMedia.ts`; code placement for
  Run/Debug/export in `src/common/commodore/codePlacement.ts` (the C64's rules; `basicProgram.ts` and `programFiles.ts` are both machines'); the virtual keyboard
  `src/renderer/appEmu/Keyboard/C64Keyboard.tsx`.
- **Assemblers:** the Klive 6502 assembler (`src/main/m6502-compiler/`, `.k6502.asm`, see AGENTS.md) and the
  external ca65 (`src/main/ca65-integration/`; `ca65-target.ts` picks the target from the machine and writes the VIC-20's
  linker configuration for its RAM; `dev/scripts/ca65-ide-check.cjs [c64|vic20]` checks it in the running app).

## Rules

- **Provenance (plan D1):** Klive's own code. VICE, reSID/reSIDfp and the other GPL emulators are read for facts
  only, recorded in Klive's words. VICE (x64sc) and sidplayfp are oracles: run, never read for design, and only
  the observed results of Klive's own test programs are recorded.
- **Test material (D16):** Lorenz's suite may be committed; the VICE testprogs, Dormann's tests and the full
  Harte set are fetched (`npm run cbm-tests:fetch -- vice`) into the git-ignored `.local/commodore/`.
- **Pass lists only grow:** `src/emu/machines/commodore/c64/wasm/*-testprogs-pass.txt` lists the VICE testprogs
  the core passes, per chip (`[vicii-pal]`, `[vicii-ntsc]`, `[vicii-ntscold]`, `[vicii-pal vicii-new]`, ...);
  `*-known.txt` pins the exact result of every entry that fails. `test/c64-hw/vice-testprogs.test.ts` runs
  both (archived, ~37 minutes: `npm run test:archive`; a sample of the pass lists,
  `smoke-testprogs.txt`, runs in the slow tier through `vice-testprogs-smoke.test.ts`); `test/harness/c64/runViceTestprogs.ts` runs a whole folder with a report, and `PIN=1`
  rewrites the known list after review.
- **Fast paths are proved:** each one has a compile switch whose 0 builds the reference (`VIC2_FAST`, `CIA_FAST`,
  `VIA_FAST`, `DRIVE1541_FAST`, `C64_SID_LAZY`, `C64_DRIVE_LAZY`) and a differential test: `test/c64-hw/fast-paths.test.ts`
  (pixels, sound samples, RAM, chips) and `test/c64-hw/drive-lazy.test.ts` (the drive). They hold the core at 10x real
  time in the gate's workload; run `npm run benchmark:c64-wasm` after a change to a cycle's code.
- **The SID and drive 8 run late:** their cycles are owed and run in batches. Code that reads them or adds a run export
  calls `c64SidSync`/`c64DriveSync`/`c64RunSync` first (core README, "Speed").
- **Tests run the real machine:** the harness in `test/harness/c64/` (`createC64Machine(config, modelId)`,
  `bootMachineToBasic`); hardware tests go in `test/c64-hw/`, the drive's in `test/drive-hw/`. A test that
  runs the core goes in `build/e2e-tests.ts`.

## The models (Phase 8, D-8.2)

C64 PAL (the default), C64 NTSC, the 1982 PAL (6569R1) and NTSC (6567R56A), C64C PAL (8565) and NTSC (8562),
SX-64, C64 Games System and Drean (6572, PAL-N). The TV window is 384 pixels wide from buffer column 100 on
every chip; PAL and PAL-N show lines 16-287, NTSC 41 to the frame's end (222 lines, 221 on the 6567R56A). The
SX-64 has no Datasette; the C64GS has no keyboard, Datasette or serial port (drive 8 is off its bus) and no
BASIC, so Run and programs are refused there (D-8.4-D-8.6). PAL-M (6573) stays hidden.

## Open

`C64.md` §11 lists Phase 8's steps; the VIC-II's open items are in the core README; the known-failure lists
say which testprogs still fail. The VIC-20's open items: `VIC20.md` §8 ("Open after M2") and §12.
