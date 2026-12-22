# ZX Spectrum +2A/+3 plan

**Status: built.** All nine steps are done; Q-C is still open, for both IDEs. The author started it without answering the questions at
the end, so the plan's defaults hold: all eleven models, no grey +2, and $1FFD as in the C core.

## Goal

The third real machine of the new Klive IDE: the Amstrad Spectrums, +2A and +3, and the +2E and
+3E, which are the same hardware with Garry Lancaster's ROMs. The user picks a model from
Machine › Machine Type, and it runs as accurately as it does in the current IDE: the start-up
menu, +3 BASIC and 48 BASIC, the four ROMs and the all-RAM paging, the gate array's contention,
the AY, tape loading, and the floppy drives with `.dsk` images that keep what the machine writes.

It builds on the 48K and 128K plans (`ZX_SPECTRUM_48_PLAN.md`, `ZX_SPECTRUM_128_PLAN.md`): the
Z80, the shared core (`ZxSpectrumCore`) with the AY, the machine switch, the picture, the sound and
the tape are there. New are the gate array, the second paging port and the disks.

## What the current Klive IDE has

Paths are relative to `/Users/dotneteer/source/kliveide`, at `master`'s commit `9189b86a72`. The
inventory is `.ai/current-klive-features.md`, Part 1 §3 and §13.

- **The core is C**: `src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c` (3,304 lines), one core for
  all the models. It includes the shared files the C# core already has. About 1,000 of its lines
  are the floppy controller. It also carries DivMMC, RZX, history, profile and the debug loop.
- **Its timing** (`spp3eUlaConfig`, `spp3eBuildGateArrayContention`), beside the 128K's:

  | | 128K | +2A/+3 |
  |---|---|---|
  | Clock, frame | 3,546,900 Hz, 311 × 228 = 70,908 T | the same |
  | Interrupt | 35 T | 32 T |
  | Contention | `{4,3,2,1,0,0,6,5}`, from the ULA's builder | the gate array's own table: 1, 0, then 7 to 0 sixteen times a line |
  | What is contended | memory, internal cycles, ports | memory reads and writes only |
  | Fetch delay | 2 | 5 |
  | Audio scale | 24,576 | 32,767 |
  | Late timing, snow | yes | no |

- **Memory** (spp3e.c:459-589): 8 RAM banks and four ROMs in four 16K slots.
  - $7FFD (`(address & 0xC002) == 0x4000`) is the 128K's: the bank, the shadow screen, the ROM's low
    bit, and the lock.
  - $1FFD (`(address & 0xF002) == 0x1000`): bit 0 turns on the all-RAM mode, bits 1-2 choose one of
    its four layouts or, in the normal mode, bit 2 is the ROM's high bit; bit 3 is the disk motor.
  - Contended are slot 1, and slot 3 with banks 4 to 7. In the all-RAM mode it depends on the
    layout: none in layout 0, all of layout 1, the first three slots of layouts 2 and 3.
- **Ports** (spp3e.c:2632-2742): the AY on $FFFD and $BFFD, the controller's status on $2FFD and its
  data on $3FFD. An unused port reads $FF, except `(address & 3) == 1` with the paging unlocked,
  which reads the floating bus: the ULA's last byte, or the last contended value with bit 0 set.
- **The floppy controller, a NEC uPD765A** (spp3e.c:1362-2304), with 0, 1 or 2 drives:
  - a disk is a sector table over a data area: each sector keeps its ID, its status bytes, its
    length and, if weak, its copies;
  - READ, WRITE, READ DELETED, WRITE DELETED, READ TRACK, READ ID, FORMAT, SCAN, SEEK, RECALIBRATE,
    SENSE INT, SENSE DRIVE and SPECIFY;
  - no byte or seek timing: a command's data is ready at once. The motor takes 50 frames to reach
    speed, counted at the end of a frame. No terminal count, as on the +3;
  - with no drive, both ports read $FF.
