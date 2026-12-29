# The Commodore chips shared by the machines' cores

One C file per chip, included by each machine's translation unit (as `c64.c` includes them): a change here rebuilds
every Commodore core that includes the file, and none of the others.

| File | Chip | Used by | Notes |
|---|---|---|---|
| `cia6526.c` | MOS 6526 CIA | C64 (C128 later) | the C64 core's README, "The hardware model" |
| `sid.c` | MOS 6581/8580 SID, the digital part | C64 | the C64 core's README |
| `sid-analog.c` | the SID's analog part (stages A and B) | C64 | `dev/plans/commodore/SID_STAGE_A.md`, `SID_STAGE_B.md` |
| `sid-decimator.c` | the band-limiting to the host's rate | C64 | `SID_STAGE_A.md` A6 |
| `via6522.c` | MOS 6522 VIA | the 1541, the VIC-20 | below |
| `iec.c` | the IEC serial bus | C64, VIC-20 | below |
| `drive1541.c` | the 1541 disk drive (its computer) | C64, VIC-20 | below |
| `drive8-host.h`, `drive8-exports.c`, `drive8-debug.c`, `drive8-coverage.c` | drive 8 in a machine's core: its place on the bus, exports, debugger and coverage | C64, VIC-20 | below |
| `gcr-disk.c` | the 1541's disk surface, read and write logic | C64, VIC-20 | below |
| `drive-sound.c` | the 1541's motor and head sounds | C64, VIC-20 | below |
| `cbm-tape.c` | the Datasette (1530/C2N): TAP playing and recording | C64, VIC-20 (TED later) | below |

## The VIA 6522 (`via6522.c`; `dev/plans/commodore/DRIVE_1541.md` §3, step 6b)

Klive's own code from the data sheet's description as `dev/research/commodore/DRIVE_1541.md` §2 records it.

- **The cycle:** the CPU's access, then `via6522Tick`. A timer counts from the cycle after its high byte is
  written and flags on the step from 0 to $FFFF: a one-shot's flag reads set N + 2 cycles after the write (the data
  sheet's N + 1.5); a free-running T1 reloads from its latch in the cycle after the underflow, so its period is
  N + 2. T1 reloads in one-shot mode too, but a time-out flags and toggles PB7 only while T1 is armed: a write of
  T1C-H arms it, a one-shot's time-out disarms it, a free-running T1 stays armed. So a timed-out one-shot switched to
  free-running stays silent until T1C-H is written (`drive/viavarious/via3a`, `via10` on real 1541s, step 6g; `via1`
  reads $0000 from a one-shot cleared to $0000, so it does reload). T2 never reloads and counts PB6's negative edges
  in pulse-counting mode; a switch between the two acts a cycle late, both ways (`via1` G, `via9`). Under the shift
  register's T2 modes (1, 4, 5) the low byte counts past 0 to $FF, borrowing from the high byte, and the next count reloads
  it from its latch; the flag comes when the whole counter passes 0 (`via20`, `via21`, `VIC20/via_wrap/via_T2wrap2a`). PB7 under
  T1 (ACR bit 7): low after T1C-H, toggled at each armed time-out (so a one-shot started before PB7 mode was entered
  goes low at its time-out, `via10` D), and port B reads it as the timer's output whatever DDRB bit 7 says.
- **Interrupts:** IFR bit 7 shows an enabled, set flag; the IRQ output follows `VIA_IRQ_DELAY` (1) cycle later.
  Flags clear by writing 1s to IFR and by the data sheet's side effects (T1C-L/T2C-L reads, T1C-H/T2C-H writes,
  port A through register 1 but not F, the SR), CA2/CB2 not in their independent modes.
- **Pins:** the machine gives the external levels (1 = high); a pin reads low when either side pulls it low. Port
  A reads its pins, port B its register on outputs and its pins on inputs; ACR bits 0-1 latch them at the active
  CA1/CB1 edge. CA2/CB2 handshake (low on the access, high at the CA1/CB1 edge), pulse (low for a cycle) and manual
  modes; CB2's act on a write of port B.
