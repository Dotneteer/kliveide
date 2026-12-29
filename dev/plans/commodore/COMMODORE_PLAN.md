# Commodore 8-bit Machines on WASM Cores — Implementation Plan

**Status:** Proposed on 2026-11-23 (branch `commodore-plan`). Decisions D1–D16 (§9) wait for the project
author, except D4 (the old TypeScript C64 and its ROMs were removed on 2026-11-23,
CPU_NEUTRAL_DEBUGGING.md §6) and D2 (decided on 2026-11-28: Klive bundles the Commodore ROMs). **On
2026-11-28 the author accepted every other decision as recommended** (§9). **Phase 0 and Phase 1 are
done** (2026-11-28; Phase 1's results are in `src/emu/m6502/wasm/README.md`, "Tests": every one of
Harte's 2.56 million cases and Dormann's functional test pass, 231 M cycles/s). Phase 0 bundles only the
C64's ROMs; each later machine's come with its milestone. The disk drive (Phase 6) is deferred until the
author asks for it. After Phase 1, the fetched test material was deleted at the author's request;
`npm run cbm-tests:fetch` brings it back.
**Input:** the research pack `dev/research/commodore/` (read its `README.md` first) and the map of Klive's
Z80 assumptions in `CPU_NEUTRAL_DEBUGGING.md` §1 of this folder.

**Scope of the first round** (the project author's choice): the **C64 in all its models**, the
**VIC-20**, the **C16/C116/Plus/4** and the **C128**, with an **accurate 1541** (true drive emulation that
runs fast loaders and protected disks). Klive's earlier TypeScript C64 (`src/emu/m6510Va/`,
`src/emu/machines/c64/`, the 6510 assembler and disassembler) is treated as if it did not exist; D4 removes
it.

## The plan's files

| File | Covers |
|---|---|
| `COMMODORE_PLAN.md` (this) | Ground rules, goals, architecture, phases, decisions, risks |
| [CPU_6502_CORE.md](CPU_6502_CORE.md) | The shared cycle-stepped 6502-family core in C, its variants and its tests |
| [CPU_NEUTRAL_DEBUGGING.md](CPU_NEUTRAL_DEBUGGING.md) | Making Klive's shared debugger machinery (C and TypeScript) work for a second CPU family and for machines with several CPUs, keeping every Z80 core byte-identical |
| [C64.md](C64.md) | The C64 core: time base, PLA, VIC-II, CIAs, SID, input, tape, cartridges, models |
| [SID_STAGE_A.md](SID_STAGE_A.md) | The SID's analog part, stage A: combined waveforms, DACs, mixer, linear filter, output stage, band-limiting |
| [DRIVE_1541.md](DRIVE_1541.md) | The IEC bus, the VIA, the 1541 core, the bit-level disk, images, scheduling against the host |
| [VIC20.md](VIC20.md) | The VIC-20 core |
| [TED_C16_PLUS4.md](TED_C16_PLUS4.md) | The C16/C116/Plus/4 core |
| [C128.md](C128.md) | The C128 core: 8502 + Z80, MMU, VIC-IIe, VDC, C64 mode, the 1571 |
| [IDE_INTEGRATION.md](IDE_INTEGRATION.md) | Registry, ROM sets, panels, assembler, Run/Debug/export, file types, tests infrastructure, docs |

**Shape of the result:** a new shared CPU, `src/emu/m6502/wasm/m6502.c`, included by four new machine
translation units, plus one shared drive module included by each of them:

```
src/emu/m6502/wasm/            the 6502 family core + its debug modules (the Z80's counterparts)
src/emu/machines/commodore/
  common/wasm/                 VIA 6522, CIA 6526, IEC bus, 1541 drive, GCR disk, tape (TAP), SID
  c64/wasm/                    c64.c (TU), PLA, VIC-II, ... ; C64/SX-64/C64GS/... as models
  vic20/wasm/                  vic20.c, VIC 6560/6561
  c264/wasm/                   c264.c, TED 7360/8360 (C16, C116, Plus/4)
  c128/wasm/                   c128.c, MMU, VIC-IIe, VDC, + the shared Z80 (src/emu/z80/wasm/z80.c)
  <machine>/*.ts               hosts, adapters, loaders (the Enterprise/SAM pattern)
```

---

## 0. Ground rules

### 0.1 Licence and provenance (decision D1)
- **The default is Klive's own code**, written from the research pack and the primary documents it
  cites. Klive is MIT.
- **Permissive sources may be read for design and ported in named pieces**, each with its notice in
  `THIRD_PARTY_NOTICES.md` and the copyright line kept in the derived file:
  - MAME, **per file** (most of the relevant drivers are BSD-3-Clause; check each header: MAME is mixed);
  - Clock Signal (MIT; its file headers' "All rights reserved" against the MIT LICENCE is EXISTING OQ5,
    settled in Phase 0 before anything is ported);
  - floooh/chips (zlib), Peddle (MIT).
- **Provenance traps inside permissive code** (never ported, only the facts re-derived):
  - MAME's 1541 noise constants and seed, which match VICE's GPL code (DRIVE §8);
  - CLK's VIC-20 noise table, marked "Source: VICE. Not original." (VIC20 §8);
  - every permissive palette, all VICE-derived (VIC20 §8, TED §6): Klive computes its own.
