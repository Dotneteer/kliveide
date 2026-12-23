# ZX Spectrum clones plan

**Status: built.** All nine steps are built. The questions at the end are open; until the author answers
them, the plan's defaults hold.

## Goal

The clones of the ZX Spectrum that the current Klive IDE runs, as accurately as it runs them:

| Clone | A clone of | The current IDE's id |
|---|---|---|
| Pentagon 128 | the 128K | `sp128/pentagon` |
| Scorpion ZS-256 | the 128K | `scorpion/zs256` |
| Timex Computer 2048 | the 48K | `timex/tc2048` |
| Timex Computer 2068 | the 48K, with more hardware | `timex/tc2068` |
| Timex Sinclair 2068 | the same, NTSC | `timex/ts2068` |

These are all of them: the current IDE has no clone of the +2 or the +3. Two devices come with
them: the Beta 128 disk interface, which the Pentagon and the Scorpion have, and the 2068s'
cartridge port, the DOCK.

It builds on the 48K, 128K and +2A/+3 plans (`ZX_SPECTRUM_48_PLAN.md`, `ZX_SPECTRUM_128_PLAN.md`,
`ZX_SPECTRUM_P3_PLAN.md`), and is read as they are: items marked *To check* are confirmed in
their step.

## What the current Klive IDE has

Paths are relative to `/Users/dotneteer/source/kliveide`, at `master`'s commit `9189b86a72`. The
inventory is `.ai/current-klive-features.md`, Part 1 §2, §4, §5 and §13.

- **The Pentagon and the Scorpion are timings of the 128K's core** (`sp128ApplyTiming` in sp128.c,
  the numbers in `sp128Timings.ts`):

  | | 128K | Pentagon | Scorpion |
  |---|---|---|---|
  | Clock | 3,546,900 Hz | 3,500,000 Hz | 3,500,000 Hz |
  | Frame | 311 × 228 = 70,908 T | 320 × 224 = 71,680 T | 312 × 224 = 69,888 T |
  | Interrupt | 35 T | 36 T | 32 T |
  | Contention | yes | no | no |
  | Floating bus | yes | no, reads $FF | yes |
  | Late timing, snow | yes | no | no |

  The Pentagon's tables are moved 62 T later, as its interrupt is not at a line's start.
- **The Scorpion's memory:** 256K in 16 banks. $1FFD has bit 0 for RAM bank 0 at $0000, bit 1 for the service
  ROM and bit 4 for banks 8 to 15. Both paging ports decode more address lines than the 128K's. It has
  four ROMs: the editor, 48 BASIC, the service monitor and TR-DOS.
- **The Beta 128** (zx-spectrum-beta128.c, 153 lines, over the shared wd1793.c, 950 lines): a WD1793
  controller with its byte and seek timing, a system register, and two drives.
  - A fetch from $3D00-$3DFF with 48 BASIC in pages the TR-DOS ROM in; a fetch from RAM pages it out.
    Its ports answer only while it is in.
  - The controller is lazy: each port access first plays the events that fell due since the last.
  - The SAM Coupé uses wd1793.c too.
- **TR-DOS disks** (`src/emu/machines/disk/trd/trdImage.ts`): `.trd` images and `.scl` containers. A
  written sector is patched in a `.trd`; an `.scl` is never written back, but can be saved as a `.trd`.
- **The Timex core is the 48K's with the SCLD** (timex.c, 237 lines, and zx-spectrum-scld.c, 268),
  Timex's own ULA, at 3,528,000 Hz:
  - port $FF chooses the second display file, 8 × 1 attributes or 512 × 192 in two colors, and can
    hold the interrupt back;
  - the picture is 704 pixels wide in every mode, two for one of the Spectrum's;
  - the TC2048 has a Kempston joystick port;
  - the 2068s page 8K chunks from HOME, DOCK and EXROM through ports $F4 and $FF, have an AY on $F5
    and $F6 whose register 14 reads two joysticks, and take `.dck` cartridges.
