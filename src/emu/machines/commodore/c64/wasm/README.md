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
  The sprites (Phase 4a, C64_VIC_II.md §4): p-accesses every line, s-accesses and BA windows for the
  sprites with DMA, the DMA checks (cycles 55/56), the Y-expansion toggle (55), MC <- MCBASE and the display
  check (58), MCBASE <- MC and DMA off at 63 (16), crunching ($D017 cleared in cycle 15), X expansion,
  multicolour, priority (sprite 0 first, MxDP behind the foreground), both collision latches with their
  interrupts, also under the border. A sprite's sequencer is armed by the line fetched while its display is
  on and started by the next X match, which is why the 21st line still shows after DMA ends in cycle 16.
- **The pixel coordinate**: each cycle renders 8 pixels labelled cycle X + 4 + k, the X the border
  comparators, sprite X and XSCROLL use. It is Bauer's "Graph." projection: the first g-access (cycle 16,
  X $014) shows at X 24-31. The analogue output's lag behind it (graphics 12 pixels, the border some 8
  more) shows only in which writes a pixel sees: a write in phi2 of cycle N reaches cycle N+1's pixels at
  the revision's apply points (C64_VIC_II.md §3.7): colours from pixel 1 (NMOS) or with the grey dot, colour
  $F, at pixel 0 (HMOS); $D011's ECM/BMM rising at pixel 4 and falling at pixel 6 (NMOS) or whole at pixel 0
  (HMOS); MCM at pixel 4; $D01B/$D01D at pixel 6. HMOS chips fetch with the previous cycle's $D011/$D018.
- **The AEC prefetch**: a c-access in the first three cycles after BA fell reads $FF with the CPU data
  bus's low nibble as its colour (the FLI bug); a phi2 s-access there reads the CPU's bus byte. The CPU's
  bus is the byte it reads (RDY-held reads still happen) or writes.
- **The light pen**: LP is CIA1's PB4 (the CIA, a key on that line) with the light-pen input
  (`c64SetLightPen`; port 1's fire button joins in Phase 5). A falling edge latches (X at the end of the
  trigger cycle) / 2 into $D013 and the line into $D014, once a frame; the latch re-arms in cycle 2 of
  line 0 and triggers again there while LP is held low. The old chips raise the IRQ only for that re-trigger.
- **The palette stage** is the host's (`../c64Palette.ts`, D15): the core emits colour indices; the machine
  maps them with Pepto's 2017 model for the chip's luma set (`c64GetVicOldLuma`: five levels on the first
  revisions, nine on the later ones), which reproduces the model's published default colours exactly. With
  `MC_C64_PAL_BLEND` (Machine › PAL Colour Blending) a PAL delay line averages each pixel's chroma with the
  pixel above it; Hanover bars (the odd lines' phase error) are not modelled.
- **The chips** (`c64Init`'s ids): 0 6569 (PAL), 1 6567R8 (NTSC), 2 6567R56A (old NTSC), 3 8565 (PAL HMOS),
  4 8562 (NTSC HMOS), 5 6569R1 (the first PAL revision), 6 6572 (PAL-N). Each has its cycle table, line
  count, clock (the TODs' mains is 60 Hz on NTSC) and flags (`hmos`, `oldLightPen`, `oldLuma`).
  The frame buffer holds one colour index per pixel for every cycle of every line (504 x 312 on PAL); the
  host crops the TV window and maps the palette.
- **CIA**: ports with DDRs, both timers (phi2, TA underflows; CNT never edges), one-shot, force load, the
  ICR, the TOD clock fed by a 50 Hz power line.
- **Keyboard**: the passive matrix, readable from either side. RESTORE drives /NMI with CIA2.

## Speed

About 19x real time on PAL at the READY prompt (one thread, Node, an Apple-silicon Mac; 2026-11-29). The
register-write pipeline costs nothing in cycles without a write: the render body is compiled twice, and
only the cycle after a VIC write runs the version with the apply points.

## Constants (C64.md §10)

| Constant | Value | Why |
|---|---|---|
| RAM power-on pattern | 64-byte blocks of $00/$FF | the most often reported real pattern (C64_SYSTEM.md §2.7); Q3 settles it |
| Colour RAM high nibble on read | the VIC's last phi1 byte | Q4's default |
| CIA start delay | 2 cycles | provisional; Phase 5 makes the pipeline exact |
| ANE / LXA magic | $EF / $EE | CPU_6502_FAMILY.md §6.3 |
| Power line | 50 Hz | a PAL machine |
| Y-expansion toggle | phi1 of cycle 55 (with the first DMA check) | Bauer's rule 2; VICE checks in phi2 of 56 (C64_VIC_II.md §4.1); the stretch testprogs decide |
| MCBASE update | phi1 of cycle 16 (MCBASE <- MC where the flip-flop is set) | Bauer's rules 7-8 in one step: MC is MCBASE + 3 there, or the crunched value |
| Crunch value | `((MC \| MCBASE) & $15) \| ((MC & MCBASE) & $2A)` | Åkesson (C64_VIC_II.md §4.2) |
| Collision latch on read | cleared at once | VICE clears in the next phi1 (§4.3); the collision testprogs decide |
| s-access before AEC is low | the CPU's bus byte | VIC-II §2.1 (VICE's model) |
| Prefetch colour | the low nibble of the CPU's data bus in that phi2 | Bauer; VICE takes the byte at the PC, the same byte in the FLI case (§13 D9, OQ9) |
| Light-pen X | (X at the end of the trigger cycle) / 2: cycle 20 gives $1E | Bauer's measurement; VICE adds +2 (NMOS) or +1 (HMOS) after a one-cycle delay (§13 D4); `lpcoordinates`/`lplatency` decide |
| Light-pen re-arm | cycle 2 of line 0, re-triggering there while held low (X of cycle 2's end: $D2 on PAL) | VICE's model (§13 D5); Bauer re-arms in the vertical blank; VICE's fixed re-trigger X is $D1 |
| Colour, mode and sprite-latch apply points | as above | VICE's model as recorded in C64_VIC_II.md §1.4, §3.7 (Q6) |
| Clocks | PAL 985,249 Hz, NTSC 1,022,727 Hz, PAL-N 1,023,445 Hz | C64_VIC_II.md §1.2 (Q8) |

## Not yet modelled (Phase 4c-5)

In the VIC-II: the sprite multicolour flip-flop's update pixel (7 NMOS, 6 HMOS: the pair simply follows the
shift here), the 6569's "fetch magic" when BMM switches to the character ROM, the C128's VIC-IIe, and the
pixel-exact points the VICE testprogs will settle (slice 4d), among them where a sprite fetched left of its
X starts showing in its Y line (it follows the s-accesses here; Bauer gives X $164). Then the CIAs' exact timer pipeline, old/new interrupt delays and serial
register, the SID (its registers are stored; reads return an idle SID's values), joysticks, paddles,
NTSC timing in the host. The ROMs are uploaded by the host into `c64BasicPtr()`, `c64KernalPtr()`,
`c64ChargenPtr()`.