- **GPL and similar sources are read for facts only** (recorded in Klive's words, with citations): VICE,
  reSID/reSIDfp/sidplayfp, Denise, Hoxs64, Frodo, Emu64, YAPE, plus4emu, Pi1541, 1541 Ultimate, the
  MiSTer cores, nibtools. VirtualC64 (MPL-2.0) is facts-only too unless D1 says otherwise (EXISTING OQ11).
- **Oracles, run and never read for design:** VICE 3.9+ (x64sc, xvic, xplus4, x128), sidplayfp. Only the
  observed results of Klive's own test programs are recorded, never generated code, never in CI (the Klive
  BASIC plan's D12 rule).
- **ROM annotations:** none in this plan. The commented C64 disassemblies already in `dev/research/`
  (`c64-rom.txt`, `c64_rom_disassembly.txt`) and any published one never feed Klive's sidecars or the
  emulator's landmarks (`dev/ai/rom-annotations/README.md`, D4). ROM landmarks (the READY prompt's key wait,
  the keyboard buffer) come from running the ROM in Klive's core.
- **Test material** follows its licence (D16): Lorenz's suite (public domain) and a sampled subset of
  Harte's 65x02 tests (MIT) may be committed; Dormann's tests (GPL-3), the full Harte set (~1 GB) and the
  VICE testprogs (no licence) are fetched into `.local/commodore/` and never committed.

### 0.2 ROMs (decision D2: bundled)
**The project author decided on 2026-11-28 that Klive ships the Commodore ROMs**, as VICE does. The
research found no grant to bundle them (EXISTING §5, C64 §8), and the owner of record, Amiga Corporation
(Cloanto), states they may be used only under licence; the author took the decision knowing this. So:
- The ROMs are committed in `src/public/roms/commodore/` and go into the installer: C64 (BASIC V2, the
  KERNAL revisions the models need, the character ROM), VIC-20 (BASIC, PAL/NTSC KERNAL, character ROM),
  C16/Plus/4 (BASIC 3.5, KERNAL, the 3-plus-1 ROMs), C128 (BASIC 7.0, KERNAL, editor, Z80 BIOS, character
  ROMs) and the drives (1541, 1541C, 1541-II, 1571).
- A readme beside them, `src/public/roms/commodore/cbm-roms-readme.txt` (the SAM's
  `sam-roms-readme.txt` is the pattern), states the copyright as the ROMs carry it and that **no licence
  is claimed**: Klive does not say it has permission it does not have. `THIRD_PARTY_NOTICES.md` points to
  it.
- ROM sets are described by a manifest (`src/common/commodore/cbmRomSets.json`: id, file, part number,
  size, CRC32, SHA-1, the machines and models that use it), with hashes from the research pack (C64 §7,
  VIC20 §6, TED §5, C128 §7, DRIVE §7). A test checks every committed image against its hashes.
- **The images come from the author's own copies**, matched against the manifest's hashes; none is
  copied out of another project's source tree (EXISTING §5.4).
- Tests find ROMs through one function, `cbmRomFile(id)`, as they find the Next ROMs through
  `nextRomFile()`; `npm run cbm-roms:check` checks the folder against the manifest. Tests that boot the
  real KERNAL run in CI like every other machine's.