- **ROMs.** Klive cannot ship TR-DOS, the Scorpion's or the Timex ROMs. The user names their own files
  in the settings. Without them the Pentagon has no drives, the Scorpion boots the 128K's ROMs, and
  the Timex machines boot the 48K's.
- **Tests:** `test/sp128-hw/` (pentagon-timing, `beta128/`, `scorpion/`), `test/disk/trd-image.test.ts`,
  `test/timex-hw/` and `test/timex/dck-file.test.ts`. Tests that need a ROM Klive cannot ship run only
  where an environment variable names one.

## 1. The machines

- **N1. The Pentagon is a model of `ZxSpectrum128Machine`**, as in the C core, and a hard reset
  makes the machine one or the other. It boots the 128K's ROMs.
- **N2. The Scorpion is another model of the same class, but its own machine for the host**, with its own id. It
  adds banks 8 to 15, $1FFD and the service ROM. The slot map (128K N3) takes RAM in slot 0 as the
  +2A/+3's does.
- **N3. The Timex machines are a class of their own over the shared core**, not switches in the
  48K's: the C's `SP48_SCLD` build changes the renderer, the ports, the memory map and the picture's
  size at compile time, and a run-time check in the 48K's paths would slow it. *To check* in step 6:
  how much of the 48K's class can be shared without a cost per tact.
- **N4. The SCLD's renderer sits beside the ULA's**, in the Timex's folder (step 6). It uses the ULA's timing
  tables, with their pixel indexes doubled.
- **N5. The ports are faithful** (48K N2): the C's functions in the C's order, each file naming its
  source and `9189b86a72`.
- **N6. Not now**, as for the other machines: DivMMC, RZX, snapshots, history, profile, the debug loop
  and code injection.

## 2. The Beta 128 and its disks

- **D1. `Wd1793` is a class of its own**, as `Upd765` is, so the SAM Coupé can use it later. The
  machine gives it the drive, the side and the reset line through the Beta 128's system register.
- **D2. The paging trap costs one test a fetch**, only on a machine with the interface: the 128K's
  frame time must not change (F1).
- **D3. The images are apart from the machine:** `Media/` gets a TRD and SCL reader and a TRD writer.
  The machine is an `IDiskDrives`, as the +3 is, so the host's write-back works unchanged. A TR-DOS
  disk is a `DiskImage` too, of its own format: its track index is TR-DOS's logical track.
- **D4. The disks stay in their drives over a reset**, by the core's own rule here; the host's putting
  them back must do no harm.

## 3. The host

- **R1. The user's ROMs are settings:** a file each for TR-DOS, the Scorpion (64K), the TC2048 (16K), the
  TC2068 and the TS2068 (24K). A missing or wrong file falls back as in the current IDE, and the
  emulator says so. Klive ships none of them.
- **R2. The tape traps follow the ROM.** They stay on only where the ROM's tape routines are known: the
  48K's own, or the TS2068's, which are in its EXROM.
- **R3. Joysticks wait** for an input layer of their own: the new IDE has none yet. The ports read
  "nothing pressed".
- **U1. The Pentagon is in Machine › Machine Type after the 128K.** The Scorpion follows it, and the three Timex
  models get a submenu, as the +2A/+3's have.
- **U2. Floppy Disks** opens for the Pentagon and the Scorpion once a TR-DOS ROM is set. It takes `.trd` and
  `.scl` files there, and Create Disk File makes a blank TR-DOS disk.
- **U3. A Cartridge submenu** inserts and ejects a `.dck` on the 2068s.
- **U4. The Timex picture** is shown at half its width, so its shape is the Spectrum's.
- **K1. The virtual keyboards** are the 128K's for the Pentagon and the Scorpion, and the 48K's for the Timex.

## 4. Testing

- **Q1. Each machine is compared with the C core**, frame by frame (128K Q2). `build/sp128-reference.mjs`
  records the Pentagon and later the Scorpion; the Timex gets a script of its own.
- **Q2. The current IDE's tests are ported** with each part.
- **Q3. No test needs a ROM Klive cannot ship.** Those that check a real one run only where the current
  IDE's environment variables (such as `KLIVE_TRDOS_ROM`) name it, and are skipped elsewhere.
