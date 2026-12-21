# The IEC bus and the accurate 1541

**Status: closed 2026-12-03** (Phase 6 of `COMMODORE_PLAN.md`). What was built, measured against VICE, and what
moved on is in "Phase 6 closed" after the steps (§9a).

Part of `COMMODORE_PLAN.md` (Phase 6; decisions D7, D12). Research: `DRIVE_1541.md` (DRIVE §n),
`CPU_6502_FAMILY.md` (CPU §n). The project author asked for **an accurate 1541**: the real DOS ROM on a
second 6502, every VIA and read/write-logic behaviour that fast loaders and protections depend on. There
is no sector-level shortcut and no KERNAL trap in this plan.

## 1. Files (shared by every machine)
```
src/emu/machines/commodore/common/wasm/
  README.md          the drive's hardware model, the scheduler, every constant
  via6522.c          the VIA (the 1541's two, the VIC-20's two)
  iec.c              the open-collector bus: ATN, CLK, DATA, SRQ, RESET, time-stamped line changes
  drive1541.c        one drive: m6502 instance (NMOS, SO), 2K RAM, VIA1 $1800, VIA2 $1C00, ROM, the
                     ATN auto-acknowledge XOR, LED, motor, stepper, write protect
  gcr-disk.c         the disk surface and the 16 MHz read/write process (UE7/UF4, filter, AGC noise,
                     SYNC, BYTE READY, write path)
  drive-sched.c      the rational accumulator that runs drives against the host
src/emu/machines/commodore/
  D64File.ts, G64File.ts, NibFile.ts, P64File.ts       image readers/writers → the canonical track model
  CbmDisks.ts                                          the drive slots, write-back, write protect
src/common/diskfs/cbmdos.ts                            the 1541 DOS file system for the file manager
```
A machine TU includes these with a prefix (as `wd1793.c` is included today), so each core carries its own
copies; a change rebuilds the four Commodore cores and none of the others.

## 2. The IEC bus (DRIVE §4)
- Lines are wired-AND of every device's output; each device sets its own outputs with a **timestamp in
  the common time base** (host master ticks with a drive-cycle fraction) and reads the bus as resolved at
  its own current time.
- The drive is never ahead of the host (§5), so a read never sees the future.
- **ATN auto-acknowledge:** the 1541's XOR of ATN and VIA1 PB4 drives DATA combinationally; it is
  recomputed whenever the host changes ATN or the drive writes PB4, without running the drive CPU
  (DRIVE §4.4).
