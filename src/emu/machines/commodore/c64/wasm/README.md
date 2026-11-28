# The Commodore 64 Core

The C64 as one C translation unit compiled to WASM (`dev/plans/commodore/C64.md`, milestone M1). Klive's own
code, written from the research pack `dev/research/commodore/` (C64_SYSTEM.md, C64_VIC_II.md); no emulator's
code was read for design. The shared 6502 core is `src/emu/m6502/wasm/` (read its README).

## Build

`node dev/scripts/build-c64-wasm.cjs` (plain clang for wasm32, an explicit export list) writes
`dist/c64.wasm`; tests rebuild it when a source is newer. The VIC-II's cycle tables are generated:
`node dev/scripts/vic2-cycles-gen.cjs` writes `c64/vic2-cycles.gen.c` (`--check` fails when stale).

| File | What |
|---|---|
| `c64/c64.c` | the TU: the master tick, the CPU's bus, I/O dispatch, the exports, the debug loop |
| `c64/c64-memory.c` | RAM, ROMs, colour RAM, the PLA's maps, the VIC's view of memory |
| `c64/vic2.c` | the VIC-II |
| `c64/vic2-cycles.gen.c` | per-cycle tables for 63-, 64- and 65-cycle lines (generated) |
| `c64/c64-input.c` | the keyboard matrix and the CIA pins it drives |
| `../../common/wasm/cia6526.c` | the CIA, shared with the C128 |

## The hardware model

- **One master tick = one phi0 cycle** (C64.md §3): the VIC's phi1 (raster counter, raster compare,
  badline condition, its phi1 access, BA, 8 pixels), then phi2: a badline's c-access, the CPU's access
  (BA drives the 6510's RDY, which holds reads only), the CIAs' tick, the interrupt lines, the CPU's tick.
- **A frame** starts at raster line 0, cycle 1 (VICE's convention): 19,656 cycles on PAL.
- **Memory**: the PLA's 32 modes as rules (C64_SYSTEM.md §2.2) giving a per-4K read map; writes reach RAM
  except under I/O. A write to $00/$01 stores the VIC's last phi1 byte in the RAM underneath. Open bus
  (cartridge areas, $DE00-$DFFF, colour RAM's high nibble) reads the VIC's last phi1 byte.
- **VIC-II**: the raster interrupt (line 0 one cycle late), badlines with BA from cycle 12, the c- and
  g-accesses, VC/VCBASE/RC/VMLI, idle/display state, every graphics mode, XSCROLL, the border flip-flops.
  The frame buffer holds one colour index per pixel for every cycle of every line (504 x 312 on PAL); the
  host crops the TV window and maps the palette.
- **CIA**: ports with DDRs, both timers (phi2, TA underflows; CNT never edges), one-shot, force load, the
  ICR, the TOD clock fed by a 50 Hz power line.
- **Keyboard**: the passive matrix, readable from either side. RESTORE drives /NMI with CIA2.

## Constants (C64.md §10)

| Constant | Value | Why |
|---|---|---|
| RAM power-on pattern | 64-byte blocks of $00/$FF | the most often reported real pattern (C64_SYSTEM.md §2.7); Q3 settles it |
| Colour RAM high nibble on read | the VIC's last phi1 byte | Q4's default |
| CIA start delay | 2 cycles | provisional; Phase 5 makes the pipeline exact |
| ANE / LXA magic | $EF / $EE | CPU_6502_FAMILY.md §6.3 |
| Power line | 50 Hz | a PAL machine |

## Not yet modelled (Phase 4-5)

Sprites and collisions, the light pen, the register-write pipelines and revision delays (a VIC write takes
effect at once), the AEC prefetch's colour, the exact pixel delays of graphics and border (Phase 3 places
the window by the comparators' X), the CIAs' exact timer pipeline, old/new interrupt delays and serial
register, the SID (its registers are stored; reads return an idle SID's values), joysticks, paddles,
NTSC timing in the host. The ROMs are uploaded by the host into `c64BasicPtr()`, `c64KernalPtr()`,
`c64ChargenPtr()`.
