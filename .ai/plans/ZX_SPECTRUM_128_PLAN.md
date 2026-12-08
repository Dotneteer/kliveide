# ZX Spectrum 128K plan

**Status: ready.** Written from a survey of the current Klive IDE's 128K core and host; the
author narrowed it to the Sinclair 128K and settled its question. Steps 1 to 9 are built.

## Goal

The second real machine of the new Klive IDE: the Sinclair ZX Spectrum 128K. The user picks it
from Machine › Machine Type, and it runs beside the 48K as accurately as it does in the current
IDE: the 128K's menu and BASIC, its paged memory and shadow screen, the AY-3-8912's sound, its own
virtual keyboard, and tape loading through the Tape Loader.

It builds on the 48K plan (`ZX_SPECTRUM_48_PLAN.md`): the Z80, the Spectrum family's shared core
(`ZxSpectrumCore`), the machine thread, the picture, the sound and the tape are there. This plan
adds what the 128K has on top, and makes the host take more than one kind of machine. It follows
`.ai/performance.md` from the start, so the 128K needs no performance plan of its own.

Only the Sinclair 128K is in this plan. The current IDE runs the Pentagon 128 and the Scorpion
ZS-256 on the same core; they come later (Not in this plan).

## What the current Klive IDE has

Paths are relative to `/Users/dotneteer/source/kliveide`, at commit `f0f84414ca`, the commit the
48K was ported from. The inventory is `.ai/current-klive-features.md`, Part 1 §2, §5 and §13.

- **The core is C**: `src/emu/machines/zxSpectrum128/wasm/sp128/sp128.c` (2,766 lines). It
  includes the shared files the 48K port already has in C# (ULA, keyboard, beeper, ports, tape,
  frame, audio channels), and `zxSpectrum/wasm/common/zx-spectrum-psg.c` (466 lines), the
  AY-3-8912. It also carries the Pentagon's and the Scorpion's timing, Beta 128 and TR-DOS,
  DivMMC, Interface 1, RZX, history, profile and the debug loop, which are not ported here.

  The shared files have no 128K-only code: the 128K fills their hooks (the beeper's
  `SP48_AUDIO_*` for the AY's sample, the ports' `SP48_PORT_*_NON_FE`) and gives the ULA other
  data (a 2 T fetch delay, its contention pattern).
- **The 128K's timing** (`sp128ApplyTiming`, sp128.c:1461; the config at sp128.c:423-446; the
  host's copy in `sp128Timings.ts`), beside the 48K's:

  | | 48K | 128K |
  |---|---|---|
  | Clock | 3,500,000 Hz | 3,546,900 Hz |
  | Frame | 312 lines × 224 T = 69,888 T | 311 lines × 228 T = 70,908 T |
  | Interrupt | 32 T | 35 T |
  | Contention | `{6,5,4,3,2,1,0,0}` | `{4,3,2,1,0,0,6,5}`, fetch delay 2 |
  | Floating bus | at frame tact − 5 | at frame tact − 3 |
  | Late timing, snow | yes | yes |

- **Memory** (sp128.c:802-922, 1784-1815):
  - 8 RAM banks and two ROMs, the 128 editor (ROM 0) and 48 BASIC (ROM 1);
  - four 16K slots: the ROM, bank 5, bank 2 and the paged bank;
  - port $7FFD, decoded as `(address & 0xC002) == 0x4000`: bits 0-2 the bank, bit 3 the shadow
    screen (bank 7), bit 4 the ROM, bit 5 locks the paging until a reset;
  - the CPU goes through the slots' bases, and a flat 64K mirror is kept beside them for the host;
  - slot 1 is always contended, and slot 3 when an odd bank is paged in; a port is contended where
    its address would be;
  - the screen is read from bank 5 or 7; switching it catches the ULA up first.
- **Ports:** the AY's register select at $FFFD (`(address & 0xC002) == 0xC000`) and data at
  $BFFD (`== 0x8000`); an unused port reads the floating bus.