- **Models and ROMs** (`p3RomSets.ts`): eleven models over four ROM sets of four 16K ROMs.

  | Models | ROM set |
  |---|---|
  | `nofdd` +2E, `fdd1` and `fdd2` +3E | `spp3e` |
  | `plus2a` +2A, `plus3-fdd1` and `plus3-fdd2` +3 | `spp3-41` (v4.1) |
  | `plus3-v40-fdd1` and `plus3-v40-fdd2` +3 | `spp3-40` (v4.0) |
  | `plus2a-es` +2A, `plus3-es-fdd1` and `plus3-es-fdd2` +3 | `spp3-41es` (v4.1, Spanish) |

- **Disk images** (`src/emu/machines/disk/`): readers and a writer for standard and extended CPC
  DSK, blank +3DOS disks of five types, and the write-back: a written sector is patched in the file
  at its place, and a new layout (a FORMAT) replaces the whole file.
- **Host features:** the 128K's virtual keyboard; the Tape menu; Floppy Disks with Create Disk File,
  and Insert, Change, Eject and Write Protect for each drive. A disk goes in write-protected. The
  disks stay in their drives over a reset.
- **Tests:**
  - `test/zxSpectrum/p3-rom-sets.test.ts`: every ROM set boots, runs both BASICs, loads a tape,
    lists a disk and boots it;
  - `test/sp128-hw/plus3-disk/`: the controller's commands, +3DOS as the oracle, the write-back;
  - `test/wasm/zxSpectrum/wasm-p3e-disk.test.ts` and the +3E cases of the contention, AY and mixer
    tests; `test/disk/`: the DSK corpus and its round trips;
  - the accuracy kit's one +3 program, ULA 128E +3 Test, against a real machine's picture.

## How to read this plan

As the 128K plan: every statement is the design, items marked *To check* are facts to confirm in
their step, and items are numbered by section: N (the core), D (disks), R (running), K (keyboard),
T (tape), U (user interface), Q (testing), F (performance).

## 1. The core

- **N1. The port is faithful** (48K N2). `spp3e.c` becomes `Machines/ZxSpectrumP3/`: the machine,
  its memory, its bus and its floppy controller, one file each, with the C's functions in the C's
  order. Each names its source and `9189b86a72`.
- **N2. The gate array's contention is the machine's.** The shared builder makes the rendering
  tables, and the machine then writes its own contention table over the shared one, as the C does.
  Its bus leaves the internal, refresh and port cycles uncontended.
- **N3. The memory is a slot map of offsets into one array** (128K N3), with four ROMs and a ROM or
  RAM slot 0. A write to slot 0 lands only in the all-RAM mode. The C's flat 64K copy is not ported.
- **N4. The interrupt is 32 T and the audio scale 32,767**, the 48K's values: the shared fields
  take them.
- **N4a. The clock multiplier is added.** The C core has the variable, and nothing sets it, so the
  current IDE runs this machine at 1x only. The port gives it the 128K's, which `IMachine` asks for.
  The disk motor's 50 frames are the CPU's time, not the picture's: +3DOS waits for it with a loop,
  and said "Drive A: not ready" at 8x before the motor kept the multiplied time.
- **N5. No late timing and no snow.** The machine has neither property, and its ULA's snow is off.
- **N6. The machine takes a model**: its ROM set and its number of drives. A model change within
  the machine is a hard reset, as for the 48K's models.
- **N7. The ROMs are embedded resources**, 16 files of 16K. Amstrad's notice
  (`spp3-roms-readme.txt`) must stay with them, so it is copied beside them and shipped.
  The kits carry the notices as files in `Licenses/Roms`. The +3E ROMs have a notice of ours,
  `spp3e-roms-readme.txt`: Amstrad's terms apply to them as derived code, and the modifications are
  copyright Garry Lancaster. This follows the notice the zxsp emulator ships with its ROMs; a search
  found no terms by Lancaster himself, so *to check* with him before a public release.