- **Klive-written test ROMs** stay for bare-hardware tests (reset and interrupt vectors, a
  frame-interrupt handler, a "done" trap; Klive's own 6502 source assembled by Klive's assembler, like
  the SAM's boot loader): they isolate a chip from the KERNAL, not stand in for missing ROMs.
- **Not bundled:** JiffyDOS and other commercial replacement ROMs (still sold) and CP/M disks. Loading a
  user's own ROM in place of a bundled one (JiffyDOS, a national character ROM) is a follow-up (§8).
- If the author later gets a written licence from Amiga Corporation (option A), only the readme changes.

### 0.3 Documents to read before working on this
- `src/emu/z80/wasm/README.md` and `dev/ai/wasm-core-debug.md` (the debug loop, the volatile-state rule,
  D1–D14, the traps T1–T11): the 6502 path must keep every rule there.
- `dev/ai/sam-coupe.md` and `src/emu/machines/enterprise/wasm/README.md`: the newest machines, and
  `dev/ai/videoton-tvc.md` "Integration checklist" (every file a new machine touches).
- `dev/ai/zxnext-models.md`: model profiles (a C64 model is a profile of chip revisions, D3).
- `dev/ai/i18n-guide.md`, `dev/ai/ui-theming-intent-and-lessons.md`, `dev/ai/visual-tests-guide.md`,
  `dev/ai/doc-screenshots-guide.md`, `dev/ai/file-manager.md`.

---

## 1. Goals and non-goals

### Goals
1. **A shared 6502-family CPU** (6502, 6510, 8500, 8502, 7501/8501) in C, cycle-stepped, passing Tom
   Harte's per-cycle bus tests for all 256 opcodes, Dormann's functional test, Bruce Clark's decimal
   test and Lorenz's suite (CPU_6502_CORE.md).
2. **Klive's debugger working on it unchanged in behaviour:** breakpoints (execution, memory, conditions),
   step into/over/out, the call stack, execution history, profiling and coverage, reverse debugging,
   state files and `.klr` recordings, with in-core stops proven equal to per-instruction ones
   (CPU_NEUTRAL_DEBUGGING.md). **Several CPUs per machine** (C64 + 1541, C128's 8502 + Z80 + 1571).
3. **C64, all models** (C64.md §2): breadbin PAL/NTSC (6569R1/R3/R5, 6567R56A/R8), C64C (8565/8562,
   8580 SID, new CIA), SX-64, C64GS, Drean (6572), PAL-M (6573, with its timing as an open question),
   cycle-exact VIC-II, CIAs, SID 6581/8580, keyboard/joysticks/paddles/1351, Datasette (TAP), cartridges
   (CRT, the common types).
4. **An accurate 1541** (DRIVE_1541.md): the 1541/1541C/1541-II/SX-64 internal drive (and the 1540 for
   the VIC-20) running their DOS ROM on a second 6502, with VIAs, the bit-level read/write logic, half
   tracks, speed zones, D64 and G64 (and NIB/P64 read-only), fast loaders and common protections working.
5. **VIC-20** PAL/NTSC with every RAM configuration, sound, tape, cartridges, the 1540/1541 (VIC20.md).
6. **C16, C116, Plus/4** PAL/NTSC with the 3-plus-1 ROMs, tape and the 1541 (TED_C16_PLUS4.md).
7. **C128, C128D, C128DCR**: C128 mode, C64 mode, the Z80 and CP/M boot, the VDC with 16K/64K, the
   1571 (C128.md).
8. **IDE:** a Klive 6502 assembler (`.model C64 | VIC20 | C264 | C128`), Run/Debug/export (PRG, D64, TAP,
   CRT for the C64), project templates, machine panels (VIC-II, CIA, SID, VIA, TED, MMU, VDC, the drive),
   virtual keyboards, the file manager for D64/D71, ca65 integration with its debug info
   (IDE_INTEGRATION.md).

### Non-goals (possible follow-ups, §8)
- The 1581, the 1551, the 2031/IEEE-488 drives, the PET/CBM machines, the CBM-II, the C65.
- REU and GeoRAM (recorded in C64 §5; the DMA hook is designed so they can come later), freezer
  cartridges beyond Action Replay's basics, RS-232 user-port devices, printers, the parallel-cable
  speeders (SpeedDOS, Dolphin DOS) and JiffyDOS (commercial ROMs: a user ROM option only).
- KERNAL traps and "virtual drives" (VICE's fast non-hardware loading). Run uses injection (§3.6); disks
  always go through the true drive.
- Source-level debugging of a 6502 language (the shared Z80 back end and its source debugger stay Z80;
  ca65 `.dbg` line mapping is in scope as assembler source mapping only).
- A VICE binary-monitor server (EXISTING §6.2), BASIC compilers for these machines, cc65 C projects
  beyond running ca65/ld65 output.
- ROM annotations for any Commodore ROM.

---

## 2. Inventory: research → destination

| Topic | Research | Klive destination |
|---|---|---|
| 6502 family, bus sequences, interrupts, RDY/SO, decimal, undocumented, ports | CPU §1–§6 | `src/emu/m6502/wasm/m6502.c` (CPU_6502_CORE.md) |
| Debugger interaction (SYNC, JSR/RTS frames, BRK) | CPU §9 | `m6502-debug-*.c`, CPU_NEUTRAL_DEBUGGING.md |
| VIC-II timing, badlines, sprites, border, models | VIC-II §1–§9 | `c64/wasm/vic2.c` + cycle tables (C64.md §4) |
| PLA, banking, open bus, colour RAM | C64 §2 | `c64/wasm/c64-memory.c` |
| CIA 6526/8521 | C64 §3 | `common/wasm/cia6526.c` (C64 and C128) |
| Keyboard, joysticks, paddles, mouse | C64 §4; SID §5 | `c64-input.c`, host mappings |
| Cartridges, CRT | C64 §5 | `c64-cart.c`, `CrtFile.ts` |
| Tape, TAP | C64 §6; VIC20 §5; TED §4 | `common/wasm/cbm-tape.c`, `TapFile.ts` |
| ROMs, hashes, rights | C64 §7–§8; EXISTING §5 | `cbmRomSets.json`, `src/public/roms/commodore/` (§0.2) |
| Program formats, autostart | C64 §9; VIC20 §6–§7; TED §5; C128 §7 | `src/common/commodore/codePlacement.ts` |
| SID | SID §1–§6 | `common/wasm/sid.c` (C64.md §6) |
| VIA 6522 | DRIVE §2; VIC20 §4 | `common/wasm/via6522.c` |
| 1541, disk surface, IEC, images, drive ROMs | DRIVE §1–§7, §9–§10 | `common/wasm/iec.c`, `drive1541.c`, `gcr-disk.c`, `D64/G64` readers (DRIVE_1541.md) |
| VIC 6560/6561, VIC-20 memory | VIC20 §2–§3 | `vic20/wasm/` (VIC20.md) |
| TED, C16/Plus/4 memory | TED §2–§3 | `c264/wasm/` (TED_C16_PLUS4.md) |
| C128 two CPUs, MMU, VDC | C128 §2–§5 | `c128/wasm/` (C128.md) |
| Tools, debug formats | EXISTING §6 | IDE_INTEGRATION.md §5 |

---

## 3. The architecture decisions in short

Each is argued in the part file named, and listed in §9 for acceptance.

### 3.1 A cycle-stepped CPU with an instance struct (D5; CPU_6502_CORE.md)
The VIC-II and the TED stall the CPU only on read cycles, after a 3-cycle warning (CPU §4); the 1541
signals bytes through SO (DRIVE §1); interrupts are polled on the second-to-last cycle (CPU §3). So the
CPU is **stepped one cycle at a time** and **publishes each cycle's bus request** (address, read/write,
SYNC) before the machine serves it, as floooh's `m6502.h` does (CPU §8.2). Unlike `z80.c`'s single
`static Z80State cpu`, the 6502's state is an **instance** (`M6502 *`), because a C64 with a 1541 runs two
of them and a C128 adds a Z80 beside its 8502.

### 3.2 One master tick per machine, chips stepped eagerly (D6)
The TVC's and Enterprise's lesson holds: eager stepping is cheap and exact.

| Machine | Master tick | In one tick |
|---|---|---|
| C64 | one φ0 cycle, split into φ1 and φ2 halves | VIC-II φ1 fetch + 8 pixels; CPU or VIC φ2 access; CIA and SID clocks |
| VIC-20 | one CPU cycle | VIC fetch (its own half) + 4 dots; CPU access; VIAs |
| C16/Plus/4 | half a TED single-clock cycle (4 dots) | TED; the CPU gets a cycle every 1 or 2 ticks (TED §7) |
| C128 | half a φ0 cycle | as the C64, plus the 8502's second access in 2 MHz mode or two Z80 T-states; the VDC caught up on access (C128 §10) |

The machine frame is a number of ticks; the debugger's "T-states" become the master tick count, and the
UI says which unit it shows (CPU_NEUTRAL_DEBUGGING.md §4).

### 3.3 The drive runs in lockstep, never ahead of the host (D7; DRIVE_1541.md §5)
The drive's 1 MHz is an independent crystal: the ratio to the host is an exact rational per model
(DRIVE §9). After each host master tick, the drive runs the cycles an exact rational accumulator yields
(0, 1 or 2). The CPUs meet only on the IEC lines, so this is exact to one drive cycle with no rollback.
VICE-style lazy catch-up is an optimisation for later, admitted only if an equivalence test proves the
machine state identical at every frame end.

### 3.4 The debugger becomes CPU-neutral without touching the Z80 cores (D8; CPU_NEUTRAL_DEBUGGING.md)
The shared C debug loop is already nearly neutral (its stop table, condition plan and `ExecuteUntilStop`);
the Z80-specific parts are the register exports, the history record, the profiler's call events, the
condition registers, and on the TypeScript side `Z80MachineBase extends Z80Cpu`, the `CpuState` union
without a discriminant and about ten places that construct a `Z80Disassembler` directly. The plan adds a
**`cpu` descriptor** to every machine, a 6502 counterpart of each Z80 module, and a CPU-neutral WASM
machine base, with **every Z80 core rebuilt byte-identical** as each step's gate.

### 3.5 A SID of Klive's own (D9; C64.md §6)
No high-accuracy SID is permissively licensed (SID §7). Klive writes its own: the **digital part cycle-exact
in every mode** (it is what the CPU reads), the **analog part** (DACs, filters, the board's external
filter, band-limiting) separable and switchable in quality, validated against sidplayfp/reSIDfp as an
oracle on Klive-written register sequences.

### 3.6 Run injects; disks always use the true drive (D11; IDE_INTEGRATION.md §4)
Run/Debug boots to the READY prompt (a landmark found by running the ROM), places the program in RAM,
fixes the BASIC pointers (C64 §9.5) and types `RUN` (or starts at `SYS` address) through the keyboard
buffer: fast and deterministic, the ZX81/TVC pattern. "Run from disk" builds a D64 holding the program and
types `LOAD"*",8,1` through the real 1541, which also proves the drive. Export writes PRG, D64, TAP and
(C64) CRT.

### 3.7 Machine IDs and models (D3)
| Machine ID | Display name | Models (profiles) |
|---|---|---|
| `c64` | Commodore 64 | `c64-pal` (default: breadbin 6569R3, 6581, old CIA), `c64-pal-r1`, `c64-ntsc` (6567R8), `c64-ntsc-old` (6567R56A), `c64c-pal` (8565, 8580, new CIA), `c64c-ntsc` (8562), `sx64` (PAL, internal drive, no Datasette), `c64gs`, `c64-drean` (6572), `c64-palm` (6573, provisional) |
| `vic20` | Commodore VIC-20 | `vic20-pal` (default), `vic20-ntsc`; RAM blocks as machine config (`MC_VIC20_RAM`: 3K, BLK1, BLK2, BLK3, BLK5) |
| `c264` | Commodore 16 / Plus/4 | `plus4-pal` (default), `plus4-ntsc`, `c16-pal`, `c16-ntsc`, `c116-pal` |
| `c128` | Commodore 128 | `c128-pal` (default), `c128-ntsc`, `c128d-pal`, `c128dcr-pal`, `c128dcr-ntsc` (8568 VDC, 64K VDC RAM) |

A model is a **profile of chip revisions and options** (`src/emu/machines/commodore/c64/c64Profiles.ts`,
the Next pattern): VIC-II revision, SID model, CIA type, glue logic, KERNAL revision, which peripherals
exist (C64 §1). Drives are machine config (`MC_CBM_DRIVE8`: none, 1541, 1541-II, 1571 on the C128;
`MC_CBM_DRIVE9`), not models.

---

## 4. Phases and exit criteria

Every phase leaves the Z80 cores byte-identical, `test:fast` green and, from Phase 3 on, a running
machine. Each machine milestone (M1–M4) is shippable on its own (D14).

| Phase | Content | Exit criteria |
|---|---|---|
| **0. Decisions and ground** ✅ Done 2026-11-28 (`9974dac15e`; only the C64's ROMs bundled) | Settle D1–D16. Remove the old TypeScript C64 (D4, its own commit, every wiring point listed in CPU_NEUTRAL_DEBUGGING.md §6). The bundled ROMs, their readme, `cbmRomSets.json`, `cbmRomFile()`, `npm run cbm-roms:check`. Fetch scripts for the test material into `.local/commodore/` (`npm run cbm-tests:fetch`). Settle EXISTING OQ5 (CLK headers) and OQ11 (MPL). | Decisions recorded; the old C64 gone with `build:check`, `lint:renderer`, `test:fast` and the Vite build green; ROM and test-material scripts working. |
| **1. The 6502 core** ✅ Done 2026-11-28 (`65d4c1c30c`; results in `src/emu/m6502/wasm/README.md`) | `m6502.c` (CPU_6502_CORE.md): all opcodes cycle by cycle, interrupts, RDY, SO, ports per variant, ANE/LXA constants, JAM. A test-only bare machine (64K RAM, the core) in `test/harness/m6502/`. | Harte's committed subset in the fast tier and the full set via `npm run test:slow` with 0 mismatches; Dormann functional and Bruce Clark decimal pass; `benchmark:m6502` > 50 M cycles/s. |
| **2. CPU-neutral debugger** ✅ Done 2026-11-28 (steps 1-9, CPU_NEUTRAL_DEBUGGING.md §7). Moved on: reverse stepping, the history panel's 6502 columns and the 6502 host's TypeScript debug loop to Phase 7; the multi-CPU debug API, CPU selector, `drive8:` breakpoints and per-CPU memory views to Phase 6. The TypeScript Z80 interpreter was removed along the way (step 4) | CPU_NEUTRAL_DEBUGGING.md: the `cpu` descriptor, the 6502 debug modules (exports, history, profile, conditions), the neutral WASM machine base, the 6502 register panel and disassembler, step-over/out and the call stack for JSR/RTS/interrupts, multi-CPU addressing in the debug API. Proven on the bare machine. | `debug-loop-equivalence` covers the bare 6502; history, profile, reverse and state suites accept a 6502 core; every Z80 core byte-identical; budgets (wasm-core-debug D14) met on the bare core. |
| **3. C64 skeleton (M1 starts)** ✅ Done 2026-11-28 — slices: **3a** (`a288bcd8c3`): the C core, its build, the harness with `bootToBasic()`; **3b**: the IDE side (`C64WasmV2Machine`, the loader, the `c64-pal` registry entry marked `experimental` and listed only with `set -u devTools.experimentalMachines 1`, the 384 × 272 TV window, a provisional palette from Pepto's model, the positional keyboard), checked by typing BASIC in the running app; **3c** (inside 3a): Klive's test ROM (`test/harness/commodore/testRom.ts`) runs in CI | `c64.c` TU: the master tick, PLA and banking, CIAs, keyboard, the VIC-II's text modes on the real cycle table (no sprites yet), ROM upload, the frame loop, host, adapter, registry entry for `c64-pal` (hidden behind the dev "experimental machines" setting until M1 ships). Harness `test/harness/c64/` with `bootToBasic()`. | Boots to READY on the real ROMs; the Klive test ROM runs in CI; typing in BASIC in the running app. |
| **4. VIC-II exact** ✅ Done 2026-12-01 — slices: **4a** (`24f12350cb`): sprites (DMA, BA windows, display, MC/MCBASE, X/Y expansion, crunching, multicolour, priority, both collisions and their interrupts; `test/c64-hw/sprites.test.ts`); **4b** (`be5814bf36`): the pixel pipeline (register-write visibility per revision, the 12-pixel fetch delay and the exact X of border and sprites, the AEC prefetch's colour and an s-access's CPU-bus byte, the light pen from CIA1 PB4 and port 1, the revision flags, the NTSC chips run in the harness; `test/c64-hw/vic2-pipeline.test.ts`); **4c** (`c6cb939fba`): the palette stage (D15: palettes per luma set from Pepto's model with gamma, the optional PAL delay-line blend, replacing 3b's provisional palette; `c64Palette.ts`, the Machine menu's "PAL Colour Blending" (`MC_C64_PAL_BLEND`), `test/c64/c64-palette.test.ts`, `test/c64-hw/palette-stage.test.ts`); **4d**: the VICE testprogs driver over `VICII/` (`npm run cbm-tests:fetch -- vice`, `test/harness/c64/viceTestprogs.ts`), the pass list (`vicii-testprogs-pass.txt`, pinned by the slow `test/c64-hw/vice-testprogs.test.ts`; 250 (x64sc 243) on 2026-11-30: 129 to 141 with the CIA's run/stop and force-load pipeline, 141 to 183 with the NTSC references aligned by their size, 189 with the sprite display check needing MxE, 195 with the vertical border also compared in cycle 1, 203 with DMA delay's late display state, 205 with the sprite X comparator's delay, 211 with the CIA's force-loading start and interrupt timing, 214 with the VIC's internal bus ($FF) for an s-access while AEC is high, 216 with the sprite fetch cycles latching without DMA and the display check reaching the X comparator from cycle 59, 221 with the sprite buffer apart from the shift register and the sprites' fetch gap, 226 with the Y-expansion toggle sampling MxYE at the end of cycle 55, 227 with the bottom border compared in every cycle, 229 with a sprite stopped by its own fetch gap, 231 with the light pen latched in the cycle after its edge, 237 with the graphics sequencer's mode stages from VICE's draw cycle (read for facts only, D1), 244 with the sprites' pixel register and MxMC update from it, 246 with the 6569's g-access (BMM held a cycle, the fetch magic), 248 with a load of 0 after the last g-access (vicii_reg_timing), the sprite halt in its own fetch cycles, the HMOS g-access with the current $D018 and the C64C's custom glue logic (fetchsplit), 250 with the invalid modes' black measured per chip against the hardware-checked references (vicii_reg_timing-a5/-ff); every entry x64sc passes passes, 31 of the 39 failures draw exactly as x64sc 3.9 does, 5 differ on purpose, and the 39 are pinned with their exact results (`vicii-testprogs-known.txt`); the open groups in the core README). **4e** (2026-12-01): the demo effects (C64.md §4 "Proof"): Klive's own programs in Klive's 6502 assembler (`test/c64-hw/effects/`: open top/bottom and side borders, FLD, linecrunch, VSP, FLI, sprite stretching and multiplexing, on a stable raster), each identical pixel for pixel to x64sc 3.9's on the 6569 and the 8565, checked by eye by the author and pinned by hash (`test/c64-hw/demo-effects.test.ts`) | C64.md §4: badlines, BA/AEC, sprites, collisions, borders, all modes, the light pen, the per-revision flags, the palette stage. | VICE testprogs' VIC-II tests at the pass rate recorded in Phase 0 as the target (C64.md §9); demo effects (FLI, open borders, sprite multiplexing) seen by eye. |
| **5. CIA, input, SID** — started in 4d (`CIA/` testprogs driven: old/new IRQ delay, the latch shown on reaching 0, the shift register's output mode, the line delay to the CPU (14 of irqdelay's 16), the run/stop and force-load pipeline both timers share, the shift register's timing (cia-sdr-icr's latch sweeps), the TOD clock (29 of tod's 30); 164 + 24 expected errors, every entry x64sc passes (hzsync3/6 rerun on failure as the test list says) (the timers, the ICR and the shift register follow VICE's CIA core, read for facts only per D1, written as Klive's own per-cycle pipelines; they replaced a model fitted test by test); open items in the core README). **Input** (2026-12-01): the keyboard matrix's ghosting (`92dc2d34c8`), the machine-neutral host input contract (`9b1ef5c2ac`), the joysticks on CIA1 with Machine › Input › Control Ports (left side on port 2, swap live; `test/c64-hw/input.test.ts`); Lorenz-2.15 314 of 314 (x64sc 314) once the 6510's port pins were wired as on the board (P5 pulled low, P3 holding its level; `lorenz-testprogs-pass.txt` in the slow test); the POT lines measured cycle-exactly with the 4066's port selection, paddles and the 1351 from the captured host mouse, a per-port device menu, the mouse menu shared with the Next. The cassette FLAG line moves to Phase 7 with the Datasette (author, 2026-12-01). **SID** (2026-12-01, first slice): the digital part in `common/wasm/sid.c` (oscillators, sync, ring, noise with writeback, combined waveforms as AND until stage A, envelopes with the delay bug and pipelines, OSC3/ENV3, the bus fade, the 8580's write delay); VICE testprogs SID/ 145 of 191, exactly x64sc's pass set on the entries Klive runs (x64sc 147; the noise combinations from reSID's rules, read for facts only, 2026-12-01; the envelope's gate pipelines found by a search over env_test; stage A's A1, Klive's combined-waveform model fitted to real-chip dumps; the 10 gaps left combine noise with others), failures pinned. The simple audio path (`c64-audio.c`, the SID's three voices in the audio mixer). Stage A's A2-A5 (DACs, voices' DC, mixer, linear filter tuned against x64sc's recording, the board's output stage; 7.0x real time with sound). Stage A's A6, band-limiting (a CIC, then a windowed-sinc FIR; 6.8x with sound). Stage A closed with A7: `dev/scripts/sid/sid-oracle.ts` against x64sc, tolerances pinned (C64.md §6.4), the 6581 voice DC tuned to 0.34. Stage B complete (`SID_STAGE_B.md`: Klive's own non-linear 6581 filter fitted to x64sc by `filter6581-fit.ts`, Accurate by default at 12.6% cost, Machine › SID Filter with the 6581 bias, tolerances pinned in `sid-oracle.ts`; x64sc the only oracle, Homebrew having no reSIDfp). Sound parity work after it (2026-12-01): x64sc's output level, the 8580's digis, the 6581 filter refitted by ear and with its input loading, the 8580's filter fitted (all oracle checks pass). Left: the 6581's lowest cutoff and FC hi 160 levels; the core's speed (7.5x real time) is below M1's 10x gate | C64.md §5–§6: CIA exactness (old/new), TOD, serial register; joysticks, paddles, 1351; the SID digital part, then the analog part. | Lorenz's suite passes (needs the KERNAL; local); CIA testprogs at target; SID register-sequence comparisons against sidplayfp within the tolerances C64.md §6.4 sets; heard by ear. |
| **6. IEC and the 1541** ✅ Done 2026-12-03 (DRIVE_1541.md, "Phase 6 closed": the real DOS, `drive/` 50 of 55 with `inertia` failing as on x64sc, Krill's, Spindle and Bitfire, the HLS G64; the debugger, LED and drive sounds moved to Phase 7, speed to M1's gate) | DRIVE_1541.md: `iec.c`, `via6522.c`, the drive core, the bit-level disk, D64/G64, the lockstep scheduler, LED/motor/head sounds off by default. Also: run the two SID testprogs that need a mounted D64 (`resid-test/boundary`, `envsample`; DRIVE_1541.md §8), the last SID gap to x64sc (done in step 6d: SID/ 147 = x64sc's pass set). Steps 6a-6g in DRIVE_1541.md §9a. | LOAD/SAVE/directory through the real DOS; the drive testprogs at target; three fast loaders (Krill's, Spindle, Bitfire) and a G64 protection test load; the scheduler equivalence test. |
| **7. C64 IDE** ✅ Done 2026-12-05 (IDE_INTEGRATION.md §9, steps 7a-7q; the machine stays experimental until M1, D-7.1) | IDE_INTEGRATION.md: the assembler, Run/Debug/inject, exports, templates, panels (VIC-II, CIA, SID, drive), the `drive8` debugger as designed in DRIVE_1541.md 6g5 (moved from Phase 6: it needs the C64's own debug host), the drive's status-bar LED and its motor and head sounds (moved from Phase 6), virtual keyboard, tape (TAP), CRT cartridges, file manager for D64, state files, history/profile/reverse on both CPUs, ca65 integration. | A new C64 project runs and debugs; the cross-core suites list `c64`; CLI `klive run --machine c64`. |
| **8. All C64 models; ship M1** ✅ Done 2026-12-05 (steps 8a-8g and D-8.1-D-8.7 in C64.md §11; M1 shipped at 6.0x, D-8.7) | The remaining profiles (C64.md §2), SX-64's internal drive, C64GS, Drean, PAL-M provisional; docs and changeset for the C64. | Each model boots; per-model VIC-II testprogs; M1's gates (§4.1). |
| **9. VIC-20 (M2)** — in progress: steps 9a-9n and decisions D-9.1-D-9.10 accepted 2026-12-29 (VIC20.md §8-§9) | VIC20.md: VIC chip video and sound, RAM blocks, VIAs, tape, cartridges, the 1540/1541 on the shared drive. | `bootToBasic` for every RAM configuration; VIC-20 testprogs at target; a fast loader; ship M2. |
| **10. C16/C116/Plus/4 (M3)** | TED_C16_PLUS4.md: the TED, the variable CPU clock, banking, 3-plus-1, ACIA, TAP v2, the 1541 via the CPU port. | `bootToBasic` per model; TED tests at target; the 3-plus-1 suite starts; ship M3. |
| **11. C128 (M4)** | C128.md: 8502 at 1/2 MHz, the Z80 from `z80.c` with the C128 hooks, MMU, VIC-IIe, VDC, C64 mode, the 1571 (GCR on the 1541 logic, MFM on `wd1793.c`'s 1770 variant), burst mode, two-CPU debugging. | Boots through the Z80 stage to C128 mode; C64 mode; CP/M boots from a user-supplied disk; the VDC tests; ship M4. |
| **12. Close** | `dev/ai/commodore.md` (decisions, as-built notes, open items), an AGENTS.md section, the Under the Hood articles, the landing page and competitive analysis, lessons in `dev/ai/wasm-migration-intent-and-lessons.md`. `npm run test:slow`. | All gates green; the plan marked closed. |

### 4.1 Gates of every machine milestone
`build:check`, `lint:renderer`, `i18n:check`, `test:fast`, `test:slow`, the Vite build, `doc:build` +
`doc:check`; the benchmark above 10× real time with the drive attached (for the C64's M1 the author shipped at the
measured 6.0×, 2026-12-05, C64.md D-8.7; 10× was reached after it, 10.0× on 2026-12-21); the machine checked in the built
app (boot, Run, Debug, a disk, a tape); the changeset (D14).

---

## 5. Tests (shape; each part file has its own list)

- **Harnesses:** `test/harness/m6502/` (bare CPU), `test/harness/c64/`, `vic20/`, `c264/`, `c128/`, each with
  `bootToBasic(model)`, `typeText`, `runFrames`, `runTo`, `step`, `peek`/`poke`, chip state readers, and
  a bare machine (the Klive test ROM). READMEs like the SAM's and the Enterprise's.
- **Hardware tests:** `test/m6502-hw/`, `test/c64-hw/`, `test/drive-hw/`, `test/vic20-hw/`, `test/c264-hw/`,
  `test/c128-hw/`, listed in `build/e2e-tests.ts`; any file over 20 s moves to the slow tier.
- **External suites** (D16): Harte (subset committed, full fetched), Dormann, Clark, Lorenz, the VICE
  testprogs (fetched, run by a Klive driver that reads each test's result protocol: the debug cartridge
  register or the border/screen convention, EXISTING §3.1). Pass lists are recorded per machine in the
  core README and only ever grow.
- **Oracle runs** (manual): VICE and sidplayfp on Klive's own programs; recorded in the core READMEs.
- **Pictures** are pinned by hashes only after they were checked by eye (`C64_SHOTS_PNG=<dir>` etc.).
- **Cross-core suites** list each new core (the list in CPU_NEUTRAL_DEBUGGING.md §5).

---

## 6. Open hardware questions

Each becomes one constant with its default and reason in the core README; none blocks a phase. The part
files list them: C64.md §10, DRIVE_1541.md §9, VIC20.md §7, TED_C16_PLUS4.md §7, C128.md §8.

---

## 7. Risks

- **ROMs (D2).** Klive ships the ROMs without a licence from their owner of record, who says a licence
  is needed. The owner could ask for them to be removed, and distributions that strip non-free content
  (Debian does so with VICE) would not package Klive as is. Mitigation: the ROMs are separate files under
  `src/public/roms/commodore/`, found only through the manifest, so removing them, or replacing the C64's
  with the MEGA65 Open ROMs (option D), changes no core; a licence request to Amiga Corporation remains
  open to the author.
- **"Every shipped ROM is annotated."** The landing page and the competitive analysis claim this; it
  stops being true when the Commodore ROMs ship unannotated. Either the claim is narrowed in the milestone
  that ships the first Commodore ROM, or that ROM is annotated first (§8).
- **The debugger refactor touches every core's host path.** Gate: byte-identical Z80 cores and the
  existing cross-core suites unchanged; the TypeScript split goes in small commits behind the existing
  tests (CPU_NEUTRAL_DEBUGGING.md §7).
- **Performance of cycle stepping.** A cycle-stepped CPU plus a cycle-exact VIC-II plus a second CPU plus a
  16 MHz disk process must stay above 10× real time in WASM. Phase 1 measures the CPU alone; Phase 6
  measures the full C64 with a drive; the analog SID and the drive's idle optimisation are the levers.
- **SID fidelity from scratch.** The 6581 filter is the hardest model in the plan; its quality is judged
  against an oracle and by ear, and it is staged (digital exact first).
- **Undocumented behaviour is chip-dependent** (ANE/LXA, port fade, CIA revisions, VIC-II colour latency):
  one constant per question, named in the profile, so a measurement changes data, not code.
- **Scope.** Four machines and four drives' worth of chips. The milestones are independent so the C64 can
  ship without the others; the C128 (two CPUs, VDC) is last because it depends on everything.
- **Provenance mistakes in permissive code** (VICE-derived constants in MAME or CLK). Every port records the
  upstream file and commit, and the review checks the provenance notes of §0.1.

---

## 8. Follow-ups (not in this plan)
- The 1581 (WD1772 on the shared `wd1793.c`), the 1551 (TCBM), parallel-cable speeders.
- REU 17xx and GeoRAM, freezer cartridges in full. (EasyFlash writing is in, 2026-12-22: `IDE_INTEGRATION.md` D-7.17.)
- VICE binary-monitor compatibility (VS64 and other tools debugging Klive's cores).
- KickAssembler, ACME and 64tass integrations beside ca65; llvm-mos projects.
- ROM annotations for the shipped Commodore ROMs (the C64's KERNAL and BASIC first), reverse engineered
  under the D4 rule (`dev/ai/rom-annotations/README.md`): never from the commented disassemblies in
  `dev/research/` or any published one.
- Loading a user's own replacement ROM (JiffyDOS, national character ROMs) over a bundled one.
- PET/CBM, CBM-II, C65.

---

## 9. Decisions (accepted by the project author on 2026-11-28)

- **D1 — provenance** **Accepted.** (§0.1). *Recommendation:* Klive's own code; MAME (per file, BSD-3), Clock Signal (MIT,
  after OQ5) and floooh (zlib) readable and portable in named pieces with notices; the listed traps never
  ported; GPL/MPL sources facts-only; VICE and sidplayfp as oracles. Settled with it: **EXISTING OQ5**:
  until the author resolves Clock Signal's "All rights reserved" headers, nothing is ported from Clock
  Signal (it may be read for facts); **EXISTING OQ11**: VirtualC64 (MPL-2.0) is facts-only.
- **D2 — ROMs** (§0.2; EXISTING §5.7 options A–D). **Decided by the project author on 2026-11-28:
  option B, Klive bundles the ROMs**, as VICE does: the C64, VIC-20, C16/Plus/4, C128 and 1541/1571 ROMs,
  unmodified, with a readme that claims no licence. (The plan had recommended C, user-supplied ROMs, with
  a licence request to Amiga Corporation, option A, in parallel; the risk is in §7.) Option D (MEGA65 Open
  ROMs) stays a possible C64 fallback; it cannot drive a true 1541 and its BASIC is incomplete.
- **D3 — machine IDs and models** **Accepted.** (§3.7): four IDs, `c64`, `vic20`, `c264`, `c128`; models as chip
  profiles; drives as config. *Recommendation: yes.*
- **D4 — remove the old TypeScript C64** (the machine, the 6510 CPU, its panels, the 6510 assembler and
  disassembler, the `.6510.asm` file type, the four C64 ROM files in `src/public/roms/`, their tests and
  docs mentions) in Phase 0, its own commit. *Recommendation: yes*: it is a second, interpreted C64 that
  the WASM core replaces, its machine ID is the one the new core takes, and `src/public/roms/c64-*.rom`
  were Commodore ROMs with no manifest or hashes behind them; the bundled set replaces them (§0.2).
- **D5 — the CPU core** **Accepted.** (§3.1): cycle-stepped, instance-based, Klive's own C written from the research
  (floooh's pin-mask design as the readable reference). *Recommendation: yes.*
- **D6 — time base** **Accepted.** (§3.2). *Recommendation: yes.*
- **D7 — drive scheduling** **Accepted.** (§3.3): lockstep with an exact rational accumulator; lazy catch-up only behind
  an equivalence test. *Recommendation: yes.*
- **D8 — CPU-neutral debugging** **Accepted.** (§3.4): a `cpu` descriptor, 6502 counterparts of the Z80 debug modules,
  a neutral WASM machine base, multi-CPU addressing in the debug API (a "debug target" CPU per machine,
  switchable in the UI). *Recommendation: yes.*
- **D9 — SID** **Accepted.** (§3.5): Klive's own; digital exact; analog staged. *Recommendation: yes.*
- **D10 — the assembler** **Accepted.** (IDE_INTEGRATION.md §3): a **new Klive 6502 assembler** on `compiler-common`,
  with the Klive Z80 assembler's syntax and directives where they apply, `.model` per machine, and **ca65
  integration** (zlib, with `.dbg` source mapping) as the external toolchain. *Recommendation: yes*;
  KickAssembler/ACME/64tass are follow-ups.
- **D11 — Run and export** **Accepted.** (§3.6). *Recommendation: yes.*
- **D12 — drives in scope:** **Accepted.** the 1541 family and the 1540 in this plan; the 1571 in the C128 milestone;
  the 1581 and 1551 later (§8). *Recommendation: yes.* **Amended 2026-12-29:** the 1540 is a follow-up; the VIC-20
  uses the 1541 (VIC20.md, D-9.7).
- **D13 — order:** **Accepted.** C64 first, then VIC-20, C16/Plus/4, C128. *Recommendation: yes*: the C64's VIC-II and
  drive shape the CPU's RDY and the scheduler, which the others then reuse; the VIC-20 would be an easier
  first machine but would not test those designs.
- **D14 — shipping:** **Accepted.** each machine milestone ships with its own `feature` changeset and docs, as a
  completed sub-plan (AGENTS.md "Changesets"); phase commits carry none. *Recommendation: yes.*
  **Amended 2026-12-03 (the author):** the C64 goes to master after Phase 6 visible as an *experimental* machine
  (marked "(experimental)" in the Machine menu and the Select Machine dialog, not in New Project; the developer
  setting `devTools.experimentalMachines` is gone). Master's unreleased breaking changeset
  `remove-experimental-c64-6554.md` was rewritten to say so; M1's own `feature` changeset still comes with M1.
- **D15 — palettes:** **Accepted.** Klive computes its own palettes from published measurements and models (Pepto's
  and colodore's methods for the VIC-II, the TED's 16 × 8 luminance model), recorded as facts; no
  VICE-derived palette file is reused. *Recommendation: yes.*
- **D16 — test material** **Accepted.** (§0.1, §5). *Recommendation: yes.*