- **The AY** follows MAME's ay8910:
  - it is lazy: one step every 16 T, caught up at a register write ($FFFD selects, $BFFD writes,
    $FFFD reads) and before each host sample;
  - it is mono: the three channels summed, added to the beeper's left and right;
  - the mixer shows AY A, B and C (channel taps 3-5), and there is no stereo mode.
- **Model** (host): `sp128` "ZX Spectrum 128K".
- **ROMs shipped:** `src/public/roms/sp128-0.rom` and `sp128-1.rom`.
- **Host features:**
  - the Machine menu has the Tape items, Snow Effect and Late ULA Timing;
  - the 128K keyboard (`Sp128Keyboard.tsx`);
  - the Tape Loader flow presses Enter at the 128 menu;
  - the fast-load trap works only while ROM 1 (48 BASIC) is paged in (sp128.c:1260).
- **Tests:**
  - the accuracy kit's 128K programs (`dev/vendor/spectrum-tests/`): Float128K, halt2int128,
    IR Contention 128, ULA 128 Timing Test, snow128n, ula128 and snow128+ (all TAP), and the
    Butler Timing Tests 128K (an SZX snapshot);
  - `test/sp128-hw/` (the golden exercise, the TS timing table against the core);
  - `test/wasm/zxSpectrum/wasm-psg-audio.test.ts` (the AY);
  - `test/zxSpectrum/ZxSpectrum128WasmV2Machine.test.ts` (paging, shadow screen, interrupts).

## How to read this plan

- Every statement is the design. Items marked *To check* are facts to confirm in their step.
- Items are numbered by section, as in the 48K plan: N (the core), R (running), P (picture),
  A (audio), K (keyboard), T (tape), U (user interface), Q (testing), F (performance). "48K N2" is
  item N2 of the 48K plan.

## 1. The core

- **N1. The port is faithful** (48K N2): the 128K's parts of `sp128.c` become
  `Machines/ZxSpectrum128/` (the machine, its memory and its bus), and `zx-spectrum-psg.c` becomes
  a partial file of the shared core, `Spectrum/ZxSpectrumCore.Psg.cs`, as the +3 and the Next will
  use it too. Each file names its C source and commit. Functions keep the C's order.
- **N2. The shared core takes the 128K's data, not its code.** What the 48K fixed becomes a
  field the machine sets:
  - the interrupt's length, `_interruptTacts` (32 T, 35 T on the 128K);
  - the audio word of a level of 1.0, `_audioSampleScale` (32,767; 24,576 on the 128K, whose AY
    adds to the beeper);
  - the tables' size: `TactsPerFrameMax` is 70,908. The 128K's picture is the 48K's,
    352 × 287 (its config gives 48 + 192 + 48 − 1 lines); the C's `SP128_SCREEN_HEIGHT` of 296
    is only its buffer's size, so the pixel buffer stays;
  - the beeper's AY hooks (N4), virtual methods that are empty on the 48K.

  What is the 128K's own code in `sp128.c` stays the machine's: its floating bus (at −3 T,
  `sp128ReadFloatingBus`, which reads the screen without the snow address) and its port
  contention (`isContendedIoAddress` by the slots), as the 48K machine already has its own
  `CpuDelayPortAccess`. The 48K's reference tests stay bit for bit through this.
- **N3. The memory is the C's**: the slot map, the paging and the visible screen's catch-up,
  ported as they are. The ROMs and the eight banks are one array, and a slot is an offset into it.
  The C's flat 64K copy (`sp128Memory`) is not ported: it is there for the JavaScript host's
  pointer into the memory, and every write to a paged bank pays for it. The IDE reads through the
  slots (`ReadMemory`, `ReadRamBank`).
- **N3a. The picture starts at the buffer's first word** on the 128K
  (`sp128GetPixelBufferStartOffset` is 0), a line earlier than the 48K's: `PixelBufferStartOffset`
  takes the machine's `_pixelBufferStartLines`.
- **N4. The AY joins the beeper's sample** through the hooks the C uses. The AY catches up only
  in the cold path (a register access, a sample being taken), never in the per-tact check (F1).