- **N8. Not now:** DivMMC, RZX, history, profile and the debug loop. A comment marks where each
  hooks in.

## 2. Disks

- **D1. The disk image is apart from the machine**, as the tape file is: `Media/DskFile` reads and
  writes standard and extended DSK into a `DiskImage` of tracks and sectors. A file it cannot read
  is a `DiskFormatException` with the reason. It ports `disk-readers.ts`, `disk-writer.ts`,
  `disk-changes.ts` and `blank-dsk.ts`.
- **D2. The controller is a class of its own**, `Upd765`, which the machine owns and wires to its
  ports and to the end of a frame. In the C it is static functions of the machine; nothing else in
  the machine uses its state. Its functions keep the C's names and order.
- **D3. The controller takes the `DiskImage` and builds the C's sector table from it.** The C's
  upload functions are there for the JavaScript host, and become one `InsertDisk`.
- **D4. The machine reports what was written**, as the tape deck reports a SAVE: an `IDiskDrives`
  interface gives the drives, inserts, ejects, protects, and hands over the changed sectors or the
  whole new image. The core does no I/O.
- **D5. The host writes the file.** The machine thread collects the changes after a frame, and the
  host applies them to the image and saves the file off the UI thread, in order. A failure shows in
  the media strip and does not lose the machine's copy. The changes are flushed when the machine
  stops, the disk is ejected or the app closes.
- **D6. The drives' memory exists only with drives.** The C clears 1 MB a drive at each reset; the
  port makes a drive's memory for its first disk, and clears what the disk used.

## 3. Running, keyboard and tape

- **R1. The controller keeps the disks** as it keeps the tape, and puts them in again after a reset
  and after a switch to a model with drives. A model with fewer drives leaves the others out.
- **K1. The virtual keyboard is the 128K's**, as in the current IDE.
- **T1. The fast-load trap works only while ROM 3 is selected** (`spp3eUpdateTapeMode`). A reset
  takes the tape out, and the host puts it back (128K T1a).
- **T2. SAVE to tape** works as on the 128K, with its limit of 75 frames. This differs from the C
  core on purpose (128K T2). It differs once more: +3 BASIC enters SA-BYTES at $04C6, past the
  $04C2 the C core watches, and ends a block with a pulse of 1,500 T or more, not 947. The C core,
  and so the current IDE, captures no SAVE from +3 BASIC; the port does (step 9).

## 4. The user interface

- **U1. Machine › Machine Type** gets the models after the 128K, in the current IDE's order.
  Fifteen items in one list are many, so they go into a submenu, "ZX Spectrum +2A/+3/+2E/+3E".
- **U2. The machine's own submenu** (Snow Effect, Late ULA Timing) has nothing for these models, so
  it is disabled. The settings keep their values for the 48K and the 128K. macOS's menu bar cannot
  disable a submenu, so there it opens with both items greyed.
- **U3. Machine › Floppy Disks** has Create Disk File..., and for each drive Insert or Change,
  Eject and Write Protect. It is disabled on a model with no drive. A disk goes in write-protected,
  as in the current IDE.
- **U4. The media strip** shows each drive's disk beside the tape, and whether it is protected.
- **U5. The setting** `machineModel` takes the new ids, such as `spp3e/plus3-fdd1`.

## 5. Testing

- **Q1. The core's tests are ported:** the paging and its lock, the four all-RAM layouts, the gate
  array's contention, the floating bus, the AY's +3E case, and each ROM set booting to its menu.
- **Q2. The port is compared with the C core** (128K Q2). `build/spp3-reference.mjs` runs
  `zx-spectrum-p3e.wasm` and records the boot of each ROM set, a line typed in +3 BASIC and in
  48 BASIC, a paging and AY exercise, both ways of loading a tape, and a disk session: CAT, SAVE,
  LOAD and FORMAT. A frame's record has the 128K's fields, both paging ports and the controller's
  registers; a disk session also has a checksum of the disk.