- **Q4. The controller** gets random commands on random disks, as the uPD765 has.
- **F1. Speed:** the 48K's and the 128K's frame times stay where they are; each clone is measured.

## Steps

Each step is one reviewable commit with its tests and its documentation.

1. [x] **The Pentagon 128 without disks** (N1, U1, K1): the timing, the model and the menu. *Tests:*
   `PentagonTests`, from pentagon-timing.test.ts, and five scenarios against the C core after every
   frame; nothing differed. The boot's first 100,000 instructions are the 128K's to the tact, so
   they are not recorded again. F1, best of two runs on the author's Mac with
   `build/zx-spectrum-128-benchmark.cs`; the 128K is where its own plan left it:

   | | 1x | 24x | bytes a frame |
   |---|---|---|---|
   | Pentagon 128 | 0.300 ms | 2.670 ms | 0 |
   | 128K, same session | 0.310 ms | 2.754 ms | 0 |
2. [x] **The Beta 128 reads** (D1, D2): the interface, the controller, the trap and the drives in the
   core. Until step 3 every disk reads as write-protected, and until step 4 the host gives the
   machine no TR-DOS ROM, so the emulator shows no change. *Tests:* `Beta128Tests`, from
   wd1793.test.ts with its test ROM; a program that reads three cylinders, against the C core after
   every frame; and Q4's reading half, 60 cases of random port accesses. Nothing differed. One
   difference is meant: the tape traps do not start while TR-DOS lies over 48 BASIC, which the C core
   does not check. F1, best of three or four runs, in turns with step 1's build:

   | | 1x | 24x | bytes a frame |
   |---|---|---|---|
   | 128K, step 1 | 0.305 ms | 2.838 ms | 0 |
   | 128K, now | 0.310 ms | 2.818 ms | 0 |
   | Pentagon 128, step 1 | 0.301 ms | 2.701 ms | 0 |
   | Pentagon 128, now | 0.300 ms | 2.758 ms | 0 |
   | Pentagon 128 with the Beta 128 | 0.305 ms | 2.769 ms | 0 |
3. [x] **TR-DOS images and writing** (D3, D4): TRD, SCL, blank disks and the changes. *Tests:*
   `TrdFileTests`, from trd-image.test.ts; `Beta128DiskTests`, from wd1793.test.ts's writing cases;
   and Q4's writing half, 60 cases of random writes and formats, where no byte of a disk differed.
   After each case the changes, applied one after another, give the disk's file. The frame times are
   step 2's. What is meant to differ from the current IDE:
   - A FORMAT that changes the disk's sides, or its cylinders, gives a new layout. The current IDE
     patches the file by the shape it was opened with, and it reads back wrong.
   - A sector cut short by a Force Interrupt goes to the file; a disk changed under a write does not
     get the rest; a disk protected under one takes nothing more.
4. [x] **TR-DOS in the host** (R1, U2): the ROM's setting, the drives and the write-back, for the
   Pentagon. The ROM is named in the Settings dialog, which is now on every system. *Tests:*
   `DiskFileTests`, `MachineControllerDiskTests`, `MachineSettingsTests` and `DiskTests`, where a ROM
   of the test's own writes a sector, and the TRD file has it. What came out of it:
   - The +3's disks and TR-DOS's have drives of their own in the controller, so each machine finds its
     disks again after the other.
   - An SCL's changes stay in memory until Save Disk as TRD... gives them a file, as in the current IDE.
   - A TRD file is known by its extension only: any other file is refused, since the machine may write on it.
   - *Not checked:* a real TR-DOS ROM. None was at hand, so neither its boot nor its commands were tried.
   - *Left for step 9:* the current IDE's Boot Disk in Drive A, and its test with a real ROM
     (trdos.test.ts, Q3). Until then TR-DOS starts from 48 BASIC with `RANDOMIZE USR 15616`.