- **N5. Ported now:** the 128K's timing, memory, paging and ports from `sp128.c`,
  `zx-spectrum-psg.c`, and the audio channel taps for AY A, B and C. *Not now:* the Pentagon's and
  the Scorpion's timing and paging, Beta 128, DivMMC, Interface 1, RZX, history, profile and the
  debug loop. A comment marks where each hooks in, as in the 48K.
- **N6. The ROMs** `sp128-0.rom` and `sp128-1.rom` are embedded resources, as the 48K's is.

## 2. Running the machine

- **R1. The host runs any `IMachine`, and the user can switch between machines.** Today
  `MainWindow` makes a `ZxSpectrum48Machine` and the controller reads the frame length and the
  screen size once. The 128K is another object. The controller gets a machine switch that runs
  between frames on the machine thread, with the frame length, the clock, the screen size and the
  tape deck following. The sound ring is sized for the longest frame. The 48K's three models keep
  switching by hard reset.
  - *To check:* what reads `TactsInFrame`, `BaseClockFrequency`, `ScreenWidth` and
    `ScreenHeight` once and keeps it (the controller, `MachineFrames`, `AudioRing`, the status).
  - *To check:* the 128K's `Reset` sets the target clock multiplier back to 1, as `sp128Reset`
    does and the 48K's does not. The host sends the Speed setting again after a reset.
- **R2. The machine knows its model:** an id per model, the current IDE's (`sp48` and its
  models, `sp128`), to name it in the menus and the settings.

## 3. The picture

- **P1. The picture's size follows the machine.** `MachineScreen` already makes its bitmap from
  the frame's size; the overlay and the scaling follow the change.
- **P2. The shadow screen** needs nothing in the host: the core renders from bank 5 or 7.

## 4. Sound

- **A1. The AY plays through the same ring and device** as the beeper. There is no stereo mode
  (as in the current IDE), and the AY's level is the C's (`SP128_PSG_ROUTE_GAIN` 0.25 a channel).
- **A2. The audio channel taps** keep AY A, B and C for the audio mixer's plan, as the 48K kept
  the beeper's, MIC's and tape's.

## 5. The keyboard

- **K1. The matrix and the host's mapping are the 48K's** (48K K1, K2).
- **K2. The 128K's virtual keyboard** is drawn as the current IDE's `Sp128Keyboard.tsx`, with the
  48K keyboard's rules (its places to click, the right button for Caps Shift, the latched shifts).
  The 48K models keep their keyboard.

## 6. Tape

- **T1. The tape device is the 48K's.** The fast-load trap is armed only while ROM 1 is paged in
  (sp128.c:1260), which is when the 128K's Tape Loader calls the 48 BASIC's LD-BYTES.
- **T1a. The 128K's reset takes the tape out** (`sp128Reset` calls `sp128TapeClear`); the 48K's
  only rewinds it. *Settled in step 6:* the host inserts the tape again after a reset, as the
  current IDE does.
- **T2. SAVE** from 128 BASIC goes through ROM 1 as well, and is captured as a `.tzx` as on the
  48K. *Checked in step 8:* the C core lost the header. A SAVE ends once the MIC bit is still for
  3,500,000 T-states, and the ROM waits 50 frames between the header and the data: 3,545,400
  T-states on the 128K, so the data began a new SAVE. The 48K at 2x or faster lost it too. The
  limit is now 75 frames, whatever the frame's length and the clock multiplier.

## 7. The user interface

- **U1. Machine › Machine Type** lists the 48K's models, then ZX Spectrum 128K. Choosing it stops
  a running machine and waits for Run, as a 48K model change does (48K U1).
- **U2. The machine's own submenu** is named after it, as in the current IDE: Snow Effect, Late
  ULA Timing, Speed, Sound and Tape, the same as the 48K's.
- **U3. The setting** `machineModel` becomes the model's id (R2). A settings file with a 48K value
  (`Pal48`, `Ntsc48`, `Pal16`) still loads, as that model.