- **Q3. The controller's tests are ported** from `upd765.test.ts` and `wasm-p3e-disk.test.ts`, with
  the DSK corpus built in code (`dskCorpus.ts`), so no third-party disk is needed.
- **Q4. +3DOS is the oracle:** the real ROMs list, load, save and format disks, and a second machine
  reads the written image. The Loader boots a disk made in the test.
- **Q5. The kit's ULA 128E +3 Test** joins the Slow tests, on the +2A.
- **Q6. Headless UI tests:** the models in the menu, the drives' items following the model, a
  written sector reaching the file, a write error, and the disks over a reset and a switch.

## 6. Performance

- **F1. Nothing new runs per tact.** The controller works at a port access and at the end of a
  frame. The contention check becomes a look-up by slot, as in the 128K.
- **F2. Measured:** `build/zx-spectrum-p3-benchmark.cs`, from the 128K's. The target is the 128K's
  0.31 ms at 1x and 2.73 ms at 24x.
- **F3. Nothing allocates in a frame**, a disk transfer included. Collecting changes for the host
  may allocate, only after a write.

## Not in this plan

- The grey +2 (Q-B below).
- DivMMC and SD cards, RZX, snapshots, code injection, history, profile and the debug loop.
- The Disk Explorer, +3DOS files from the IDE, exporting a build to a disk, the uPD765 log panel.
- A hard disk interface for the +3E: the current IDE has none.
- The Create Disk dialog's other formats: only the five +3DOS types are here.

## Steps

Each step is one reviewable commit, with its tests and the documentation it changes, and keeps the
48K's and the 128K's tests and benchmarks where they are.

1. [x] **The machine without drives** (N1-N8, T1): memory, both paging ports, the gate array, the
   AY, the ROM sets and the models. The controller's ports read $FF, as with no drive. *Tests:* Q1.
2. [x] **Checked against the C core** (Q2), without the disk session. Fix what differs. Nothing
   differed: nine scenarios after every frame, and the boot's first 100,000 instructions. The paging
   exercise covers the four ROMs, the all-RAM layouts and the floating bus, which the ROMs do not.
3. [x] **The benchmark** (F1-F3). Record the numbers here. `build/zx-spectrum-p3-benchmark.cs` runs
   the start-up menu of a +2A without a drive. Best of five, the two machines measured in turn on
   the author's Mac, with other programs running:

   | | 1x | 24x | 1x paced | bytes a frame |
   |---|---|---|---|---|
   | +2A | 0.310 ms | 2.656 ms | 0.33 ms | 0 |
   | 128K, same session | 0.311 ms | 2.829 ms | 0.34 ms | 0 |

   The paced figure depends on what else the Mac runs, not on the machine: later runs of both gave
   0.9 to 1.9 ms on average, 2.9 ms at worst. That is still far below a frame's 19.99 ms.

   F2's target is met, so nothing was optimized. *Tests:* `AllocationTests` (both paging ports, the
   all-RAM layouts, the AY, the floating bus and the sound allocate nothing). The machine thread's
   allocation test comes with step 4, and F2 is measured again with the controller in step 9.
4. [x] **The machine in the host** (R1 for the tape, K1, U1, U2, U5): every model runs from the menu.
   Until step 6 the +3 models had no controller, so they started as a machine without drives.
   *Tests:* Q6's models. A model change within the machine takes the tape out and sets the speed
   back, so `MachineController.Configure` gives both again. The smoke test's tour still shows the
   128K; the kits' check of these ROMs is step 9's.