5. [x] **The Scorpion** (N2, R1, R2): the core, its ROMs and the host. *Tests:* `ScorpionTests`, from
   scorpion.test.ts; pentagon-timing.test.ts's measurements, which run on it too; and six scenarios
   against the C core after every frame, one of which pages all sixteen banks with each $1FFD. Nothing
   differed. F1, the 128K's times from six runs each, in turns with step 4's build, and the Scorpion's
   from four:

   | | 1x | 24x | bytes a frame |
   |---|---|---|---|
   | 128K, step 4 | 0.307-0.312 ms | 2.772-2.864 ms | 0 |
   | 128K, now | 0.302-0.313 ms | 2.764-2.886 ms | 0 |
   | Scorpion ZS-256 | 0.290-0.297 ms | 2.602-2.679 ms | 0 |

   - The Scorpion's own ROM has pages of its own in the machine, so the 128K's ROMs stay whole and a hard
     reset picks one or the other.
   - One difference is meant: a tape that is loading or saving is still watched while RAM bank 0 or the
     service ROM covers 48 BASIC, as while TR-DOS does. The C core stops watching it.
   - *Not checked:* a real Scorpion ROM, as none was at hand. The tests make their own.
   - *Not now* (N6): the current IDE's partitions, code injection and snapshots of the Scorpion.