- **U4. The status information** names the model, as it does for the 48K.

## 8. Testing

The port is right when it passes what the C core passes (48K plan, section 8).

- **Q1. The 128K's core tests are ported:**
  - the paging, shadow screen, interrupt and contention cases of
    `ZxSpectrum128WasmV2Machine.test.ts` and `wasm-contention.test.ts`;
  - the AY's cases of `wasm-psg-audio.test.ts`: reset, read masks, port decoding, tone, noise and
    envelope, mixing, a change mid-frame.
- **Q2. The port is compared with the C core**, as the 48K's was (48K Q4). `build/sp128-reference.mjs`
  runs the current IDE's `zx-spectrum128.wasm` and records:
  - the boot to the 128 menu, and with late timing;
  - typing a line in 128 BASIC;
  - 48 BASIC from the menu;
  - an AY tune and a paging and shadow-screen exercise (the golden test's program,
    `test/sp128-hw/timing-exercise.ts`);
  - a fast and a real-time tape load through the Tape Loader;
  - the boot's first 100,000 instructions.

  Each frame records the registers, the tacts, the paging state, and checksums of the eight banks,
  the pixel buffer and the audio. `ReferenceTests` replays them on the port.
- **Q3. The accuracy kit's 128K programs** join `tests/Klive.Emulation.Tests/SpectrumTests/` with
  their licences, and the kit's 128K tests are ported, marked Slow:
  - Float128K, halt2int128 and IR Contention 128 report a result;
  - the ULA 128 Timing Test, snow128n, ula128 and snow128+ are pictures, compared with the real
    machine's.

  - the Butler Timing Tests 128K is an SZX snapshot. The test project gets a small SZX reader
    of the blocks that file uses (the registers, the 128K's paging, the RAM pages, compressed or
    not); a block it does not know fails the test. It is test code: the media plan's snapshot
    loader replaces it later. *To check:* which blocks the file holds.
- **Q4. Headless UI tests:** switching between the 48K and the 128K, the 128K's keyboard, the
  menu's items, and the settings round trip with the old 48K values.

## 9. Performance

`.ai/performance.md` is the rule book. In short:

- **F1. Nothing new runs per tact unless it inlines.** The beeper's sample check stays a small
  method; the AY's catch-up, the paging rebuild and the screen switch are cold calls. The CPU's
  memory access through the slots is the one new per-access cost.
- **F2. Measured, not hoped for.** `build/zx-spectrum-128-benchmark.cs`, from the 48K's: the
  frame at 1x to 24x, the bytes a frame, and 1x paced. The target is 24x in real time with room
  to spare, near the 48K's 0.29 ms and 2.37 ms. If the CPU's slot access costs more than a few
  percent against the 48K, try a direct read before anything cleverer. Every change is measured
  alone, and kept only if it pays.
- **F3. Nothing allocates in a frame**: no paging, AY write or sample allocates. The benchmark's
  bytes column and an allocation test hold the machine to it, as for the 48K.

## Not in this plan

- The Pentagon 128 and the Scorpion ZS-256, Beta 128, the WD1793, TR-DOS and its disks (`.trd`,
  `.scl`), the Floppy Disks menu and the disk boot flow.
- The +2, +2A and +3: the +2A and +3 are another core in the current IDE.
- DivMMC, Interface 1 and Microdrives, RZX, snapshots, code injection and the IDE flows that type
  into the 128 menu: the media and project plans.
- The memory panel's banks and partitions, the 128K's system variables, the disassembler's 128K
  editor ROM, history and profile: the debugging plans.
- The audio mixer and an AY stereo mode.

## Steps

Each step is one reviewable commit, with its tests and the documentation it changes, and keeps
the 48K's tests and benchmark where they are.

1. [x] **The shared core takes more than the 48K** (N2). The interrupt length and the audio
   scale are fields, the tables hold 70,908 T, and the beeper has the AY hooks, empty for the
   48K. *Tests:* the 48K's reference tests and kit pass unchanged. *Benchmark,* best of five
   against the commit before: 1x 0.281 → 0.287 ms, 24x 2.340 → 2.320 ms, 0 bytes: no change.