5. [x] **DSK images** (D1): reading, writing, blank disks, changes. *Tests:* the corpus, the round
   trips, the broken images, and `Media/Reference/dsk.json`: the checksums of what the current IDE
   writes for the corpus, the blank disks and four changed disks (`build/dsk-reference.mjs`). Its
   surface view (`DiskSurface.ts`) is not ported: it is for the Disk Explorer, not the controller.
   Its tests' third-party images are not in this repository.
6. [x] **The controller reads** (D2, D3, D6): drives, motor, seeks and the reading commands, SCAN
   among them. The writing commands answered as on a write-protected disk until step 7. *Tests:* Q3's
   reading cases; CAT, LOAD and booting a disk with the real ROMs (Q4), in all four sets. Two
   reference runs came early: CAT on a +3 after every frame, and 1,458 random commands on random
   disks. Nothing differed from the C core. The host cannot insert a disk until step 8, but its +3
   models now start as a +3.
7. [x] **The controller writes** (D4): WRITE, WRITE DELETED, FORMAT and the changes. *Tests:* Q3's
   and Q4's writing cases, and Q2's disk session against the C core. SAVE works in all four ROM sets,
   and FORMAT lays down the disk `BlankDisk` makes. The session (FORMAT, SAVE, CAT, LOAD) and 1,458
   more random commands gave the C core's results and disk checksums. One deliberate difference: a
   disk changed under a running write ends the command as not ready.

   For step 8: take the changes after each frame, and before an eject, a new disk or a reset. A
   program can format a track no DSK file can hold (over 65,280 bytes); `ApplyTo` then throws a
   `DiskFormatException`, which the media strip must show, as the machine's copy lives on.
8. [x] **Disks in the host** (D5, R1, U3, U4). *Tests:* Q6's disks: the real ROM's SAVE reaches the
   file and outlives a reset and a model change, and a write that failed shows and is tried again.
   One file cannot be in both drives, as it would have two writers. The test at 8x found the motor's
   time wrong at a higher clock (N4a).
9. [x] **Tape, the kit and finishing** (T1, T2, Q5): loading through the Loader, SAVE, the picture
   test, F2 measured again, the documentation, and the ROMs and notices in the kits. *Tests:*
   `TapeTests` (the Loader in all four ROM sets, with and without a drive, and in real time; SAVE in
   all four, and at 8x; a BREAK keeps no block) and `P3KitTests` (Slow): the ULA 128E +3 Test
   draws the real machine's picture. The +2E saves to its RAM disk until `SAVE "t:"` chooses the tape.

   F2 with the controller, on the author's Mac with other programs running. The benchmark's `disk`
   argument makes it a +3 that reads a sector over and over, 85 a second at 1x:

   | | 1x | 24x | bytes a frame |
   |---|---|---|---|
   | +3, reading a disk | 0.344 ms | 2.992 ms | 0 |
   | +2A | 0.331 ms | 2.636 ms | 0 |
   | 128K, same session | 0.321 ms | 2.970 ms | 0 |

   The kits: the smoke test goes through every +2A/+3 model, and the kit command checks the
   notices. The macOS arm64 kit passes, and its signature holds with the notices inside. The other
   platforms' kits build on CI, from the pull request's `kits` label.

## Questions for the author

- **Q-A. All eleven models?** The plan takes them all: they cost 256K of ROMs and one table. The
  alternative is the +2A, the +3 and the +3E in English only.
- **Q-B. The grey +2?** The current IDE has no such model. It is a 128K with other ROMs, which the
  current IDE does not ship, so the plan leaves it out. It would be a model of the 128K, not of this
  machine.
- **Q-C. Should the lock bit also lock $1FFD?** The C core checks $7FFD's bit 5 only for $7FFD, so
  $1FFD still pages after a lock. The current IDE's Next core, which follows the Next's VHDL, ignores
  $1FFD while locked (zxnext-memory.c:441), so the +3 core is probably wrong. *To check* in
  Amstrad's manual. The plan ports the C as it is, so the reference runs hold, and leaves a fix to
  be made in both IDEs together.