- **Shift register:** the eight modes; internal clocks drive CB1 (phi2: an edge a cycle, the first a cycle late;
  T2's rate: an edge the cycle after T2's low byte reloads, so one every N + 2 cycles), an access of SR starts a byte only when
  none is in progress (`VIC20/via_sr`, dumps of a real VIC-20, step 9h), out modes put the MSB on CB2 at the falling edge, in modes take CB2 at the rising
  one; eight bits raise the flag except free-running mode 4.
- **The constants to settle** (DRIVE_1541.md R6) with the VICE `drive/viavarious`, `drive/interrupts` and the
  VIC-20 `via_*` testprogs (steps 6g, 9h; every one passes): the IRQ delay, the shift rate under phi2, T2's pulse-mode flag point. The
  `drive/` pass list (`c64/wasm/drive-testprogs-pass.txt`) records what is settled.
- **Tests:** `test/drive-hw/via6522.test.ts` on the bare test core `test/harness/via/via-bare.c`
  (`dev/scripts/build-via-bare-wasm.cjs`, test-only).

## The IEC bus and the 1541 (`iec.c`, `drive1541.c`; DRIVE_1541.md §2, §4.1, §5, step 6c)

- **The bus:** ATN, CLK and DATA, open-collector and wired-AND. Each side records what it pulls; a line's level is
  resolved when it is read. The C64 pulls through CIA2 PA3-PA5 and the 7406s (an input pin floats high and pulls its
  line, as on the board); it reads CLK on PA6, DATA on PA7.
- **The drive sees the host's lines a drive cycle late** (`Drive1541.hostSeen`, taken at each drive cycle's end; the
  author's decision in step 6g, the 6526's output delay of up to 1 us): the bus's round trip C64 -> drive -> C64 is
  then 2.94 us (VICE's `drive/iecdelay`: 2.72-3.01 us on real 1541s, 2.95 us on x64sc; 1.94 us without the delay).
  Cycle-exact two-bit transfers need it: `test/drive-hw/iec-transfer.test.ts` (Klive's own loader, 8-cycle slots)
  loses 18 of 256 bytes without it. The C64 sees the drive's pulls at once, and the ATN acknowledge is not delayed.
  `iecdelay`'s own pass/fail check cannot fail (`PEEK(53280) AND 15 = 10` compares before it ANDs): read its numbers.
- **The drive's computer:** a 6502 (NMOS) at 1 MHz, 2K of RAM at $0000-$07FF (not mirrored: `drive/openbus` reads the
  open bus at $0800-$17FF on real 1541s, step 6g), VIA1 at $1800 and VIA2 at $1C00 each mirrored through its 1K, the
  DOS ROM at $C000-$FFFF, open bus (the last byte) elsewhere. VIA1: PB0/PB2/PB7 read
  DATA/CLK/ATN inverted, PB1/PB3 pull DATA/CLK, PB4 is ATNA, PB5-PB6 the device jumpers, CA1 ATN in. The DATA the
  drive pulls is PB1 OR (ATN-in XOR ATNA), computed from ATN's level whenever DATA is resolved: the auto-acknowledge
  follows the host's ATN without the drive's CPU (DRIVE §4.4). VIA2 without a disk: not write-protected, no SYNC.
- **Scheduling:** after each host cycle the drive runs the whole cycles an exact integer accumulator yields (PAL:
  1 000 000 x 18 drive units per host cycle against 17 734 475 per drive cycle; NTSC 14 and 14 318 181; PAL-N 14 and
  14 328 225), so it is never ahead of the host and runs at exactly 1 MHz (a test counts it). The host's RESET resets
  the drive. The C64 core attaches drive 8 by default (`c64SetDrive8`); its ROM is uploaded to `c64DriveRomPtr`.
- **Proof (step 6c):** `test/drive-hw/drive1541.test.ts`: the DOS boots and the C64 reads `73,CBM DOS V2.6 1541,00,00`
  on channel 15; `LOAD"$",8` gives DEVICE NOT PRESENT with the drive off the bus and FILE NOT FOUND with no disk (the
  1541 has no disk sensor: the DOS tries and reports 74, DRIVE NOT READY, as x64sc does: below).
  With no drive, `INPUT#` from a channel waits in the KERNAL's TKSA (it waits for the talker's CLK with no timeout,
  before it checks ST); x64sc's default virtual device traps answer there instead, which is not the hardware's.