2. [x] **The 128K machine** (N1, N3, N5, N6): memory, paging, ports, the timing, the ROMs.
   The AY's ports read $FF and ignore writes until step 3. *Tests:* `ZxSpectrum128/` has Q1's
   paging, shadow screen, interrupt, floating bus and contention cases, and the real ROMs boot to
   the 128 menu. Contention starts at tact 14,361, the real 128K's.
3. [x] **The AY** (N4, A1, A2): the PSG on its ports, its sample in the beeper's.
   `zx-spectrum-psg.c` is `Spectrum/ZxSpectrumCore.Psg.cs`, with the channel taps always on, as
   the Spectrums define `SP128_PSG_CHANNEL_TAPS`; the 128K wires it to $FFFD and $BFFD, the
   beeper's hooks and its reset, and shows its registers to the IDE (`AyRegisterIndex` and the
   rest). *Tests:* `PsgTests` (the AY cases of `wasm-psg-audio.test.ts`, the +3E's B and C case
   on the 128K) and the 128K's `AudioChannelsTests` (the AY's taps and gains). *Benchmark:* the
   48K's 1x 0.285 ms, 24x 2.308 ms, 0 bytes: no change.
4. [x] **Checked against the C core** (Q2). Fix what differs, function by function.
   `build/sp128-reference.mjs` records seven scenarios on the C core: the boot and the boot with
   late timing, 128 BASIC's and 48 BASIC's `PRINT 1+1` from the menu, the golden test's program
   (the AY, the paging, the shadow screen, the floating bus), and a fast and a real-time load
   through the Tape Loader. It also records the boot's first 100,000 instructions.
   `ZxSpectrum128/ReferenceTests` replays them bit for bit. One difference was found: the C core's
   128K clock is a `double`, so the shared tape code's pause is 3,546.9 T a millisecond there, not
   the 48K's integer division. `TapePauseTacts` is now the machine's (the 48K keeps its integer).
5. [x] **The benchmark** (F1-F3). Measure; fix only what measures. Record the numbers here.
   `build/zx-spectrum-128-benchmark.cs` runs the 128 menu. Best of five, on the author's Mac:

   | | 1x | 24x | 1x paced | bytes a frame |
   |---|---|---|---|---|
   | 128K, first measured | 0.341 ms | 3.256 ms | 0.95 ms | 0 |
   | 128K, after the AY's change | 0.311 ms | 2.749 ms | 0.94 ms | 0 |
   | 48K, unchanged | 0.283 ms | 2.282 ms | | 0 |

   The 128K runs as many instructions a frame as the 48K. A profile (`.ai/performance.md`) put
   a third of its 24x frame in the AY, which steps every 16 T (106,000 times a frame at 24x). Its
   per-channel arrays became unrolled fields, with the C's arithmetic in the C's order, so the
   reference tests' sound stays bit for bit: 24x 3.26 → 2.75 ms. Measured and not kept: a
   bounds-check-free slot read and a smaller write hook (within the noise, so F2's direct read is
   not needed), and a branch-free channel enable. The CPU's own path now costs what the 48K's
   does; the gap to the 48K is the AY's work. *Tests:* `AllocationTests` (paging, the AY, the
   shadow screen and the sound allocate nothing) and the machine thread's
   `The_machine_thread_allocates_nothing_for_a_frame_of_the_128K`.
