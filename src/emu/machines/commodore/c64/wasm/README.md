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
| `../../common/wasm/sid.c` | the SID's digital part (6581, 8580), shared with the C128 |
| `c64/c64-audio.c` | the sound output: the SID's analog path run every cycle, band-limited, the audio mixer's three voices |
| `../../common/wasm/sid-analog.c` | the SID's analog part, stage A (DACs, voices' DC, mixer, filter, the board's output stage), shared with the C128 |
| `../../common/wasm/sid-decimator.c` | the band-limiting to the host's rate (a CIC, then a windowed-sinc FIR), shared with the C128 |

## The hardware model

- **One master tick = one phi0 cycle** (C64.md §3): the VIC's phi1 (raster counter, raster compare,
  badline condition, its phi1 access, BA, 8 pixels), then phi2: a badline's c-access, the CPU's access
  (BA drives the 6510's RDY, which holds reads only), the CIAs' tick, the interrupt lines, the CPU's tick.
- **A frame** starts at raster line 0, cycle 1 (VICE's convention): 19,656 cycles on PAL.
- **Memory**: the PLA's 32 modes as rules (C64_SYSTEM.md §2.2) giving a per-4K read map; writes reach RAM
  except under I/O. A write to $00/$01 stores the VIC's last phi1 byte in the RAM underneath. Open bus
  (cartridge areas, $DE00-$DFFF, colour RAM's high nibble) reads the VIC's last phi1 byte.
- **VIC-II**: the raster interrupt (line 0 one cycle late), badlines with BA from cycle 12, the c- and
  g-accesses, VC/VCBASE/RC/VMLI, idle/display state, every graphics mode, XSCROLL, the border flip-flops
  (the vertical comparisons in cycle 1 as well as in cycle 63 and at the left edge: DEN cleared after cycle 1
  of line 51 still opens the border, the testprogs' denrsel-1/2; the bottom comparison is also made in every
  other cycle and takes effect at the next of those points, so RSEL cleared in line 247 after the left edge
  closes the border from line 248 while line 247 keeps its graphics: vborder2-36). A badline that begins mid-line ends idle
  state at once, but the g-access sees display state only from the next cycle, so that cycle's c-access stores
  the first character at VMLI 0 (DMA delay: the testprogs' dmadelay).
  The sprites (Phase 4a, C64_VIC_II.md §4): p-accesses every line, s-accesses and BA windows for the
  sprites with DMA, the DMA checks (cycles 55/56), the Y-expansion toggle (MxYE sampled at the end of
  cycle 55, so a CPU write in 55 counts and one in 56 does not: spritecrunch2; a sprite whose DMA starts in
  55 keeps its reset flip-flop), MC <- MCBASE and the display check (58; it needs the sprite's MxE bit as well as its DMA, so a sprite disabled after its DMA started
  fetches and steals its cycles but never shows: spriteenable1/4; the X comparator sees MxX and $D010 as
  they were before a write's whole 8-pixel group, so a write in the cycle before the match does not move the
  sprite yet: ss-xpos), MCBASE <- MC and DMA off at 63 (16; the display stays on until the check in 58
  turns it off, so a Y match in cycle 55 of that line restarts the sprite: spriterestart), crunching ($D017 cleared in cycle 15), X expansion,
  multicolour, priority (sprite 0 first, MxDP behind the foreground), both collision latches with their
  interrupts, also under the border. The shifter follows VICE's (`vicii-draw-cycle.c`, read for facts only,
  D1): an X-expansion flip-flop allows a fetch and shift on every pixel, or every other one with MxXE; a
  multicolour sprite takes two bits into its pixel register whenever its multicolour flip-flop is set (it
  toggles), a hires one a bit as 0 or 2 (on HMOS only with that flip-flop set: VICE's split patch, bug
  #2164); a start sets both flip-flops. MxMC reaches the sequencers at group pixel 7 (NMOS: a switched
  sprite's multicolour flip-flop is cleared) or 6 (HMOS: flipped unless expansion holds the pixel, set for a
  sprite turning hires); MxXE and MxDP at 6 (the testprogs' spritesplit). A sprite's sequencer is armed by the line fetched while its display is
  on and started by the next X match. The X comparator sees the display check of cycle 58 from cycle 59
  (X $164): a display switched on there shows from X $164 in the Y line itself, with whatever the sprite's
  fetch cycles latched at that line's start, and switched off there still shows the 21st line up to X $163
  (Bauer's threshold; sb_sprite_fetch). Without DMA the fetch cycles still latch what the VIC's data lines
  see, without counting MC: its internal bus in phi2 (below), the idle byte at $3FFF in phi1. The fetches
  fill a 24-bit buffer that the X match loads into the shift register, so a sprite still shifting while its
  next line is fetched keeps both (spritex's "reuse of sprites after fetch"); a phi2 byte lands at the end of
  phi2, after that cycle's pixels 4-7. A sprite's own fetch cycles halt its sequencer (VICE `draw_sprites8`,
  read for facts only, D1), counted in the 8-pixel group from pixel 4 of a cycle: from group pixel 3 of the
  p-access cycle it neither shifts nor takes a new pixel nor sees its X match, while its pixel register still
  shows (in the current colours); at group pixel 2 of the s-access cycle it stops, and at group pixel 7 the
  halt ends (spritegap, spritescan, demusinterruptus; spritefetchbug's test-136-2a now draws as x64sc does).
- **The pixel output** (settled by the VICE testprogs, Phase 4d): a cycle starting at X outputs the pixels
  of X - 8 .. X - 1, 12 pixels behind the X counter (Bauer's "delay of 12 pixels", `VIC2_PIXEL_DELAY`), in
  the coordinate the border comparators, sprite X and XSCROLL use. So the right border's comparison falls in
  cycle 56 (CSEL=0, X 335) or 57 (CSEL=1, X 344), and the left in 17 or 18, as the side-border tricks
  need; the first g-access (cycle 16, X 20) shows at X 24-31. Pixels 0-3 are output in phi1 and 4-7 in
  phi2, after the CPU's access, so a register write reaches the group of 8 pixels from pixel 4 of its own
  cycle to pixel 3 of the next (the colour and sprite splits). In that group (C64_VIC_II.md §3.7): colours
  from group pixel 1 (NMOS) or with the grey dot, colour $F, at 0 (HMOS); $D011's ECM/BMM rising at 4 and
  falling at 6 (NMOS) or whole from the next group (HMOS); CSEL, RSEL and DEN at 4; XSCROLL for the load
  compare from the next group (latched at the group's end outside the vertical border, and only when the next
  group's data comes from a g-access, VICE's `xscroll_pipe`: a write in the side border moves no load); $D01B/$D01D at
  6. NMOS chips fetch with $D011's BMM held a cycle after it goes off, and a BMM change that turns a RAM
  fetch into a character-ROM one mixes the old address's low byte with the new one's high bits (VICE's
  "6569 fetch magic"). MCM reaches the colour stage at 4 and the pixel fetch at 7 (VICE `vicii-draw-cycle.c`, read for facts
  only, D1): the byte shifts one bit a pixel, a multicolour pixel takes two bits into the pixel register every
  second pixel, and between 4 and 7 a multicolour character's bit reads as 2 ($D023 when MCM rises) or its
  pair as a hires value (MCM falls); a rising MCM restarts the pairs at 7. HMOS chips fetch with the
  previous cycle's $D011 and the current $D018 (VICE `vicii_fetch_graphics`; fetchsplit).
- **The invalid modes' black** (ECM with BMM or MCM) has stages of its own, apart from the colour stage that
  picks the colour, one for pixels whose colour comes from a colour register ($D021-$D024) and one for
  colour RAM and screen-memory colours; outside the black an invalid mode decodes as ECM. The stages are a
  per-chip table (`vic2.c` vic2Stages, `c64SetVicStage`, 0-7 a group pixel, 8 after it, 9-15 a pixel of the
  next group). The colour, fetch and pairs stages are VICE's; the black was **measured** (2026-11-30), not
  taken from VICE, which draws it with the colour stage: a sweep (`.local/c64-wip/sweep/`) scored every stage
  against all mode-split references of one chip (videomode*, modesplit, vicii_reg_timing; the PAL ones
  checked on real machines in Dec 2025), rejecting any change that lost a pass. On the 6569 the black ends at
  pixel 5 when BMM falls (both colour kinds) and at 5 for register colours when MCM falls; on the 8565 the
  register colours' black lasts to pixel 1 of the next group when BMM falls. The NTSC chips keep VICE's
  stages: the 6569's values make their modesplit worse, and their other references were not checked on
  hardware. Klive draws these entries unlike x64sc on purpose (the VICE testprogs section).
- **The glue logic** between CIA2's PA0-PA1 and the VIC's bank (VICE `c64gluelogic.c`, read for facts only,
  D1): the breadbin's discrete logic follows the port at once; the C64C's custom IC (252535-01) switches
  between banks 1 and 2 through bank 3 for a cycle, and a DDR write that lowers the bank number (other than
  3 <-> 0 and 2 <-> 1) lands a cycle late, after the VIC's accesses of that cycle. `c64Init` gives the
  8565/8562 the custom IC, as x64sc's C64C does; `c64SetGlueLogic` overrides it (`test/c64-hw/glue-logic`).
- **The graphics sequencer's loads** (Phase 4d): a g-access's byte and c-data reach the shift register
  through a two-cycle pipeline and load at the XSCROLL match in their 8-pixel window, once (a second match
  after an XSCROLL write finds nothing); a cycle without a g-access loads 0 and keeps the last c-data, so an
  opened side border shows the last character's 0-bit colour, into the next line's left border, and the
  load restarts the multicolour pairs as any load does (VICE fills its pipe with 0 outside the visible
  cycles: after column 39 a pair is cut at the next load point, vicii_reg_timing's lines 20/21). Under the vertical border nothing loads, and the sequencer
  shows its 0 bits (in bitmap mode the c-data's low nibble, not $D021). The border comparators act before
  the load in each pixel. DEN is latched for line $30's badlines also when written in phi2 of its last cycle.
- **The AEC prefetch**: a c-access in the first three cycles after BA fell reads $FF with the CPU data
  bus's low nibble as its colour (the FLI bug); a phi2 s-access there reads the VIC's internal bus, pulled up
  to $FF unless the CPU reads or writes a VIC register in that phi2, which puts that byte on it
  (sb_sprite_fetch's readme; spriteenable2: sprite 0 enabled on the second DMA check shows $FF as its first
  byte while the CPU, held by RDY, reads an opcode from RAM). The CPU's bus, which the colour nibble sees, is
  the byte it reads (RDY-held reads still happen) or writes.
- **The light pen**: LP is CIA1's PB4 (the CIA, a key on that line) with the light-pen input
  (`c64SetLightPen`; port 1's fire button joins in Phase 5). A falling edge is latched in the next cycle,
  once a frame: that cycle's X / 2 into $D013 (one less on the HMOS chips) and its line into $D014, so the
  6567R8's repeated X $184 shows one trigger early and an edge in cycle 63 of line 310 latches line 311. The
  frame's last line takes an edge only in its first cycle. The latch re-arms in cycle 2 of line 0 and
  triggers again there while LP is held low, with a fixed X ($D1 with 63-cycle lines, $D5 otherwise, on
  NMOS and HMOS alike). The old chips raise the IRQ only for that re-trigger (lp-trigger, split-tests/
  lightpen, whose dumps match on all five chips Klive has).
- **The palette stage** is the host's (`../c64Palette.ts`, D15): the core emits colour indices; the machine
  maps them with Pepto's 2017 model for the chip's luma set (`c64GetVicOldLuma`: five levels on the first
  revisions, nine on the later ones), which reproduces the model's published default colours exactly. With
  `MC_C64_PAL_BLEND` (Settings › Machine › PAL colour blending) a PAL delay line averages each pixel's chroma with the
  pixel above it; Hanover bars (the odd lines' phase error) are not modelled.
- **The chips** (`c64Init`'s ids): 0 6569 (PAL), 1 6567R8 (NTSC), 2 6567R56A (old NTSC), 3 8565 (PAL HMOS),
  4 8562 (NTSC HMOS), 5 6569R1 (the first PAL revision), 6 6572 (PAL-N). Each has its cycle table, line
  count, clock (the TODs' mains is 60 Hz on NTSC) and flags (`hmos`, `oldLightPen`, `oldLuma`).
  The frame buffer holds one colour index per pixel for every cycle of every line (504 x 312 on PAL); the
  host crops the TV window and maps the palette.
- **CIA** (`../../common/wasm/cia6526.c`): ports with DDRs; the timers, the interrupt control register and
  the serial shift register follow VICE's CIA core (GPL, read for facts only, COMMODORE_PLAN.md §0.1 D1;
  `src/core/ciatimer.h`, `ciacore.c`), written as Klive's own per-cycle pipelines:
  - **A timer** is a few stages that move one place a cycle: start -> count2 -> count3 (count3 decrements
    the counter in the next cycle), force load -> load1 -> load, one-shot -> oneshot0 -> oneshot1. A
    counter at 0 with a count due underflows: it reloads the latch, which cancels that cycle's count, so a
    counter never reads 0 while it runs (period latch + 1), and a one-shot underflow clears start. Timer B
    counting timer A gets a single-step pulse from each of A's underflows. PB6/PB7 (CRx bit 1, whatever the
    DDR says) show a toggle, set by a start and flipped by each underflow, or the underflow cycle itself.
  - **The ICR** is a delay line of acknowledges, bit 7 and /IRQ: an enabled flag reaches bit 7 and /IRQ one
    cycle later on the old 6526 and in the same cycle on the 6526A (one later if the ICR was read just
    before). The old chip's read clears the flags at once and cancels a /IRQ about to rise; the 6526A's
    acknowledges them for the next cycle. The old chip's timer B bug: an underflow of timer B in the cycle
    after an ICR read loses its flag to the next read (its /IRQ still comes). A rising /NMI is latched by
    the CPU even if a read in the same cycle drops CIA2's line again.
  - **The shift register** (output mode): a written byte reaches the shifter two cycles on; each timer A
    underflow makes a CNT edge about 1.5 cycles later (or none, when underflows come too fast: at latch 0 a
    byte is never sent); every second edge sends a bit, and the 16th raises the SDR flag two cycles later,
    with a waiting byte following on. A change of direction mid-byte can raise the flag (VICE's
    "strange" extra flags).
  - **The clock**: `clk` is the cycle of the CPU's access; a tick finishes that cycle (the shift register,
    the ICR's delay line unless an ICR access ran it) and steps the timers into the next, so a timer's events
    are seen by the access of their cycle.
  The old 6526 and the new 6526A (`c64SetCiaModel`; the machine defaults to the old). TOD (CIA/tod's readme
  and tests): its digits are binary counters that carry by comparing values (a digit at 9 carries, any other
  value counts on within its bits, $59 carries seconds and minutes on, hours go 11 -> 12 flipping AM/PM and
  12 -> 1), writing 12 to the hours flips AM/PM, the clock does not run after a reset until tenths is
  written, only a restart of a stopped clock resets the 50/60 Hz divider, the divider is compared only on a
  power-line tick (and wraps at 6), and the alarm comparator compares all the time, so a write that makes
  the time equal to the alarm raises the flag.
- **The 6510's port** (`$00/$01`; the CPU core's port model, `m6502.c`): P0-P2 pulled up; P4, the cassette
  sense, high with no Datasette; P5, the cassette motor, reads low as an input (the motor driver pulls it
  down); P3, the cassette write line, has no pull and keeps the level it was last driven with, then fades, like
  the unconnected P6/P7. All inputs after writing $FF read $DF, after $00 $17 (Lorenz's CPUPORT; trap16/17 keep
  data at $00/$01). The Datasette (`c64-tape.c` on the shared `cbm-tape.c`, step 7m) holds P4 low while a key is
  held (`c64TapeApplySense`, after a power-on too: the deck is not reset with the machine); its motor follows P5 (0 =
  on; as an input the line is low, so the motor runs); the write line is P3 driven high; a pulse's end raises CIA1's
  FLAG bit before the CIA's tick. Exports: `c64TapeInsert`, `c64TapeRewind`, `c64TapeRecord`, `c64TapeEject`, the
  data and recording pointers, the mode, motor, counter, position and the recording's revision.
- **The cartridge port** (`c64-cart.c`, step 7n, D-7.3 and D-7.17): the cartridge drives /GAME and /EXROM into the
  PLA's maps (`c64-memory.c`) and answers ROML, ROMH and I/O1/I/O2 ($DE00-$DFFF; without a cartridge that answers,
  the open bus). Types: normal 8K, 16K and Ultimax (the CRT header's lines), Ocean type 1 (an I/O1 write's low 6
  bits pick an 8K bank of one flat ROM, seen at ROML and, in 16K mode, at ROMH), Magic Desk (I/O1's low 7 bits pick
  the ROML bank, bit 7 switches the cartridge off: EXROM high), EasyFlash (a bank register and a control
  register mirrored across I/O1, address bit 1 picks the control register: bit 2 gives GAME to bit 0, 1 = low, else
  the boot jumper holds it low; bit 1 = 1 pulls EXROM low; both 0 after a reset, so it boots in Ultimax from ROMH
  bank 0; 256 bytes of RAM in I/O2). In Ultimax the VIC's fetches at $3000-$3FFF of every bank read ROMH
  (`vic2Fetch`). The ROM (`c64CartRomL`, 128 banks, `c64CartRomH`, 64 banks of 8K) is machine state with the type,
  lines and registers, as drive 8's disk is: an EasyFlash can be written. Its two Am29F040B chips
  (`../../common/wasm/am29f040.c`, C64 §5.7) take the CPU's writes in Ultimax mode only (`c64CartWriteRom`), with the
  typical times; the CPU's reads move the status bits' toggle, the VIC's fetches and `c64Peek` do not
  (`c64CartFlashPeek`: a real chip would toggle for the VIC too). The chips advance when they are accessed and at each
  frame's end (`c64CartFrame`). RESET does not reach them. Written banks are dirty until the host takes them
  (`c64CartIsDirty`, `c64CartGetWrites`, `c64CartClearDirty`; `C64CartPort.ts`). Power-on (`c64Init`) and RESET (`c64Reset`, the port
  carries /RESET) clear the registers; the cartridge stays in the port. The host lays the chips out
  (`CrtFile.ts`, `placeCartridge`) and calls `c64CartInsert(type, exrom, game, banks)`, then powers the machine on
  (D-7.17); `c64CartRemove`, `c64CartGetType`, `-Bank`, `-Control`, `-Lines`. Checked on x64sc 3.9 by
  `dev/scripts/c64-cart-oracle.ts` (a self-checking cartridge of each type, local only); tests
  `test/c64-hw/cartridges.test.ts`.
- **The SID** (`../../common/wasm/sid.c`; C64.md §6.1, SID.md): clocked once per cycle after the CIAs; the
  CPU's write in phi2 reaches the 6581's oscillators and waveforms in that cycle's clock and the 8580's in the
  next (SID §1.1), and the envelope (the gate, AD, SR) a cycle after the waveform side on both: with that and
  the pipeline lengths `sidTiming` holds (found by a search over the testprogs' SID/env_test, hardware-checked
  tables; `c64SetSidTiming` sets them for measurements) every envelope testprog passes. The
  oscillators (24-bit, TEST holds them at 0), hard sync after all three, the noise shift register (bit 19
  rising starts a shift that completes 2 cycles later on the 6581, 1 on the 8580; it powers up as $7FFFFE, so
  noise reads $FE right after power-on (SID/oscinit); TEST holds it in phase 1, its bits drifting to $7FFFFF
  after $10000 / $950000 cycles (X8: bounds, not measurements; oscsample's hardware references keep the register
  through its $8000-$C000-cycle TEST), and its fall completes the shift with bit 0 = NOT bit 17), the waveforms (triangle folding by TriXOR = !SAW & ((!sourceMSB & RING) ^ MSB),
  the testprogs' SID/ringmod readme; the pulse comparator a cycle late on the 6581, at once on the 8580),
  **combined waveforms from Klive's own model** (SID_STAGE_A.md A1): the joined DAC lines as a weighted
  average of every driver with a pulse term and a threshold, never above the AND, its parameters per chip and
  combination fitted by `dev/scripts/sid/combined-fit.ts` to the real 6581 and 8580 OSC3 dumps of the testprogs'
  resid-test (1-4% of bits off, the AND 19-47%), turned into tables at first use; with noise, ANDed with it
  (making noise a driver lost 13 hardware-checked writeback tests); the 6581's combined sawtooth pulling the
  accumulator's MSB low when the output's top bit reads 0; noise writeback from the result, the floating DAC of waveform 0, and the envelopes: the 15-bit rate
  counter that resets a cycle after its match (compare values 8 ... 31250 for 9 ... 31251-cycle steps) and is
  never reset by a gate (the delay bug), the exponential counter, the 0/$FF wraps, and the gate pipelines.
  OSC3/ENV3 read the state after the last clock; reads of write-only registers give the bus value, which holds
  $1D00 cycles on the 6581, $A2000 on the 8580 (POTX/POTY put their value on it too). `c64SetSidModel` picks
  the chip; `c64Init` gives the board's (the 6581 with the NMOS VIC-IIs, the 8580 with the HMOS ones).
- **Sound** (`c64-audio.c`, `../../common/wasm/sid-analog.c`, `sid-decimator.c`; SID_STAGE_A.md A2-A7): every cycle the
  analog path runs: the R-2R DACs (solved per bit at first use: the 6581's at a 2R/R ratio of 2.2 without termination,
  uneven; the 8580's 2.0 terminated, linear), each voice as its DC plus (waveform DAC - its zero) x envelope DAC
  (the 6581's zero at $380, DC 0.34 of a voice; the 8580's 0.07, D-A5 revised for VICE parity: both tuned against x64sc's digi), FILT routing, a state-variable filter (the
  6581's cutoff Klive's own S-curve from 220 Hz to 18 kHz with its midpoint tuned against x64sc and a bias,
  `c64SetSidFilterBias`; the 8580's 30 Hz + 10 Hz per FC step, also tuned against x64sc; resonance from RES),
  the volume DAC over the mix with its DC (6581 digis), and the board's 16 kHz low-pass and 16 Hz high-pass.
  Band-limiting (A6): a third-order CIC down by 4 (about 246 kHz, integer and exact), then a Kaiser-windowed sinc
  FIR (80 dB, pass band to 0.40 and stop band from 0.60 of the host rate, about 140 taps at 44.1 kHz, interpolated
  at the host sample's sub-cycle time); it delays the sound by about 0.3 ms. A 3.7 kHz triangle's aliases are at
  -88 dB (the per-sample average before it: -48). A sawtooth keeps a floor near -40 dB of its own: the SID makes it
  at its clock, so its harmonics fold there (the nearest images about -50 dB each), as on the chip. With no host
  rate set (headless runs) the analog path is skipped; skipping it while the app is muted waits for a host signal
  that keeps recordings (the speed work).
  **Against the oracle** (D-A3; `npx tsx --tsconfig build/tsconfig.node.json dev/scripts/sid/sid-oracle.ts [6581|8580] [A|B]`, local
  only, `X64SC=` an installed x64sc 3.9, about a minute): Klive's own register programs recorded by x64sc
  (`-sounddev wav`) and measured as Klive's output, levels relative to each chip's open sawtooth. **The output level
  matches x64sc's** (VICE parity, 2026-12-01): the output gain is per chip, 0.5 / 1.74 on the 6581 and 0.5 / 2.30 on
  the 8580 (Klive's had been 1.74x and 2.30x x64sc's), so both now measure 1.00x. Pinned tolerances (C64.md §6.4) and the 2026-12-01
  results: a low-passed pulse's brightness at FC hi 16-224 within 25% on the 6581 (-21% to +19%; Klive's own
  curve, chips differ) and 10% on the 8580 (-7% to +2%); an open triangle's level within 10% (0.0%); the 6581's
  $D418 digi within 10% (-0.4%), the 8580's too (-0.6%). The open waveforms' brightness reads 2-16% below
  x64sc's; counting only their harmonics, 3-6%: the rest is the broadband floor of x64sc's 16-bit recording (its
  default sampling is already its resampling method, `-residsamp 2`). The 3-6% is a slightly darker top end in
  Klive (its band-limiting passes to 17.6 kHz, reSID's resampler to about 19.8 kHz), left as it is. Not checked: the 6581's
  low-passed levels run 19-38% above x64sc's (the 8580's within 4%), the filter's gain that stage B's non-linear
  model is for. **Fast tests** (`test/c64-hw/sid.test.ts`): the DACs' linearity; the 8580 low-pass at -3.0 dB at
  its cutoff (FC 197, 2 kHz) and -12.4 an octave above; a low-pass damping a 4 kHz triangle 20x; the 6581 digi's
  height 0.51 for 0 <-> 15, a fifteenth of it a volume step, two thirds with 3OFF (each voice's DC); the 8580's
  digi 20x quieter; a 3.7 kHz triangle's aliases below -75 dB. The audio mixer has the voices as channels: taps of each voice's level, a
  heard mix by a second run of the path with the gains (only while a gain is not unity). Drive 8's motor and head
  sounds (`../../common/wasm/drive-sound.c`, step 7k) are added to both mixes per host sample when switched on.
  **The 6581's non-linear filter** (SID_STAGE_B.md B2; `c64SetSidFilterQuality`, 1 Accurate by default, 0 stage A's
  Linear): the filtered voices with their DC around the stages' operating point, square-law VCR integrators
  (the cutoff moves with the signal, even harmonics grow with level), saturating stages, its own cutoff curve,
  damping (the Q growing with RES, B3) and gain, BP and HP with their own gains in the mixer (B3), the VCR's
  square-law term larger at low cutoffs (B3); twelve parameters fitted to x64sc by
  `dev/scripts/sid/filter6581-fit.ts`. Against x64sc: H2 -20.0 / -12.5 dB at one / three voices (x64sc -17.5 /
  -9.1), the cutoff rising with level, band-pass, high-pass and most low-pass levels within 10%; the model's limits
  are the lowest cutoffs' level against the input level (FC hi 16: +43% at one voice, -27% at three) and RES 15
  (-19%). It costs 12.6% (5.8x real time with sound against 6.6x Linear). The user picks it, and the 6581 curve's
  bias, in Machine › SID Filter (B4; `MC_C64_SID_FILTER`, `MC_C64_SID_FILTER_BIAS`, applied live, kept by a
  power-on). They are host settings in plain statics: the C64 keeps no keyframes yet, and when it does (Phase 7)
  they, the analog state and the decimators go on the volatile list (`dev/ai/wasm-core-debug.md` T9a).
  After the author's listening (2026-12-01; SID_STAGE_B.md, "the listening refit") the parameters were refitted
  with the harmonics weighted more: the pulses' extra 2nd harmonic at high cutoffs is gone and the low-passed
  triangles' octave is closer to x64sc's; the pulse at FC hi 16 keeps a slightly metallic edge. Then the summer's
  and the mixer's input loading (reSID's facts: their gain falls with the inputs connected, silent unrouted voices
  included), one fitted parameter each: resonance 15 and three voices within 8% of x64sc, 3OFF leaving 0.78 of a
  digi (x64sc 0.745). **The 8580's filter** (VICE parity, 2026-12-01) stays linear with its own constants: reSID's
  resonance mapping from the die, 1/Q = 2^((4 - RES) / 8), and a cutoff line (57 Hz + 9.9 Hz a step) and output paths
  (LP 1.03, BP 1.14, HP 1.17) fitted to x64sc by `dev/scripts/sid/filter8580-fit.ts`: every 8580 case within 10%
  (band-pass -0.7%, high-pass -6.8%, from -13% and -20%). The 6581's Linear setting keeps stage A's filter.
  `sid-oracle.ts` pins stage B's tolerances too (SID_STAGE_B.md B5; 44 of 44 checks on 2026-12-01). **A lesson:**
  stage A tuned the 6581's cutoff curve by brightness against x64sc, whose distortion adds harmonics, and put the
  cutoff about four times too high; the mode outputs' level ratios (BP/LP, HP/LP at a known frequency) exposed it.
  Judge a filter by those as well as by brightness.
- **Keyboard**: the passive matrix, readable from either side. A line CIA1 drives low is a strong low; one it
  drives high or leaves as an input is only pulled up, and the low spreads through every chain of pressed keys
  (`c64UpdateCia1Pins`): three keys at three corners of a rectangle ghost the fourth, and a key pulls a line
  driven high low (the CIA reads a port as its own drive AND the pin). RESTORE drives /NMI with CIA2.
- **Joysticks** (`c64SetJoystick(port, bits)`, bit 0 up ... 4 fire): their switches ground CIA1's lines, port
  1's PB0-PB4 and port 2's PA0-PA4, as strong lows from outside, so they spread through pressed keys like any
  low: port 1 reads as keys, and port 2 drives the keyboard. Port 1's fire is PB4, the light-pen line. The host
  (`C64WasmV2Machine.setJoystickState`) puts the left side on port 2 unless `MC_C64_SWAP_PORTS` (Machine ›
  Input › Control Ports, applied live).
- **The POT lines** (`c64-pot.c`; SID.md §5.1): every 512 cycles the SID discharges for 256 cycles and counts
  for 256, latching each register at the count its pin crosses at, or $FF. The crossing is checked in every
  counting cycle against the ports CIA1's PA6 (port 1) and PA7 (port 2) select then, two selected ports'
  counts combining as resistances in parallel (the testprogs' SID/paddles readme). A device is the count it
  crosses at (`c64SetPotDevice`, `c64SetPot`): paddles their resistance, a 1351 its position (bits 6-1, kept in
  $40-$BF by the host); the 1351 answers only after four discharges begun with its port selected (its guide's
  "more than 1.6 ms"). The host's captured mouse drives them (`C64WasmV2Machine.mousePacket`; Machine › Input
  › Control Ports › Port n); paddle fire buttons are the joystick's left/right lines, the 1351's left button
  fire and right button up. CPU reads of POTX/POTY are counted (`c64GetPotReads`) so the host hides its
  pointer while software reads the mouse.

## The debugger (Phase 7a)

The IDE's host (`C64WasmV2Machine`, on the Commodore machines' shared `CbmMachineBase`) runs the shared debug loop (`src/emu/machines/wasmDebugLoop.ts`) on the core's
in-core loop (`c64ExecuteUntilStop`, from `z80-debug-loop.c`), its stop table and condition plan, and the shared
condition evaluator; a 6502 has no ports, so access breakpoints are memory ones (an I/O register is memory).
- **One instruction** (`c64ExecuteInstruction`) ticks until its opcode fetch is served, then until the next fetch
  is pending. The VIC-II's BA holds the CPU on a read for up to 43 cycles, and SYNC stays up while an opcode fetch
  is held: waiting for SYNC alone returned after one held cycle without running anything (a step into during a
  badline did nothing). Called mid-instruction, it finishes that instruction.
- **Frames end on cycles.** `c64ExecuteFrame` stops when the VIC starts a frame, usually inside an instruction. The
  host runs `c64ExecuteHostFrame` instead (the frame, then the instruction it ended in finished, Phase 7f) and calls
  `c64FinishInstruction` on entering the debug loop, so a pause, the debugger and a reverse-debugging position see
  whole instructions; the debug loop itself ends frames on instruction boundaries. `c64FrameCompleted` is volatile:
  it is a run's result, reset by every run, and a replay that stops at a target mid-frame leaves it as no live run
  does.
- **The access log** (`c64SetCapture`) records the CPU's data accesses only while the debugger runs (memory
  breakpoints, the CPU panel's last accesses); a plain run turns it off.
- Proof: `test/wasm/debug-loop-equivalence.test.ts` (the 6502 section: continues, step-overs and step-outs with
  conditional, hit-count, memory-read, memory-write and I/O-register breakpoints, the KERNAL's IRQ running),
  `test/c64-hw/debug-host.test.ts`, `test/wasm/wasm-shared-m6502-cpu-contract.test.ts`. Tests build the host on
  the harness's core with `test/harness/c64/machine.ts`.

### Two CPUs: drive 8's debugger (step 7g, DRIVE_1541.md D-6g5)

- **The CPU exports take an index** (`m6502-cpu-exports.c`'s indexed mode): 0 the C64's 6510, 1 drive 8's 6502
  (`c64GetCpuPc(1)`, `c64SetCpuA(0, value)`). A getter called without one reads CPU 0; a setter needs it.
- Each CPU has its own breakpoint table (`c64BreakpointFlagsPtr`, `c64DriveBreakpointFlagsPtr`) and access log
  (`c64GetAccessLogPtr(cpu)`). `c64SetDebugTarget` picks the CPU the in-core loop and `c64ExecuteInstruction` step,
  whose breakpoints and conditions the loop checks; the other CPU's breakpoints stop the machine at that CPU's
  instruction boundary, inside the target's instruction, and `c64GetStopCpu` says which CPU stopped.
- **The drive stops exactly at its boundary.** The drive runs 0-2 cycles after each host cycle
  (`drive1541Tick`); a stop between two of them leaves the second owed in the accumulator, and the next host cycle
  runs it first (`drive1541Drain`), so a stop never moves the drive against the host
  (`drive-debugger.test.ts`: a run stopped at drive breakpoints ends in the image of one that was not). Stepping the
  drive runs whole machine cycles to its next boundary. Plain runs set the drain's watch off.
- **History positions:** `c64GetPositionExact` is 1 when the 6502 recorder's position names the machine's state:
  the C64's CPU at the boundary it just reached (`c64SyncHeld` clear: not held there by a badline) and the drive
  owing nothing. A drive stop usually is not; the IDE ends the timeline there.
- Proof: `test/c64-hw/drive-debugger.test.ts` (indexed registers, drive breakpoints from a C64 run, determinism,
  drive steps, the in-core loop on the drive against single steps, the C64's breakpoint from a drive run, a drive
  memory-read breakpoint, exact positions).
- **The host** (`CbmMachineBase`, step 7g 2/3): `drive8:` breakpoints (`BreakpointInfo.cpuIndex` 1) are in their
  own `DebugSupport` store (`cpuStore(1)`), pushed to `c64DriveBreakpointFlagsPtr` as they are; the debug target's
  store gets the stop table with its candidates (`stopStore()`). After each core run the host reads
  `c64GetStopCpu`: the target's stop goes to the step policy (with the drive's PC, S, step-out address and call
  length when the drive is the target), the other CPU's to its breakpoints alone. The debug target is the host's
  and is written into the core on every debug run, so a restored image does not change it.
  `test/c64-hw/drive-debug-host.test.ts` proves it.
- **A debug run on the drive starts on the drive's boundary.** A pause ends on the C64's boundary, where the drive
  is usually inside an instruction with its PC already past the operands (`c64GetCpuAtFetch(1)` 0). The host's
  run entry finishes that instruction (`c64ExecuteInstruction` with the drive as the target), as
  `c64FinishInstruction` does for the C64; otherwise a drive breakpoint at that PC "stopped" at once and a step
  only finished the instruction in flight (`test/c64-hw/drive-step-controller.test.ts`).

## Execution history and the access profile (Phase 7f)

- **History**: `m6502-history.c` with 65,536 records, the C64's CPU only (drive 8's records come with its
  debugger, step 7g); a record's context is the CPU's read map, one `C64_MAP_*` per 4K page
  (`src/common/history/contexts/c64Context.ts` names the partition an address read). A position's phase is 1
  inside an instruction; `c64ExecuteHostFrame` and the debug loop stop at an armed target on an instruction
  boundary.
- **Profile**: `z80-profile.c` with the 6502 macros, as the bare machine's: `c64ProfileBefore`/`After` are out of
  line, so the cycle pays one load and branch while profiling is off (measured: no difference in the benchmark).
  The profile's physical space is RAM 00000h, BASIC 10000h, KERNAL 12000h, character ROM 14000h, colour RAM
  15000h (`src/common/profile/layouts/c64.ts`); I/O registers are not counted. Time is in CPU cycles.
- The partitions (RAM 0, BASIC 1, KERNAL 2, character ROM 3, colour RAM 4) are one module,
  `src/common/commodore/c64Partitions.ts`.
- **Reverse debugging**: the timeline (`reverse/Timeline.ts`) runs `c64ExecuteHostFrame`, so its frames end on
  instruction boundaries, and reads positions through `m6502HistoryExports`. Every export has a class in
  `exportContract.ts` (`c64`); the host's direct writes into the core (RAM edits, the typed keyboard buffer, a
  disk's tracks) go through `writeCoreBytes`, and `CbmDisks` calls the runtime's exports at each call, so the
  journal sees both. After a replay the host pushes the control ports' switches and pot counts again, never the
  device (`c64SetPotDevice` restarts the POT lines' sync).
- Proof: `test/c64-hw/history-profile.test.ts`; `c64` in `test/wasm/reverse/` (export contract, journal-replay
  determinism) and in `test/emu/reverse-cores-controller.test.ts`, `debug-recording-cores.test.ts`.

## Speed

`npm run benchmark:c64-wasm` on 2026-12-21 (one thread, Node, an Apple-silicon Mac, best run): **10.0x real time in
the gate's workload** (eight sprites, three filtered voices, 44.1 kHz sound, drive 8 attached: 2.00 ms a PAL frame),
12.8x without sound; READY 10.1x with sound, 13.1x without. The gate is 10x (COMMODORE_PLAN.md §4.1), so there is no
margin: a second run gave 9.9x. M1 shipped at 6.0x. Run-to-run noise is about 3%, so measure alone and compare two builds side by side.

What took it from 6.0x to 10.0x, all exact (the same pixels, sound samples and state):

- **Settled halves in words** (`vic2RenderSettledHalf`): while the mode stages are settled, no write is pending and no
  border edge falls in the half-cycle, its four pixels are made at once, sprites and collisions included.
- **The SID in batches** (`C64_SID_LAZY`, `c64SidSync`; `sidRunChunk`, `c64AudioChunk`): like drive 8, its cycles are owed
  (`Sid.owed`) under the same condition (`c64DriveLazy`) and run before anything can see them: a CPU access or a peek
  at $D400-$D7FF, a frame's end, a run's return. A batch runs voice by voice, and an envelope between two steps only
  moves its rate counter. Its buffers are volatile statics (`c64SidChunk`): on
  the C stack their stale bytes would land in state files. With a write in the pipeline, TEST, sync or ring modulation it goes cycle by cycle. **A new
  reader of the SID or its sound needs `c64SidSync` first**, and a new run export needs `c64RunSync` at its end.
- **Timers that only count** (`ciaTimerCounting`, `via6522OnlyCounts`; `CIA_FAST`, `VIA_FAST`).
- **The drive's settled lines** (`DRIVE1541_FAST`): inside a drain, the VIAs' inputs and the head's controls are worked
  out again only after something that can change them.
- **The plain frame's own loop** (`c64CycleUnwatched`): with nothing watching, the tick is compiled without the
  drive's and the profile's checks.

Each switch at 0 builds the reference. `fast-paths.test.ts` compares both cores' pixels, RAM, sound samples, chips and
drive every frame, with random programs on every chip and both SIDs; `drive-lazy.test.ts` does it for the drive, with
random programs on its VIAs. What is left is spread thin: the tick itself about 27%, the SID and its sound 26%, the two
CPUs 11%, the VIC-II's settled halves 10%. Unrolling the decimator's FIR would change its rounding, so it was not done.

The history, from the first measurements on:

`npm run benchmark:c64-wasm` (2026-12-01, one thread, Node, an Apple-silicon Mac, best of three): READY prompt 7.9x
real time without sound, 6.1x with 44.1 kHz sound; eight sprites and three filtered voices 6.6x / 5.3x. M1's gate
is 10x with sound (the author's decision; COMMODORE_PLAN.md §4.1), the 1541 attached from Phase 6: 5.3x today. A
profile with inlining off (attribution only) puts the VIC-II's pixel rendering at about 42% of the time, the
rest of the VIC-II about 12%, the SID about 19% (half of it the analog path), the CIAs about 10%, the 6510 about
7%; compiler flags (SIMD, -O2, bulk memory) change nothing measurable.

**The VIC-II's fast paths** (`vic2.c`, `VIC2_FAST`; 2026-12-01) skip work that provably changes nothing: the mode
stages when every staged value equals its register's and nothing is armed (checked once a half-cycle: the CPU
writes between the halves), and a half under the main border with no comparator X in it, no sprite shifting and no
write to look at, where every pixel is the border colour and the sequencer only steps and loads. `VIC2_FAST=0`
builds the reference core; `test/c64-hw/fast-paths.test.ts` runs both on the 6569 and the 8565 (the boot, the
demo effects, a stress program moving every mode bit mid-line with sprites on) and requires identical pixels every
frame and identical RAM; it was seen to fail on a deliberately broken fast path. The testprog suites are unchanged
(VIC-II 250, CIA 164 + 24).

**The CIA's fast paths** (`cia6526.c`, `CIA_FAST`): with nothing in the interrupt delay line and no new flag, a
delay-line cycle only moves its clock, so the catch-up sets it; a stopped timer whose stages hold only the phi2
source and settled one-shot bits maps them to themselves and moves no counter, so its step is skipped. The same
differential test covers them (the reference has `CIA_FAST=0`), with a CIA stress program that starts, stops,
one-shots and force-loads both timers with their interrupts enabled and stores what it reads; it caught a
deliberately broken idle check at once. The CIA, VIC-II and Lorenz suites are unchanged, the VIC-II's pinned
failures included.

With both: READY 12.6x without sound, 8.8x with; eight sprites and three filtered voices 9.4x / 7.1x (M1's gate:
7.1x). Measured by switching parts off in the gate's workload, the SID costs about 31% (its analog path 16%, its
digital part 15%, the decimator 1%, the POT lines nothing measurable); its exact shortcuts are worth a few percent
at most. The VIC-II's per-cycle logic and the 6510's tick are lean bookkeeping without a wholesale skip.

**The SID's analog path at half rate** (the plan's D-B5 fallback, the author's decision of 2026-12-01;
`SID_ANALOG_STEP`, 2): the voices are mixed every cycle, the filter, volume and output stage run every second
cycle on the pair's average, with their coefficients for half the clock, the result held for the decimator. Not
exact: against full rate the 8580 differs by -40 to -71 dB and open waveforms by -29 to -39 dB (mostly the hold's
phase), but the 6581's non-linear filter, fitted at full rate, moved seven `sid-oracle.ts` cases out of their
tolerances, so it was refitted at half rate (`filter6581-fit.ts`, which runs the step as the core does: error
63.8, against 63.9 at full rate); every oracle check passes again on both chips. Gain: about 2-4% (M1's gate 7.1x
-> 7.2-7.4x, within the run-to-run noise of about 3%). With everything: READY 12.2-12.6x without sound, 9.1-9.2x
with; busy 9.1-9.4x / 7.2-7.4x.

**Drive 8's lazy drain** (`../../common/wasm/drive8-host.h` `DriveSync`, `C64_DRIVE_LAZY`; Phase 8e, 2026-12-05): while nothing watches the
drive (no debugger target or step on it, no capture, no drive sounds) its cycles are owed, not run, and drained in one
go before the host reads or drives CIA2's port A or its direction, at a reset, and before every run returns. Its
`accumulator` is 64 bits for that (a frame owes about 3.5e11 units). `C64_DRIVE_LAZY=0` builds the reference;
`test/c64-hw/drive-lazy.test.ts` runs both (idle, a directory load, the error channel, a program hammering $DD00) and
requires the same C64 RAM, pixels, drive RAM, drive CPU, VIAs and drive clock every frame; it fails at once when the
port-A read sync is removed. Gain: about 7% (busy with sound 3.48 -> 3.25 ms/frame in one A/B run). An exact *idle
skip* for the drive's DOS loop was tried and dropped: with the motor off the read logic still clocks noise in (a bit
every 50-60 drive cycles), so VIA2's port A, its latch and the CA1 flag never repeat and the head always has an
event within one turn of the loop; the snapshot and compare cost more than they saved. Skipping it would need the
head and VIA2's inputs replayed in closed form across the skip. Detaching the drive altogether gives the ceiling:
about 7.0x busy with sound against 6.0x with the lazy drive (2026-12-05, a loaded machine: run-to-run noise is
larger than the 3% above).

The register-write pipeline costs nothing without a write:
the render body is compiled twice, and only a write's group runs the version with the apply points.

## VICE testprogs (Phase 4d)

`npm run cbm-tests:fetch -- vice` fetches VICE's testprogs (`VICII/`, the testbench's x64sc test list and
results) into `.local/commodore/vice-testprogs/`; `test/harness/c64/viceTestprogs.ts` runs an entry as the
testbench does (the debug cartridge at $D7FF, `c64SetDebugCart`/`c64RunUntilExit`; screenshots compared
with the reference through VICE's pepto palettes), and
`npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/runViceTestprogs.ts [VICII/] [filter]` writes a
report (`DUMP=1` adds pictures). The pass list is `vicii-testprogs-pass.txt`, pinned by the archived
`test/c64-hw/vice-testprogs.test.ts` (`npm run test:archive`; a sample, `smoke-testprogs.txt`, runs in the slow tier); it only grows. The entries that fail are pinned too, each with its exact
result (`vicii-testprogs-known.txt`: the differing pixel count and the first difference, or the exit code), so a
failing picture that moves either way, or a failure that starts passing, fails the test until it is reviewed;
after the review, `PIN=1` on the runner rewrites the list (and a new pass goes to the pass list).

| 2026-11-29 | entries | pass | fail | no reference | skipped (interactive, analyzer, images) |
|---|---|---|---|---|---|
| Klive | 361 | 250 | 39 | 27 | 45 |
| x64sc r45942 (the target) | 361 | 243 | 45 errors | 27 | |

The 27 without a reference are the 6567R56A's (`[vicii-ntscold]`). Since 2026-12-05 they are compared with x64sc
3.9's own pictures, recorded as an oracle and checked by eye (`test/c64-hw/x64sc-references/`): all 27 match and
are on the pass list (277 pass, 0 without a reference).

| `CIA/`, 2026-11-30 | entries | pass | fail | skipped |
|---|---|---|---|---|
| Klive | 192 | 164 + 24 expected errors (`cia-testprogs-pass.txt`) | 0 | 4 |
| x64sc r45942 | 192 | 142 result lines, all ok (one line per program for most old/new pairs) | | |

| `SID/`, 2026-12-02 | entries | pass | fail | skipped (analyzer, interactive, images) |
|---|---|---|---|---|
| Klive | 191 | 147 (`sid-testprogs-pass.txt`) | 22 (pinned, `sid-testprogs-known.txt`) | 22 |
| x64sc r45942 (reSID) | 191 | 147 | 22 | |

**VICE parity** (2026-12-01): on every entry Klive runs, it passes exactly what x64sc passes. x64sc's 147 lines are
145 unique programs (two run twice); Klive passes all 145: the last two, `resid-test/boundary` and `envsample`,
VERIFY their data against a mounted D64 (the `mountd64:` option) and pass since the 1541 reads disks (Phase 6, step
6d; DRIVE_1541.md §8). The last 10 gaps combined noise with other waveforms; reSID's rules, read for facts
only (D1) and written as Klive's own in `sid.c`, closed them: noise + pulse loses more bits (on the 6581 nothing
below $F00 and a bit needs the two below it, on the 8580 a bit needs the one below it below $FC0, else $FC0); the
writeback stops while TEST is set and in the cycle before a shift completes; at TEST's fall the old combination's
output is written back before the shift only when it combined noise with others, never from noise + pulse but on
the 8580 to $9 or $E, and on the 6581 not when triangle and sawtooth swap; the 6581's sawtooth clears the
accumulator's MSB through noise combinations too. The cost, the author's decision for parity: two 6581 entries
that real chips pass and x64sc fails (noise_writeback_check 8_to_C_old, C_to_C_old) left the pass list. With the
writeback switched off for $C on the 6581, or fed the bits before the noise + pulse loss, they pass but wf12nsr
fails: on the real chip $C wrote nothing back in their 6-cycle window (frequency 0) yet cleared the register in
wf12nsr's (frequency $FFFF), and no rule found fits both.

| Lorenz-2.15 (`general/Lorenz-2.15/src/`), 2026-12-01 | entries | pass | fail |
|---|---|---|---|
| Klive | 314 | 314 (`lorenz-testprogs-pass.txt`) | 0 |
| x64sc r45942 | 314 | 314 | |

Lorenz's suite (the CPU, the CIAs, the 6510's port) runs through the same driver; three failed until the port's
pins were wired as on the board (the core's model, "The 6510's port").

Entry by entry against x64sc's results: every entry x64sc passes passes here too (184), none only on
Klive; cia-sdr-icr's test2 variant (4, passing) has no x64sc result line. The 4 skipped need a disk drive
(1581's ciaflag) or a person (ciaports, ghosting, Transactor's ciatest64).

The CIA tests run on the model their `cia-old`/`cia-new` option names (the old without one). The test list
marks 24 of them `expect:error` (cia-sdr-icr's 4485 variants, written for the old CIAs with that date code
only): they fail as on x64sc, which its results count as ok, and the driver reports them as "xfail". The
VICE-based timer, ICR and shift register model (2026-11-30) replaced a model fitted test by test, which had
needed latch-1 exceptions and still missed ciavarious, dd0dtest and cia-sdr-load (the irqdelay folder also
needed a 6502 fix: an NMI edge in a same-page taken branch's last cycle was shifted out and lost: dd0drw).
TOD's hzsync3 and hzsync6 are marked "not 100% stable - rerun on failure" in the test list: their result
depends on the power line's phase against the program (hzsync6 fails 5-7 of its 256 passes, 5 allowed), and
the driver reruns such an entry up to three times at another phase, as the testbench does.

The driver picks the chip as x64sc's testbench does: `-pal`/`-ntsc` give the 6569/6567R8 (compared with
the plain reference), `vicii-new` the 8565/8562 (compared with `<program>-8565.png`/`-8562.png`). The
alignment follows the reference's size (272 lines PAL, 247 NTSC), not its palette: some NTSC references use
the PAL palette, and aligning them as PAL put 42 correct NTSC pictures 12 lines off.

**Every entry x64sc passes passes here too**; Klive also passes 7 that x64sc fails (fetchsplit,
rmwtest_ntsc, bug2135, two spritesplit entries on the 8565, and vicii_reg_timing-a5/-ff on the 6569). Of the
entries both fail, x64sc 3.9 (run locally, `.local/c64-wip/x64cmp.ts`, 2026-11-30) draws all but five as
Klive does, pixel for pixel; the five are where the invalid modes' black was measured (above): modesplit on
the 6569 (300 pixels off the reference, x64sc 348) and the 8565 (100, x64sc 124), videomode1 and
videomode-z on the 6569 (1, x64sc 2) and videomode-w on the 6569 (80, x64sc 79). The count
went from 129 to 141 with the CIA's run/stop pipeline (above all the three-cycle pause of a force load
into a running timer), to 183 with the reference alignment (the NTSC builds that looked 2-3 cycles early
were compared 12 lines off), to 205 with the VIC-II fixes of the sprite display check, the vertical border
in cycle 1, DMA delay and the sprite X comparator, and to 211 with the CIA's force-loading start and its
interrupt timing (colorfetchbug and bascan synchronise on the timers), to 214 with the VIC's internal
bus ($FF) for an s-access while AEC is still high (spriteenable2), and to 216 with the sprite fetch cycles
latching without DMA and the display check reaching the X comparator from cycle 59 (sb_sprite_fetch,
spriterestart), and to 221 with the sprite buffer apart from the shift register and the sprites' fetch gap
(spritegap2/3, spritex's testsuite on all three chips), and to 226 with the Y-expansion toggle sampling MxYE
at the end of cycle 55 (spritecrunch2-25..29), and to 227 with the bottom border compared in every cycle
(vborder2-36), and to 229 with a sprite stopped by its own fetch gap (spritescan, demusinterruptus), and to 231 with the light pen latched in the cycle after its edge
(lp-trigger/test2new, split-tests/lightpen), and to 237 with the graphics sequencer's mode stages from VICE's
draw cycle (videomode on the 8565), and to 244 with the sprites' pixel register and MxMC update from VICE's
(spritesplit), and to 246 with the 6569's g-access holding BMM a cycle and its "fetch magic" (videomode2,
videomode-z_ntsc), and to 248 with a load of 0 after the last g-access (vicii_reg_timing), and to 250 with the invalid modes'
black measured on the 6569 (vicii_reg_timing-a5/-ff). VICE 3.9 is
installed on the author's Mac as the oracle (C64.md §9). Its SDL2 build crashes about 2.5 emulated seconds
in when its log does not go to a terminal (strlen(NULL) in the logger), so it runs under `script`, which
gives it one, with `SDL_VIDEODRIVER=dummy SDL_RENDER_DRIVER=software`, `-autostartprgmode 1` and without
`-console` (which breaks `-exitscreenshot`).

## Demo effects (Phase 4, 2026-12-01)

`test/c64-hw/effects/*.k6502.asm` are Klive's own programs, in Klive's 6502 assembler, for the effects
C64.md §4 names: open top/bottom borders, open side borders (badlines included), FLD, linecrunch, VSP, FLI
(eight matrices, a forced badline on every line from 52 to 247, the FLI bug), sprite stretching and sprite
multiplexing (24 sprites). `common.k6502.asm` has the BASIC line, cycle-exact delays and a stable raster
(`Sync`: from any phase it leaves in cycle 58 of line 250). `test/harness/c64/demoEffects.ts` assembles a
program into a PRG, autostarts it and runs it to its debug-cartridge exit; the same PRG runs in x64sc with
`-debugcart -exitscreenshot`. All eight draw exactly as x64sc 3.9 does on the 6569 and the 8565; the pictures
were checked by eye and are pinned by hash in `test/c64-hw/demo-effects.test.ts` (fast tier).
`C64_EFFECTS_PNG=<dir>` writes them. Klive's assembler divides in real numbers, so cycle arithmetic in the
programs uses `int()`.

## Constants (C64.md §10)

| Constant | Value | Why |
|---|---|---|
| RAM power-on pattern | 64-byte blocks of $00/$FF | the most often reported real pattern (C64_SYSTEM.md §2.7); Q3 settles it |
| Colour RAM high nibble on read | the VIC's last phi1 byte | Q4's default |
| CIA timers, ICR, shift register | VICE's pipelines (the CIA bullet above) | every `CIA/` testprog x64sc passes but hzsync6 |
| CIA model | old 6526 by default | the testbench's `-pal` machine; `c64SetCiaModel` picks the 6526A |
| ANE / LXA magic | $EF / $EE | CPU_6502_FAMILY.md §6.3 |
| Power line | 50 Hz | a PAL machine |
| Y-expansion toggle | MxYE as it is at the end of cycle 55, applied before cycle 56's DMA check | spritecrunch2-25..29 (a write in 55 counts, in 56 not); Bauer's rule 2 says phi1 of 55, VICE phi2 of 56 (C64_VIC_II.md §4.1) |
| MCBASE update | phi1 of cycle 16 (MCBASE <- MC where the flip-flop is set) | Bauer's rules 7-8 in one step: MC is MCBASE + 3 there, or the crunched value |
| Crunch value | `((MC \| MCBASE) & $15) \| ((MC & MCBASE) & $2A)` | Åkesson (C64_VIC_II.md §4.2) |
| Collision latch on read | cleared at once | VICE clears in the next phi1 (§4.3); the collision testprogs decide |
| s-access before AEC is low | the VIC's internal bus: $FF, or the byte of a VIC register the CPU reads or writes then | sb_sprite_fetch's readme, spriteenable2 (VIC-II §2.1 had VICE's CPU bus byte) |
| Prefetch colour | the low nibble of the CPU's data bus in that phi2 | Bauer; VICE takes the byte at the PC, the same byte in the FLI case (§13 D9, OQ9) |
| Light-pen X | the X of the cycle after the edge / 2 (cycle 20 gives $1E), one less on HMOS | Bauer's measurement; lp-trigger test2/test2new, split-tests/lightpen's dumps of five chips |
| Light-pen re-arm | cycle 2 of line 0, re-triggering there while held low with X $D1 (63-cycle lines) or $D5 | VICE's model (§13 D5); split-tests/lightpen's dumps; Bauer re-arms in the vertical blank; the 64-cycle chip's value is not settled |
| Colour, mode and sprite-latch apply points | as above | VICE's model as recorded in C64_VIC_II.md §1.4, §3.7 (Q6) |
| Clocks | PAL 985,249 Hz, NTSC 1,022,727 Hz, PAL-N 1,023,445 Hz | C64_VIC_II.md §1.2 (Q8) |

## Not yet modelled (Phase 4d-5)

In the VIC-II: what the testprogs still fail (above; the demo effects all draw as x64sc does), the sprite multicolour flip-flop's update pixel (7
NMOS, 6 HMOS: the pair simply follows the shift here), the 6569's "fetch magic" when BMM switches to the
character ROM, the C128's VIC-IIe. Then the CIAs' exact timer pipeline, old/new interrupt delays and serial
register, the SID's analog part (stage A/B; the digital part is in, above),
NTSC timing in the host. The ROMs are uploaded by the host into `c64BasicPtr()`, `c64KernalPtr()`,
`c64ChargenPtr()`.