- **Cost:** the drive's CPU and VIAs take about 15-20% of the C64 core's time (the benchmark's gate case 6.4x with
  sound, the READY prompt 9.9x without); DRIVE_1541.md §5's idle optimisation is for later.

## The disk and its read and write logic (`gcr-disk.c`; DRIVE_1541.md §4.2, steps 6d-6e)

Klive's own code from the research pack's description of the long board's read circuit (DRIVE §3.5-§3.6).

- **The surface:** per half-track (0 = track 1 ... 83 = track 42.5) a circular bit stream, 1 = a flux reversal in that
  cell, spread over one revolution (300 RPM = 3 200 000 cycles of the 16 MHz reference), so a track's cell length comes
  from its own length. Tracks are index-aligned (R7). The images become this in TypeScript (`D64File.ts`: DOS's format,
  per sector SYNC, header, 9-byte gap, SYNC, data block, the tail gaps sharing what the zone's track length leaves) and
  are uploaded per half-track (`c64DiskTrackPtr`, `c64DiskSetTrackBits`, `c64DiskInsert`, `c64DiskEject`). P64 and
  NIB images are read too (`P64File.ts`, `NibFile.ts`, 6g4). A D64's error bytes $02-$05, $09 and $0B are written
  as the defects the DOS reports for them (6g2; `D64File.ts`).
- **The read logic,** per reference cycle: the 2.5 us filter; AGC noise after 18 us without a reversal, then a noise
  reversal every 2 us + 0..22 us (Klive's own constants and xorshift32 with Klive's seed, the author's decision; the
  generator is drawn only at a noise reversal, so a run is reproducible); a reversal loads UE7 with the density and
  clears UF4, else UE7 counts to 16 and steps UF4; a bit enters the register when UF4's bit 1 rises, 1 when its bits
  2-3 are clear; SYNC = ten 1s in read mode, holding the bit counter; every 8th bit outside SYNC latches the byte and
  raises BYTE READY, which lasts while UF4's bit 1 stays set.
- **Event-driven, exact:** only the cycles that change what the drive can read (a reversal, noise, a UF4 step that
  shifts a bit or ends BYTE READY) are run; the counters move in closed form between them and are brought up to date
  (`gcrSync`) before VIA2 changes the controls or a disk is changed. A drive cycle without an event costs one
  comparison. `test/drive-hw/gcr-disk.test.ts` proves it equal to the per-cycle run (`gcrTick`) on random tracks with
  steps, density and motor changes and silences, in what the drive reads every cycle and in the whole state; it also
  reads back every sector of D64 tracks in each zone and checks the byte rate (26/28/30/32 drive cycles). Bare test
  core: `test/harness/gcr/gcr-bare.c` (`dev/scripts/build-gcr-bare-wasm.cjs`).
- **VIA2 wiring (`drive1541.c`):** each drive cycle first runs the disk to the cycle's end; port A shows the byte, PB7
  SYNC (0 while SYNC), PB4 write protect (0 = protected; 1 without a disk), CA1 BYTE READY (low while active), and the
  6502's SO pin is BYTE READY while CA2 (SOE) is high. PB0-PB1 step the head: the rotor goes to the nearest half-track
  the energised phase holds (a half-track's low two bits), one half-track at a time, never past track 1's stop (it
  catches up when the phases come round); PB2 the motor (no spin-up ramp yet, R4); PB5-PB6 the density; CB2 low = write
  mode (step 6e). The head starts on track 18; the DOS seeks anyway.
- **Proof (6d):** `LOAD"$",8`, `LOAD"*",8,1` and a three-block file read byte for byte (`test/drive-hw/drive1541.test.ts`,
  a D64 written by the test); VICE's `SID/resid-test/boundary` and `envsample` VERIFY against their D64s and pass. With
  no disk the DOS reads only noise and reports `74,DRIVE NOT READY,00,00` after `?FILE NOT FOUND`, as x64sc does; it gives
  up after 1.81 M cycles (x64sc 1.85-1.95 M), and lists `boundary.d64` in 1.63 M (x64sc 1.72-1.79 M): about half a
  revolution sooner, to be settled with the motor's ramp and the `drive/rpm` testprogs (6g).
- **Writing (6e):** CB2 low. The read side is off (no reversals, no noise), so the counters run on the density alone
  and frame bits and bytes as in reading, without SYNC. At each byte boundary the write register takes port A as the
  CPU drives it (in read mode the byte just read, as the research describes the circuit); at each bit point its top
  bit goes out, and BYTE READY paces the DOS as in reading. While writing, port A's pins are the CPU's (the read latch
  is off the port). The written bits are kept and, when the write ends (read mode, a step, a disk change,
  `c64DiskFlush`), **spliced** into the track in place of the cells the head passed over: the track's length changes
  by the difference (a bit or two), so no written bit is lost where the drive's clock and the track's cells drift apart
  (the author's decision). A write round more than once (FORMAT) keeps the last revolution's worth, at the drive's
  clock (one revolution at the density's cell length). A write-protected disk keeps nothing; written tracks are dirty
  (`c64DiskIsDirty`). An empty half-track is written as zero bits at the density's length. `D64File.ts`: `gcrToD64`
  decodes the tracks back to a D64 and lists every sector it cannot read, with its error code where the defect has one
  (6g2);
  `blankDisk()` is a never-formatted disk (tracks 1-42, no flux).
- **Disk changes and write-back (6f):** `drive1541ChangeDisk` plays the write-protect sensor's sequence when a disk
  goes in or out while the machine runs (PB4 low 0.6 s on eject; low 1.8 s on insert; a swap is both with 1.2 s high
  between; the old flux leaves at the start, the new comes at the end; counted in drive cycles in `drive1541Cycle`,
  cancelled at power-on). The C64 exports `c64DiskChange`, `c64DiskSetWriteProtected` (at once), `c64DiskClearDirty`.
  `CbmDisks.ts` uploads D64 or G64 tracks and publishes the written disk when the motor goes off (PB2's falling edge)
  or the machine pauses or stops: a D64 (tracks the drive did not write as the file has them, error bytes and all; a
  written track's defects as error codes when the file has error bytes) while every written sector reads or has a
  code, else a G64 (`G64File.ts`, whole bytes: the spare bits of a written track are dropped from a gap before a SYNC). The main
  process writes it to the disk's file (`src/main/cbm-disk-save.ts`; DRIVE_1541.md "6f as built").
- **Proof (6e):** the equality test also writes (random port A data, write mode, flushes) and compares both heads'
  disks; a sector's data block rewritten the way the DOS does it in each zone reads back with the other sectors intact;
  a write-protected track does not change; a write round more than once onto an empty half-track gives one revolution
  at the drive's clock that reads back. On the C64 (`test/drive-hw/drive1541-write.test.ts`): `SAVE` then `LOAD` and
  `RUN`, the disk decoding to a D64 with the file; `26,WRITE PROTECT ON,18,01` on a protected disk (x64sc the same);
  `N:` on a blank disk (`drive1541-format.test.ts`, slow tier): 664 blocks free, every sector readable. **The D64s
  Klive writes are byte-identical to x64sc's** after the same `SAVE` and the same `N:` (`.local/c64-wip/disk/
  klive-ops.ts` against x64sc's written image).
- **Cost:** the disk adds about 0.22 ms a PAL frame (the benchmark's gate case 5.9x with sound, 6.3x without the disk
  process; READY 8.8x without sound).

## Drive 8 in a machine's core (`drive8-host.h` and its companions; COMMODORE_PLAN.md Phase 9, step 9b)

What a machine with an IEC bus needs around `drive1541.c`, taken out of `c64.c`: the drive and its lazy scheduling,
the DOS ROM and the disk's exports, the two CPUs' debugger (stop tables, access logs, single steps, the debug target),
coverage and the drive panel's fields.

- **The export prefix is a macro**, as in `m6502-cpu-exports.c`: the machine defines `CBM_CORE_PREFIX` (`c64`), and
  `CBM(DiskInsert)` is `c64DiskInsert`. All is resolved when the core is compiled; nothing is dispatched at run time.
- **Four files, because their places matter.** clang lays out statics in the order the exported functions first use
  them, and the layout is what a saved state must match (`klive.layout`). The machine includes the header, then the
  exports, the debugger and the coverage where `c64.c` had the code; `drive8-host.h`'s first comment lists what a
  machine defines before each. Moving an include changes the fingerprint, and users' state files stop loading.
- `dev/scripts/drive8-host-exports.cjs` gives a core's build script the exports and the volatile symbols by prefix.
- The host side reads any such core without its prefix (`../../cbmCore.ts`).

## The drive's mechanical sounds (`drive-sound.c`; IDE_INTEGRATION.md step 7k, D-7.14)

Klive's own synthesis, no recordings, off unless the host sets a level (`driveSoundSetLevel`; the C64's
`c64SetDriveSound`, Machine › Disks › Drive Sounds, `MC_C64_DRIVE_SOUND`). One host sample at a time, from the drive's
pins only: the motor (VIA 2 PB2) is low-passed noise and a ~100 Hz hum, swinging with the disk's 5 Hz turn, running up
over ~0.3 s and down over ~0.5 s; every change of the stepper's energised phase (PB0-PB1) is a short 2.2 kHz tick, or
a lower, longer knock when it does not move the head (the stop at track 1). Levels: the whir about 0.025 RMS, a
tick or knock peaking near 0.2, against a SID voice's 0.3-0.5. The core has no libm: coefficients come from a series
`exp` once per rate, and the waves are two parabolas. The state is sound output, on the volatile list; the sounds
follow the drive while off, so turning them on plays no stale step.

## The Datasette (`cbm-tape.c`; IDE_INTEGRATION.md step 7m, D-7.16)

One deck per machine, wired by the machine (the C64's `c64-tape.c`, the VIC-20's `vic20-tape.c`), its exports in
`cbm-tape-exports.c`: the motor and the write line come from its
port, the sense line goes back to it, and the end of every pulse is a falling edge on the read line (the C64's CIA1
/FLAG, the VIC-20's VIA2 CA1). The deck is empty, holds PLAY on a tape, or holds RECORD & PLAY on a blank; the tape moves while the motor
runs and a key is held, and the machine calls `cbmTapeCycle` only then (one byte compare per cycle otherwise).

- **Playing**: the TAP's pulse data (the header stays with the host, `TapFile.ts`) is read one pulse at a time:
  v0's $00 is 256 units of 8 cycles; v1's $00 and three bytes is the exact length. Past the last pulse the read line
  stays quiet and `ended` is set. The counter is the tape's time in cycles; Rewind sets it and the position to 0.
- **Recording**: one pulse per full period of the write line, rising edge to rising edge, written as TAP v1 (a pulse
  under 8 or over 2047 cycles as $00 and three bytes); the time the motor is off does not count. When the motor
  stops after a recorded pulse, or the tape is ejected, the revision goes up and the host hands the whole recording
  over. The KERNAL's SAVE stops the motor after the header and after the data, so one SAVE is two revisions.
- **State**: the tape's bytes (8 MiB) and the recording's (4 MiB) are the host's medium, on the volatile list: a
  checkpoint or a Klive state file does not carry them, and a restore keeps the live core's. The deck's mode,
  position, pulse and counter are machine state.