- Host sides: C64/C128 CIA2 port A (with the C128's fast-serial SRQ/CIA serial register, C128.md §6);
  VIC-20 VIA lines (with their inversions, VIC20 §4); Plus/4 CPU port bits (DRIVE §11 D8; TED §4).
- RESET: per profile, the host's reset resets the drives or not (C64 §1).

## 3. The VIA 6522 (DRIVE §2)
Timers T1 (one-shot, free-run, PB7) and T2 (one-shot, pulse counting), the shift register in all modes,
CA1/CA2/CB1/CB2 with handshake and pulse modes, IFR/IER, input latching, the reload timing and one-cycle IRQ
delay emulators model; the quirks DRIVE OQ6 lists are constants. Proven on its own with Klive tests from
DRIVE §2, then with the VICE `drive/viavarious` and VIC-20 `via_*` tests (fetched).

## 4. The drive and the disk
### 4.1 The drive (DRIVE §1)
- The 6502 at exactly 1 MHz (16 MHz / 16); the memory map with mirrors and open bus (DRIVE OQ5); VIA1 to
  the bus and the device number jumpers; VIA2 to the head, motor, stepper phases, LED, density (zone)
  bits, write protect (polarity: VICE's and CLK's, DRIVE §11 D4), SYNC and the read/write data byte.
- **BYTE READY on SO** and VIA2 CA1 (DRIVE OQ1–OQ2): the SO edge is raised at the gate array's cycle and
  the CPU core sets V by its own SO rule (CPU §4.3).
- **Stepper:** four phases, half tracks, tracks 1–42 (DRIVE §11 D2: 42 by default, one constant); head
  position in half-tracks.
- **Motor:** spin-up/spin-down as a rate ramp (DRIVE OQ4, constants), RPM default 300 with an optional
  wobble (off by default for determinism).

### 4.2 The bit-level disk process (DRIVE §3)
- **Canonical track model:** per half-track, a bit stream with a length in bitcells and a speed zone (or,
  from P64, flux positions at 16 MHz resolution). Every image format converts to it; G64 tracks are spread
  over one revolution with the cell length from the stored track length (DRIVE §6, as both reference
  emulators do).
- **Read logic:** the 16 MHz UE7 counter reloaded with the density value on every flux reversal, clocking
  UF4; a bit every 4 UF4 steps, 1 only on the first read after a reversal (the clock recovery); the 2.5 µs
  flux filter; AGC noise after ~18 µs without flux (weak bits, killer tracks); SYNC after 10 one-bits; the
  byte latch and BYTE READY every 8 bits outside SYNC. Written from DRIVE §3 in Klive's words.
  **The noise constants and the random seed are Klive's own** (MAME's match VICE's GPL code, DRIVE §8):
  derived from the hardware description, with a deterministic Klive PRNG (reverse debugging needs it, trap
  T1).
- **Write path:** the byte shifted out at the zone's rate, written as flux reversals into the track model;
  the track is marked dirty for write-back.
- **Advanced lazily but exactly:** the disk process is a function of time; it is advanced to the drive
  CPU's current cycle whenever the drive reads VIA2, samples SO or the scheduler reaches a frame end, in
  batches up to the next possible event (the next reversal, filter or noise timeout). Results are the same
  as stepping every 16 MHz tick; a test proves it on random tracks.

## 5. Scheduling against the host (D7; DRIVE §9)
- Each host master tick adds `driveHz / hostHz` (an exact rational per model: e.g. 1 000 000 :
  985 248.6 on a PAL C64, kept as integers) to an accumulator; the drive runs the whole cycles it yields
  (0, 1 or 2) **after** the host's tick. The drive is therefore always at most one drive cycle behind and
  never ahead.
- TED machines, whose CPU cycle length changes, schedule against the TED's absolute dot time, not CPU
  cycles (TED §7).
- **Idle optimisation (later, optional):** when the drive CPU is provably in the DOS idle loop, no timer
  or VIA interrupt is pending, the bus lines have not changed and the motor is off, the drive may skip
  ahead in one step. It is admitted only with a test that runs real workloads both ways and compares the
  whole machine state at every frame end (the debug-loop-equivalence pattern). Loaders that leave code in
  the drive never qualify.
- **Debugging:** the drive is a CPU in the descriptor (`drive8`); breakpoints, stepping, history and the
  memory view work on it (CPU_NEUTRAL_DEBUGGING.md §4).

## 6. Images and the file manager (DRIVE §6)
- **D64** (35/40/42 tracks, with or without error bytes: the error codes become missing/garbled sectors
  in the generated GCR, DRIVE §11 D10), **G64** (read/write), **NIB/NBZ** and **P64** (read; P64 written
  from its spec, the zlib library as a reference if ported, DRIVE §8). Writes go back as the source format
  when it can represent them (D64 only when the track is still standard GCR); otherwise the user is asked to
  save as G64.
- **Ambiguity:** a `.d64` is always the 1541's; `.d71`, `.g71` in the C128 milestone.
- **Drive ROMs** bundled (D2): 1541 (325302-01 + 901229-xx), 1541C, 1541-II (251968), 1571
  (C128.md); JiffyDOS as a user-supplied ROM only (DRIVE OQ13).
- **File manager:** `cbmdos.ts` reads and writes the BAM, directory and file chains of D64 (and later D71),
  so a disk can be browsed and files copied in and out; Run-from-disk uses it to build its D64 (IDE_INTEGRATION.md
  §4). Update `dev/ai/file-manager.md`.

## 7. The 1571 (C128 milestone; DRIVE §5)
The 1571 = the 1541's GCR path at 1 or 2 MHz + a WD1770 for MFM + a CIA for burst mode. The MFM side uses
the shared `wd1793.c` (1770 variant) at sector level (DRIVE OQ10); its integration and burst mode are in
C128.md §6.

## 8. Tests
- `test/drive-hw/`: VIA unit tests; the read logic on synthetic tracks (clock recovery at each zone, weak
  bits, SYNC, BYTE READY timing); the stepper and half tracks; the write path round trip; the scheduler
  (drive never ahead; the rational accumulator exact over a long run); the lazy disk equal to per-tick.
- With a C64 (local tier, real ROMs): `LOAD"$",8`, `LOAD"*",8,1`, `SAVE`, `VALIDATE`, formatting a disk;
  the VICE `drive/` testprogs (1541-testsuite, viavarious, rpm, skew, scanner, writeprotect, …; fetched) with
  their pass list in the README; **fast loaders:** Bitfire (BSD-3, may be built from source in a fetch
  step), Spindle and Krill's loader (licences unclear: local runs only), an IRQ-loader demo; a G64 of a
  protected title the developer owns (never committed).
- **Two SID testprogs waited for the drive (the author's decision, 2026-12-02; done in 6d):** `SID/resid-test/boundary.prg` and
  `SID/resid-test/envsample.prg` pass on x64sc and were skipped in Klive (`mountd64:` option): each computes its
  envelope data and then VERIFYs it through the KERNAL (`$FFD5`, device 8) against a file on its D64 (`boundary.d64`,
  `envsample.d64`, real-chip samples). When the 1541 runs, teach the testprogs runner (`test/harness/c64/
  viceTestprogs.ts`) the `mountd64:` option, run both and add them to `sid-testprogs-pass.txt`: with them Klive
  passes all 145 unique entries x64sc passes. **Done (6d):** the runner mounts the image, both pass (a corrupted
  `boundary.d64` fails them, so the VERIFY is real), both are in the pass list.
- Oracle: the same disks in VICE x64sc with true drive emulation; observed results recorded.
- Benchmark: the C64 + 1541 benchmark above 10× real time with the drive busy (a loader running).

## 9a. The work, in commits (2026-12-02)
| Step | Content | Done when |
|---|---|---|
| **6a** ✅ | The 1541 DOS 2.6 ROM bundled (325302-01 + 901229-05, VICE 3.9's copy by the author's decision; `cbmRomSets.json`, the readme); VICE's `drive/` testprogs fetched (`npm run cbm-tests:fetch -- vice`, ~7.5 MB, local) | `cbm-roms:check`; the tests on disk |
| **6b** ✅ | `via6522.c`: timers, the shift register, ports, handshakes, IRQ timing (§3); `test/drive-hw/via6522.test.ts` (17) on a bare test core; the quirk constants named for 6g | Klive's VIA tests |
| **6c** ✅ | `drive1541.c`, `iec.c`, the lockstep scheduler (§5), wired to the C64's CIA2; drive 8 attached by default; `test/drive-hw/drive1541.test.ts`; the gate 6.4x with sound (the common README) | The DOS boots; `OPEN 15,8,15` reads `73,CBM DOS V2.6 1541` |
| **6d** ✅ | The GCR disk and the read path (§4.2): `gcr-disk.c` (the read logic at 16 MHz, event-driven, equal to the per-cycle run; AGC noise with Klive's constants), VIA2 wired, `D64File.ts`; the two SID testprogs (§8); the no-disk error checked against x64sc (both `74,DRIVE NOT READY`); `test/drive-hw/gcr-disk.test.ts`, `drive1541.test.ts`; gate 5.9x with sound | `LOAD"$",8` and `LOAD"*",8,1` |
| **6e** ✅ | The write path: the write register from port A at each byte boundary, the written bits spliced into the track (no bit lost to the clocks' drift; the author's decision), dirty tracks, write protect; `gcrToD64` (the decoder; writing the file back is 6f) and `blankDisk()`; `SAVE`, `N:` and the protected disk tested, the written D64s byte-identical to x64sc's | `SAVE`, formatting |
| **6f** ✅ | The IDE (author's decisions D-6f below): Machine › Disks for drive 8 (insert D64/G64, a blank disk, Load and Run, eject, write protect); the write-protect sensor's disk-change sequence (`drive1541ChangeDisk`); `CbmDisks.ts` between the media store and the core; write-back when the motor stops, on pause/stop and before a disk leaves (D64 while every sector decodes, else G64 by the user's choice); `G64File.ts`; `cbmdos.ts` in the File Manager; `test/drive-hw/{drive1541-diskchange,cbm-disks,cbmdos-dos}.test.ts`, `test/diskfs/cbmdos.test.ts` | Checked in the app: `dev/scripts/c64-disk-ide-check.cjs` |
| **6g** ✅ | VICE's `drive/` testprogs (their pass list `c64/wasm/drive-testprogs-pass.txt`, pinned failures beside it), NIB/P64, fast loaders, the `drive8` debugger; split into the commits below (2026-12-02). The two SID testprogs (§8) were done in 6d | Pass lists |
| **6g1** ✅ | The bus, the VIAs and the memory map: the drive sees the host's lines a drive cycle late (D-6g1); the VIA timer facts the real-drive references settle (R6); no RAM mirror (R5); the runner mounts G64s and names G64/P64 entries apart; `test/drive-hw/iec-transfer.test.ts` (Klive's own two-bit loader), VIA and open-bus tests. `drive/`: 47 of 55 pass (13 before), `inertia` fails (as on x64sc), 6 skipped | `drive/` pass list |
| **6g2** ✅ | D64 error bytes applied to the flux (DRIVE §11 D10): the six codes x64sc reproduces written as their defects, the decoder naming them, the write-back keeping a D64's error bytes (D-6g2); `test/drive-hw/drive1541-errors.test.ts` (the DOS reports what x64sc reports), round-trip and write-back tests in `cbm-disks.test.ts`. `drive/` unchanged (`scanner*e` passed since 6g1) | A test of error-coded sectors |
| **6g3** ✅ | The motor (R4) settled without a model (D-6g3): 300 RPM, no ramp, no wobble; `rpm` passes, `inertia` pinned as on x64sc | Pass list holds |
| **6g4** ✅ | P64 and NIB readers, read only (D-6g4): `P64File.ts` (the zlib reference ported), `NibFile.ts` (Klive's own); the Insert dialog takes `.p64`/`.nib`, a written disk is held and offered as a G64; the three P64 entries pass (`drive/`: 50 of 55). NBZ deferred | Pass list grows |
| **6g5** ✅ (design) | The `drive8` debugger: designed (D-6g5 below); built in Phase 7 with the C64's own debug host, which it needs (the C64 has no TypeScript debug host yet) | Design recorded |
| **6g6** ✅ | Klive's own fast loader (`test/drive-hw/fast-loader.test.ts`): the drive reads sectors with its own `BVC *` GCR loop and sends them over the two-bit transfer, byte-exact; then the published loaders (Krill's, Spindle, Bitfire; fetched by the author's permission of 2026-12-03) in `published-loaders.test.ts` | Loader tests |

### 6f as built (2026-12-02)
- **D-6f (the author's decisions):** drive 8 is the media store's disk A; the menu reuses the disk keys with drive "8"
  plus "Insert Blank Disk into Drive 8..." and "Load and Run Disk in Drive 8" (types `LOAD"*",8,1` and `RUN` at the
  KERNAL's key wait; Run from disk proper waits for Phase 7); a disk goes in writable; no "Drive 8 Connected" item
  (Phase 7). Out of 6f: the status-bar LED, drag-and-drop or opening a `.d64`, the Disk Explorer for D64.
- **The sensor sequence (DRIVE §1.8), in drive cycles:** eject: PB4 low 0.6 s; insert into an empty drive: low 1.8 s;
  swap: low 0.6 s, high 1.2 s, low 1.8 s. The old flux leaves at the start, the new comes at the end. No sequence at
  power-on or for a disk put in before the machine has run (a project's disk); write protect changes at once. Without
  it the DOS keeps the old disk's BAM and a `SAVE` after a swap spoils the new disk (`drive1541-diskchange.test.ts`
  fails that way with the sequence removed).
- **Write-back:** the machine publishes the disk's whole image (`DISK_A_CHANGES`, the whole-image key) when the motor
  goes off, and forced on pause and stop; main takes it before a disk leaves (`settleCbmDisk`). A D64 keeps its track
  count and error bytes; a G64 file always gets a G64. A `.d64` file takes a G64 image only when all its sectors decode
  (`g64AsD64`: a blank disk goes in as a G64 and is saved as a D64 once formatted); otherwise the image is held and
  the user chooses **Save as G64...** or **Discard Changes** on eject or change. A blank disk asks for its `.d64` name
  at insert; nothing is written until it decodes.
- **G64 (`G64File.ts`):** version 0, 84 entries, the nominal speed zones. A G64 stores whole bytes: a written track
  rarely is, so the stored track starts eight bits before a SYNC and the 1-7 spare bits are dropped from the gap in
  front of it (padding them at the splice broke the sector lying across it: found in the app check).
- **Known limits:** a held G64 is lost if the app quits without an eject or change; a blank disk's `.d64` does not
  exist until it is formatted, so reopening its project before then gives a read error; a File Manager edit of the
  mounted disk puts it back in with the sensor sequence. D64 error bytes are applied to the flux since 6g2.

### 6g1 as built (2026-12-02)
- **D-6g1 (the author's decision): the drive's inputs see the host's ATN, CLK and DATA one drive cycle late**
  (`Drive1541.hostSeen`). Klive's bus round trip was 1.94 us; VICE's `drive/iecdelay` measures 2.72-3.01 us on real
  1541s and 2.95 us on x64sc, and the testprogs' two-bit transfer (8-cycle slots from 14 cycles after ATN) lost a
  slot in about one byte in twenty. With the delay Klive measures 2.94 us. The other placements (the C64 seeing the
  drive late; half each at 16 MHz) gave the same results on every test and were not chosen. `iecdelay`'s own check
  cannot fail (C64 BASIC compares before it ANDs), so its pass means nothing; its numbers do.
- **VIA facts from the real-drive references (R6):** T1 reloads in one-shot mode but flags and toggles PB7 only while
  armed (T1C-H arms, a one-shot's time-out disarms); port B reads PB7 under T1 as the timer's output whatever DDRB
  says; a switch of T2's mode acts a cycle late, both ways; under the shift register's T2 modes T2's low byte
  reloads and the flag comes when the high byte passes 0. The research pack's §2.2 records them.
- **The memory map (R5):** the 2K of RAM is not mirrored; $0800-$17FF read the open bus (`drive/openbus`).
- **What the bus delay fixed besides the transfers:** every `scanner` entry, `diskid` and `rpm1` from the G64 failed
  only through the testprogs' two-bit transfer of their results.

### 6g2 as built (2026-12-02)
- **D-6g2 (the author's decisions): the six codes x64sc reproduces, as Klive's own defects.** The x64sc oracle (U1 of
  sector 0 on each track of `drive/scanner/scan35err.d64`, track n carrying code n) reports $02-$05 as 20-23, $09 as
  27, $0B as 29 and every other code as 0 OK. `d64ToGcr` writes: $02 the header's marker $00 instead of $08; $03 the
  sector's two SYNCs as gap bytes (a whole track of them has no SYNC, 21); $04 the data marker $00 instead of $07; $05
  the data checksum inverted; $09 the header checksum inverted; $0B both ID bytes inverted (the checksum stays right).
  Other codes, and $00/$01, are written as good sectors. Klive's DOS run gives x64sc's answers exactly.
- **The decoder** (`gcrToD64`) gives each unreadable sector the code its defect maps to (the header's defect first,
  then the data block's; the disk ID is the one most of track 18's headers carry) and keeps its data where the block
  still decodes; a sector that is not standard GCR any more has no code. One sector's $03 decodes as $02 (its header
  hides in the sector before), a whole track's as $03.
- **D-6g2, write-back:** a D64 source's tracks the drive did not write since the disk went in keep the file's sectors
  and error bytes exactly (any code, even the ones Klive reads as OK); a written track is decoded, each sector's byte
  the code of its defect, $01 when it reads. The image stays a D64 when every written sector reads, or when the file
  has error bytes and every defect has a code; otherwise a G64 as in 6f. A plain D64 never grows error bytes.
  `CbmDisks` collects the written half-tracks from the dirty flags before each publish clears them.

### 6g3 as built (2026-12-02)
- **D-6g3 (the author's decision): no motor model.** The rpm testprogs measure 300 RPM on Klive within their
  tolerance (297-303), so a ramp or wobble would only add constants nobody has measured (research OQ4). VICE's
  `DriveRPM`/wobble settings are not copied. `drive/inertia` (Krill's check for a head that cannot follow steps every
  half a millisecond: real drives report OK, emulators EMU) stays in `drive-testprogs-known.txt`, as x64sc fails it.
  A stepper model that passes it would need timing nobody has published; it waits for a real reason (a loader or a
  protection that needs it).

### 6g4 as built (2026-12-02)
- **D-6g4 (the author's decisions):** P64 is read with a TypeScript port of the reading parts of the P64 reference
  implementation (zlib licence; VICE's `src/lib/p64/p64.c`; THIRD_PARTY_NOTICES.md), NIB with Klive's own reader;
  both are read only, never written; NBZ waits for a sample image (getting one is a download).
- **P64 to the track model:** each half-track's pulses become a bit stream with the reference's own conversion
  (`P64PulseStreamConvertToGCR`: the bit clock taken from each reversal, 1.25 us headroom); the bit length is the
  speed zone whose cell length the intervals fit best (Klive's rule). VICE's `rpm.p64` reads back to the sectors of
  `rpm.d64` exactly, and `drive/rpm` 1-3 pass from it. The image's write-protect flag is not used.
- **NIB:** "MNIB-1541-RAW", a (half-track, density) table from $10, 8192 bytes a track. One revolution is kept: the
  period (within 10% of the density's nominal length) at which the read repeats best, started two bytes before the
  first SYNC so the splice falls in a gap. Checked only on NIBs the test builds from Klive's own tracks: no real NIB
  has been read yet.
- **Write-back:** a `.p64` or `.nib` file is never written; what the drive wrote is held and the user is asked to
  save it as a G64 or discard it (`messages.cbmDisk.readOnly*`), as for a `.d64` that cannot hold it.

### 6g5: the `drive8` debugger, designed (2026-12-02)
- **D-6g5 (the author's decision): built in Phase 7, on the C64's debug host.** The C64's core has the 6502 debug
  exports and the in-core loop, but no TypeScript host uses them yet (`C64WasmV2Machine.executeMachineFrame`:
  "Phase 7 adds the in-core debug loop's host side"); the drive's debugger is that host with a CPU index, so it
  comes with it. The design, from CPU_NEUTRAL_DEBUGGING.md §4 and the two-CPU bare machine (`m6502-dual.c`):
- **Core:** `c64.c` switches the 6502 exports to the indexed mode (`M6502_EXPORT_CPU_AT`: 0 the 6510, 1 the
  drive) with a drive access log; one 64K stop table per CPU; a debug target. A step of the target runs whole
  machine cycles (`c64Cycle`, which ticks the drive) to the target's next instruction boundary; the other CPU
  reaching a flagged instruction or access stops the machine at its own boundary, mid-instruction for the target
  (`Z80_DEBUG_LOOP_STOP`), as `dualStep`. Conditions read the target's registers. Proof: the equivalence test of the
  bare machines on the C64 core with drive breakpoints, and the determinism suite.
- **TypeScript:** the C64's `cpus` gains `{ kind: "m6502", variant: "6502", label: "drive8", index: 1, addressSpace:
  "drive8" }`; `getCpuState(cpuIndex?)` and `setRegisterValue(cpuIndex, ...)`; `BreakpointInfo.cpuIndex`, keyed and
  typed `drive8:$EB4B` (parsed with `cu:`/`nr:`, before the partition gate); the stop table is built per CPU.
- **Panels:** the 6502 CPU panel's header gets a `Dropdown` of the machine's CPUs (the debug target follows it,
  and the Debug menu has the same choice); the Memory and Disassembly panels get a "Drive 8" segment reading the
  drive's address space (RAM, ROM; the VIAs through a side-effect-free peek), the disassembler with the drive's ROM
  labels later. Every new text through `t()`. The history records carry the CPU index already.
- **Checked in the app** (`dev/scripts/c64-disk-ide-check.cjs` grows a drive case): a breakpoint at the DOS's
  job loop stops the machine, the drive's registers and memory show, stepping the drive works.

### 6g6 as built (2026-12-02)
- **D-6g6 (the author's decision): Klive's own loader now, the published ones with permission.** The test's drive
  code (`test/drive-hw/fast-loader/`) has the DOS read 17/0 (to place the head), then with interrupts off sets
  `$1C0C` to `$EE`, finds each sector's SYNC and header itself, reads the 325 GCR bytes of the data block at BYTE
  READY (`BVC *`) and sends them raw with the two-bit transfer of `iec-transfer/`, CLK pulled meaning "block ready".
  Four sectors arrive byte-exact. What the loaders rely on is exercised: SO timing, the drive's own SYNC search, the
  bus delay (D-6g1).
- **Facts it taught (from the real ROM):** the DOS leaves BYTE READY off the SO pin when idle (PCR $EC: CA2 low),
  so a loader sets $EE itself; a read job before `I` ends in 29 (the DOS has no disk ID yet); the `I` command's
  buffers overwrite $0600, so code loaded there before it is lost.
- **The published loaders (2026-12-03, by the author's permission):** `npm run cbm-tests:fetch -- krill spindle
  bitfire` fetches Krill's Loader (repository version 194, CSDb), Spindle 3.1 and Bitfire (pinned commit) into
  `.local/commodore/loaders/`; `npm run cbm-loaders:build` builds Spindle's and Bitfire's test disks (cc, xa, acme:
  GPL tools, only run). `test/drive-hw/published-loaders.test.ts` (slow tier, skipped without them) runs all three
  on Klive's 1541:
  - Krill's own `loadertest-c64.d64` loops through raw and ZX0-packed loads with no error. Speeds: x64sc 6.36 kB/s
    raw, 10.2 and 13.0 packed; Klive 5.6-6.0, 8.7-9.1 and 13.0.
  - Spindle's `examples/spin` slideshow: all three Koala pictures land at $6000 byte for byte.
  - Bitfire's benchmark (21 packed files, checksummed; the build script's header says what it changes and why):
    a whole round passes. The round takes 2008 frames on Klive, 1981 on x64sc.
  - Klive is a few percent slower on raw loads. That is a lead, not a failure; it may be the same half
    revolution R4 leaves open.

### Phase 6 closed (2026-12-03)
The phase's "done when" (COMMODORE_PLAN §5, row 6), each met:
- **LOAD, SAVE and the directory through the real DOS:** `drive1541.test.ts`, `drive1541-write.test.ts`,
  `cbmdos-dos.test.ts`; formatting (`drive1541-format.test.ts`); the written D64s byte-identical to x64sc's (6e).
- **The drive testprogs at target:** VICE `drive/` 50 of 55 pass (`drive-testprogs-pass.txt`). The one failure,
  `inertia`, is pinned; x64sc fails it too. The 4 skipped are interactive. VICE's own record (r45942) has x64sc
  erroring on via10-14, which pass here.
- **Three fast loaders:** Klive's own (`fast-loader.test.ts`), then Krill's, Spindle and Bitfire
  (`published-loaders.test.ts`). Spindle's example plays music from an IRQ while it loads: this is §8's
  IRQ-loader demo.
- **A G64 protection test load:** `drive/hls-protection` (`hlstest.g64`) passes.
- **The scheduler:** `drive1541.test.ts` pins the rational rate (the drive's cycles over 50 PAL frames within one
  of the exact 1 MHz : 985 248.6 Hz count). The equivalence test §5 asks for guards the idle optimisation, and the
  optimisation was not built: the drive always runs in lockstep, so nothing needs it.

Measured against x64sc: the DOS's results on error-coded disks match it exactly (6g2). Krill's packed loads run at
its speed, but raw loads are about 7% slower. A Bitfire round takes 2008 frames here and 1981 on x64sc (1.4%).
`LOAD"$",8` finishes about half a revolution sooner.

Moved on, by the author's acceptance of these proposals (2026-12-03):
- **To Phase 7 (the C64 IDE):** the `drive8` debugger (6g5's design), the drive's status-bar LED, drag-and-drop of
  a `.d64` and the Disk Explorer (6f), and the motor and head sounds (the phase row's "off by default"; none is
  built, so the drive is silent).
- **To M1's gate (COMMODORE_PLAN §4.1):** speed. `npm run benchmark:c64-wasm` gives 6.1x real time with sound
  and drive 8 (9.0x at READY without sound); 10x is needed. The levers are §5's idle optimisation and the analog
  SID. The decision on a further cut is the author's. (Reached on 2026-12-21: 10.0x, the core README's "Speed".)
- **Still open, changing no test:** R4's half revolution and the raw-load gap above (likely the same cause);
  NBZ images (6g4); a protected original's G64 the developer owns (§8, never committed); nibtools (not
  approved).
- **The 1571** stays with the C128 milestone (§7).

## 9. Open questions (one constant each)
| # | Question | Default | Research |
|---|---|---|---|
| R1 | SO latency to V | the CPU's SO rule, one cycle; 6d: the disk is run to the end of each drive cycle before the CPU samples SO | DRIVE OQ1 |
| R2 | BYTE READY pulse width; CA1 latching | 6d: from the 8th bit while UF4's bit 1 stays set (2 UF4 steps, cut by a reversal; never under a drive cycle) | DRIVE OQ2 |
| R3 | Reading between two recorded half tracks | the nearer track, else noise; 6d: a D64's odd half-tracks are equally near both, so they read noise | DRIVE OQ3 |
| R4 | Motor ramps, RPM, wobble | **Settled in 6g3 (D-6g3):** 300 RPM exactly, no ramp (the motor is on or off), no wobble; `drive/rpm` 1-3 pass on the D64 and the G64. `drive/inertia` stays pinned: it tells real drives from emulators by a head that cannot follow fast steps, and x64sc fails it too. Klive's `LOAD"$",8` half a revolution sooner than x64sc stays open; it does not change any test | DRIVE OQ4 |
| R5 | Open bus and RAM mirrors | no RAM mirror (6g1, `drive/openbus`); open bus = last byte | DRIVE OQ5 |
| R6 | VIA quirks | as DRIVE §2 records; 6g1 settled T1's one-shot reload and arming, PB7's read and T2's mode switch from `drive/viavarious` (the common README) | DRIVE OQ6 |
| R11 | When the drive sees a host line change | 6g1: one drive cycle late (D-6g1) | `drive/iecdelay` |
| R7 | Track alignment between tracks | index-aligned | DRIVE OQ7 |
| R8 | Highest track | 42 | DRIVE §11 D2 |
| R9 | Write-protect polarity | PB4 = 0 when protected | DRIVE §11 D4 |
| R10 | ATN input pin | PB7 and CA1 | DRIVE §11 D6 |