6. [x] **The TC2048** (N3, N4): the SCLD, its ports and the wide picture in the core, as `TimexMachine`.
   *Tests:* `ScldModeTests` and `ScldPortTests`, from the scld-* tests, and six scenarios of
   `build/timex-reference.mjs` against the C core after every frame, with the boot's first 100,000
   instructions. Three of them write port $FF 64 times a frame, in every mode, with late timing and at 4x
   too. Nothing differed. F1, from five runs each, in turns (the 48K's before the step is from three):

   | | 1x | 24x | bytes a frame |
   |---|---|---|---|
   | 48K, step 5 | 0.281-0.286 ms | 2.271-2.304 ms | 0 |
   | 48K, now | 0.276-0.282 ms | 2.261-2.328 ms | 0 |
   | TC2048 | 0.267-0.272 ms | 2.309-2.413 ms | 0 |

   - *N3's check:* the 48K's class is not shared, only the core under it. The CPU's timing hooks and the
     frame's bookkeeping are the same code in both, as they are in the 128K's; moving them into the core
     would be a clean-up of all the machines, not a part of this plan.
   - *N4 as built:* the renderer is in the Timex's folder, not the shared one, as no other machine uses it.
   - The TC2048's own ROM was tried in step 7: it boots and loads a tape.
7. [x] **The 2068s** (N3, R2): the chunk map, the AY's ports, the joysticks' port, the DOCK and `.dck`
   files, as two more models of `TimexMachine`. *Tests:* `Timex2068MemoryTests`, `Timex2068AyTests` and
   `DckFileTests`, from the current IDE's; and seven scenarios against the C core after every frame, four of
   which write ports $F4 and $FF 64 times a frame with a cartridge and an EXROM in. Nothing differed.
   `TimexRomTests` runs the TC2048's and the TS2068's own ROMs (Q3): both boot and load a tape, the
   TS2068's from its EXROM, and it starts a cartridge. F1, from five runs each, in turns:

   | | 1x | 24x | bytes a frame |
   |---|---|---|---|
   | 48K, step 6 | 0.272-0.274 ms | 2.262-2.294 ms | 0 |
   | 48K, now | 0.269-0.275 ms | 2.268-2.393 ms | 0 |
   | TC2048, step 6 | 0.267-0.272 ms | 2.362-2.427 ms | 0 |
   | TC2048, now | 0.271-0.277 ms | 2.316-2.371 ms | 0 |
   | TC2068 | 0.320-0.323 ms | 3.198-3.277 ms | 0 |
   | TS2068, 58,688 T a frame | 0.277-0.280 ms | 2.696-2.728 ms | 0 |

   One of the TC2048's step 6 runs took 0.496 ms at 1x, and is left out as an outlier.

   - One difference is meant: a ROM Klive does not know keeps the tape traps if its tape routines are the 48K's byte
     for byte. The current IDE turns them off for any ROM but the two it knows.
   - *Not now* (N6): the current IDE's partitions, code injection and snapshots of the 2068s.
8. [x] **The Timex in the host** (R1, U1, U3, U4): the models, the ROMs' settings, the cartridge and the
   picture. *Tests:* `MachineSettingsTests`, `MachineControllerCartridgeTests`, `DialogTests` and `TimexTests`. What came out of it:
   - A cartridge that goes in or out restarts a machine that runs or is paused, as in the current IDE.
   - The late ULA timing is not offered on the Timex machines, though the core has it: the current IDE
     does not offer it either.
   - The main window was drawn in the headless tests' platform with the TS2068's own ROM and a small cartridge in
     512-pixel mode: the ROM booted, the cartridge started after the restart, and the picture had the Spectrum's shape.
   - *Not checked:* a commercial cartridge and the TC2068's own ROM, as none was at hand, and the picture's sharpness on a
     real display.
9. [x] **Finishing** (F1): Boot Disk in Drive A with its test (Q3), the measurements, the kits' smoke test and
   the documentation. *Tests:* `TrdosBootTests`, whose stand-in ROM is entered through 48 BASIC and then sees
   `RUN` typed, at 1x, 8x and 24x and on the Scorpion; and `DiskTests`. What came out of it:
   - The keys wait for the 128K's ROMs by the return addresses on their stack, looked at between frames, where
     the current IDE runs to an address. Keys that wait ten seconds in vain are dropped.
   - Boot Disk in Drive A is disabled with the Scorpion's own ROM: its menu is another, and the current IDE's
     flow does not work there either.
   - *Not checked:* TR-DOS itself. The ported test of trdos.test.ts runs only where `KLIVE_TRDOS_ROM` names a ROM, and none
     was at hand, so it has never passed. Its disk is the current IDE's, byte for byte.
   - The kit was built and smoke-tested on macOS (arm64) only; Windows and Linux are left to the pull request's `kits` label.

   F1, from five runs each, in turns with the code before this plan. No frame allocates:

   | | 1x | 24x |
   |---|---|---|
   | 48K, before the plan | 0.282-0.285 ms | 2.234-2.298 ms |
   | 48K, now | 0.270-0.273 ms | 2.261-2.344 ms |
   | 128K, before the plan | 0.306-0.324 ms | 2.762-2.903 ms |
   | 128K, now | 0.306-0.311 ms | 2.769-2.894 ms |
   | +2A, before the plan | 0.324-0.329 ms | 2.607-2.710 ms |
   | +2A, now | 0.311-0.325 ms | 2.596-2.701 ms |
   | Pentagon 128 | 0.299-0.310 ms | 2.678-2.780 ms |
   | Pentagon 128 with the Beta 128 | 0.294-0.308 ms | 2.685-2.829 ms |
   | Scorpion ZS-256 | 0.289-0.298 ms | 2.615-2.704 ms |
   | TC2048 | 0.274-0.278 ms | 2.315-2.357 ms |
   | TC2068 | 0.323-0.518 ms | 3.170-3.342 ms |
   | TS2068 | 0.276-0.300 ms | 2.680-2.748 ms |

   The TC2068 took 0.51-0.52 ms at 1x in three of the five runs, and in three of ten more; then ten runs in a
   row took 0.32-0.33 ms. Without the JIT's profile (`DOTNET_TieredPGO=0`) it takes 0.41-0.70 ms, so the slow
   runs seem to be the JIT's code, not more work. Either is under 3 % of a frame's time.

## Questions for the author

- **Q-A. The ROMs Klive cannot ship:** is naming them in the settings, as in the current IDE, right for
  the new one too? The plan says yes.
- **Q-B. The order:** the plan finishes the Pentagon and the Scorpion before the Timex machines. The Timex
  steps (6 to 8) need none of steps 2 to 5, so they can come first.
- **Q-C. The joysticks:** should a small joystick setting come with the Timex machines, or wait (R3)?