6. [x] **More than one machine in the host** (R1, R2, P1, U1-U4). `MachineModels` in
   Klive.Shell lists the four models by the current IDE's ids, with their names and how a machine
   becomes each. `MachineController.SwitchMachine` swaps the machine object on the machine thread;
   the ring is made again for the new frame rather than once for the longest, as the device reads
   whichever ring is newest. The controller keeps the tape and the Speed and gives them back after
   every hard reset, which settles R1's multiplier and T1a in the host. `ZxSpectrum48Settings`
   became `MachineSettings`; a 48K model of the 48K stays a hard reset. The machine's submenu
   follows a `MenuLabel`, so the menus are not built again. The `machineModel` setting is the
   model's id, and `pal48`, `ntsc48` and `pal16` in any case load as their models. The 128K still
   shows the 48K's virtual keyboard until step 7. *Tests:* `MachineSettingsTests` (the switch
   both ways, the tape across it and across the 128K's reset, the multiplier after the reset),
   `SettingsStoreTests` (the old values), `MenuStructureTests` (the items and the submenu's name)
   and `MachineMenuTests` (the 128K from the menu, its status, Run at 2x, and back).
7. [x] **The 128K's virtual keyboard** (K2). The 48K's keyboard became `SpectrumKeyboard`, which
   draws and clicks, and `ZxSpectrum48Keyboard`, which gives the keys; `ZxSpectrum128Keyboard`
   gives the 128K's 58 keys in `Sp128Keyboard.tsx`'s units, with ENTER in its two halves. The
   emulator changes keyboards with the machine. The current IDE's 128K differences are kept: the
   right button on a legend above a key adds Caps Shift, and the graphics block closes after six
   frames, not ten. A key that stands for two latches neither (EXTEND MODE would otherwise latch
   both shifts). The full-width underscore on 0 is a plain one, as Inter has no full-width one.
   *Tests:* `ZxSpectrum128KeyboardTests` (every legend's place, INV VIDEO, the full stop, EXTEND
   MODE, ENTER's legendless half, the latch, the keyboard following the machine) and
   `MachineKeysTests` (a click that does not latch).
8. [x] **Tape and the accuracy kit** (T1, T2, Q3). The kit's session runs a 128K too: a tape loads
   as the current IDE loads it (a hard reset, the start-up menu, the tape in, ENTER on Tape
   Loader), and its screen is read from the bank shown, with ROM 1's character set. The Butler
   Timing Tests 128K loads through a test-only `SzxReader` (the blocks the file holds: `CRTR`,
   `Z80R`, `SPCR`, compressed `RAMP`s, `AY`, and an `MFCE` that is not paged in). `PageThrough`
   takes a prompt, so a key is pressed only when the program asks for one. The SAVE's end is
   measured in frames (T2). *Tests:* the 128K's `TapeTests` (a fast and a real-time load through
   the Tape Loader, a SAVE from 128 BASIC that loads back), the 48K's SAVE at 2x,
   `SzxReaderTests`, and `Sp128KitTests` (Slow): Float128K, HALT2INT 128 early and late, the ULA
   128 Timing Test's rows, IR Contention 128, the drawing programs, and the Butler Timing Tests
   128K, which passes with late timing and fails contended tests with early timing.
9. [x] **Finishing.** N's numbers hold in the code (35 T, 24,576, 70,908, the picture's first
   line). F2, measured again after steps 6 to 8, best of five on the author's Mac:

   | | 1x | 24x | 1x paced | bytes a frame |
   |---|---|---|---|---|
   | 128K, finished | 0.308 ms | 2.733 ms | 1.22 ms | 0 |
   | 48K, finished | 0.282 ms | 2.279 ms | 1.03 ms | 0 |

   Steps 6 to 8 cost nothing: the host's switch and the SAVE's limit are cold. 1x paced is the
   noisiest column: it sleeps between frames, and the CPU's clock drops in between. The 128K
   keeps 24x in real time at 14 % of its frame. `docs/architecture.md`, the Emulation and Shell
   READMEs and the kit's README name the 128K. The kit's smoke test shows the emulator as the
   128K, so the AOT app loads its ROMs from its resources: the macOS arm64 kit builds with no AOT
   warning and passes (`PATH=/usr/bin:$PATH` on the author's Mac, `BUILD_AND_TEST_PLAN.md`). The
   kits of the other platforms build on CI, from the pull request's `kits` label. *Tests:*
   `SmokeTestTests` (the tour ends with the 128K in the emulator).
