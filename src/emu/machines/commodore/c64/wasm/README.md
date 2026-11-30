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
  interrupts, also under the border. The shifter clocks every pixel (every other one with X expansion); a
  multicolour flip-flop toggles with each clock in either mode and latches the next pair when it returns
  to 0; MxMC is sampled at group pixel 7 (NMOS) or 6 (HMOS), MxXE and MxDP at 6 (the testprogs'
  spritesplit). A sprite's sequencer is armed by the line fetched while its display is
  on and started by the next X match. The X comparator sees the display check of cycle 58 from cycle 59
  (X $164): a display switched on there shows from X $164 in the Y line itself, with whatever the sprite's
  fetch cycles latched at that line's start, and switched off there still shows the 21st line up to X $163
  (Bauer's threshold; sb_sprite_fetch). Without DMA the fetch cycles still latch what the VIC's data lines
  see, without counting MC: its internal bus in phi2 (below), the idle byte at $3FFF in phi1. The fetches
  fill a 24-bit buffer that the X match loads into the shift register, so a sprite still shifting while its
  next line is fetched keeps both (spritex's "reuse of sprites after fetch"); a phi2 byte lands at the end of
  phi2, after that cycle's pixels 4-7. A sprite's own fetch cycles blank it, from pixel 7 of its p-access
  cycle to pixel 2 of the cycle after its s-access, and lose an X match there (spritegap: sprite 0 shows
  nothing at X $163-$16E, sprite 1 at $173-$17E; fitted to the real machines' collision dumps). A sprite
  still shifting when the gap begins holds its last pixel through it and stops at its end, losing the pixels
  after it (spritescan: a sprite at X $158-$162 is cut short, one at $162 repeats a pixel; demusinterruptus).
- **The pixel output** (settled by the VICE testprogs, Phase 4d): a cycle starting at X outputs the pixels
  of X - 8 .. X - 1, 12 pixels behind the X counter (Bauer's "delay of 12 pixels", `VIC2_PIXEL_DELAY`), in
  the coordinate the border comparators, sprite X and XSCROLL use. So the right border's comparison falls in
  cycle 56 (CSEL=0, X 335) or 57 (CSEL=1, X 344), and the left in 17 or 18, as the side-border tricks
  need; the first g-access (cycle 16, X 20) shows at X 24-31. Pixels 0-3 are output in phi1 and 4-7 in
  phi2, after the CPU's access, so a register write reaches the group of 8 pixels from pixel 4 of its own
  cycle to pixel 3 of the next (the colour and sprite splits). In that group (C64_VIC_II.md §3.7): colours
  from group pixel 1 (NMOS) or with the grey dot, colour $F, at 0 (HMOS); $D011's ECM/BMM rising at 4 and
  falling at 6 (NMOS) or whole at 0 (HMOS); MCM, XSCROLL, CSEL, RSEL and DEN at 4; $D01B/$D01D at 6. HMOS
  chips fetch with the previous cycle's $D011/$D018.
- **The graphics sequencer's loads** (Phase 4d): a g-access's byte and c-data reach the shift register
  through a two-cycle pipeline and load at the XSCROLL match in their 8-pixel window, once (a second match
  after an XSCROLL write finds nothing); cycles without a g-access give nothing to load, so the shift
  register runs on, empty, with the last c-data (an opened side border shows the last character's 0-bit
  colour, into the next line's left border). Under the vertical border nothing loads, and the sequencer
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
  `MC_C64_PAL_BLEND` (Machine › PAL Colour Blending) a PAL delay line averages each pixel's chroma with the
  pixel above it; Hanover bars (the odd lines' phase error) are not modelled.
- **The chips** (`c64Init`'s ids): 0 6569 (PAL), 1 6567R8 (NTSC), 2 6567R56A (old NTSC), 3 8565 (PAL HMOS),
  4 8562 (NTSC HMOS), 5 6569R1 (the first PAL revision), 6 6572 (PAL-N). Each has its cycle table, line
  count, clock (the TODs' mains is 60 Hz on NTSC) and flags (`hmos`, `oldLightPen`, `oldLuma`).
  The frame buffer holds one colour index per pixel for every cycle of every line (504 x 312 on PAL); the
  host crops the TV window and maps the palette.
- **CIA**: ports with DDRs, both timers (phi2, TA underflows; CNT never edges), one-shot, force load, the
  counter of 0 (reloading and underflowing in one count, a start at 0 underflowing before a force load, a
  stop's last count resting at 0, a one-shot force load ended by a due underflow: CIA/reload0), the
  ICR (the old 6526's timer B bug: an ICR read in the cycle timer B's flag rises loses it, though its /IRQ
  still comes, ciavarious/cia3, cia3a, cia-timer; on the old 6526 a read in the cycle after a timer's flag
  cancels its coming /IRQ, and bit 7 shows a timer's /IRQ asserting in the read's own cycle above latch 1,
  cia-timer; a mask cleared while /IRQ is on its way leaves it asserted until the next read, cia-icr-test2;
  only an enabled flag schedules /IRQ, so a masked flag raised while an enabled one waits for its delay
  makes no extra NMI pulse), timer B counting timer A's underflows (a cycle after each, and at 0 showing its
  latch already in that cycle; in the underflow's own cycle when timer A's latch is 1; a start that
  force-loads takes its extra cycle above latch 0 in this mode: CIA-AcountsB's dumps of both models,
  ciavarious/cia7 and cia14), the timers' PB6/PB7 outputs (CRx bit 1, whatever the DDR says: a toggle set
  high by a start and flipped by each underflow, or a one-cycle pulse; ciavarious/cia10-13, pb6pb7), the
  TOD clock fed by a 50 Hz power line. TOD (CIA/tod's readme and tests):
  its digits are binary counters that carry by comparing values (a digit at 9 carries, any other value
  counts on within its bits, $59 carries seconds and minutes on, hours go 11 -> 12 flipping AM/PM and 12 -> 1), writing 12 to the
  hours flips AM/PM, the clock does not run after a reset until tenths is written, only a restart of a
  stopped clock resets the 50/60 Hz divider, the divider is compared only on a power-line tick (and wraps
  at 6), and the alarm comparator compares all the time, so a write that makes the time equal to the alarm
  raises the flag. The old 6526 and the new 6526A (`c64SetCiaModel`; the
  machine defaults to the old). A counter never reads 0: from 1 it shows the latch at once and holds it
  for the underflow cycle (period latch + 1), on both timers when they count phi2; timer B counting A's
  underflows still shows 0 for a count (showing the latch there loses ciavarious/cia7). A timer's flag
  shows in the ICR in the cycle the counter reloads; /IRQ (/NMI on CIA2) follows one cycle later on the
  6526A, whose ICR bit 7 shows with the flag, and two on the old 6526. Other sources' flags assert it at
  once (6526A) or a cycle later (6526). An ICR read in between clears the flags but not the coming /IRQ,
  which is then a one-cycle pulse that CIA2's edge-triggered NMI still catches. The CPU sees the lines as
  the chips drive them. Both timers share one run/stop pipeline: a start counts from the second cycle after
  its write, from the third when the same write force-loads a latch above 1; a stop lets two more counts
  through; a force load wins over those counts; and a force load into a running timer pauses it for three
  cycles (best of 1-4; spritecrunch2 and other raster syncs force-load the timer the KERNAL left running).
  A timer stopped on its pending underflow and restarted with a force load raises that flag again, without
  counting the underflow or losing a cycle; a write to the latch's high byte into the stopped counter
  clears the pending underflow. These were fitted together: VICE's bascan dump, ciavarious/cia2, irqdelay
  and timer_test1_new need the force-loading start's extra cycle, and the RESTORE-disabling trick in many
  test programs (CIA2 started from 1 to fire an NMI two instructions later) needs the CPU to see the line
  without a delay. The serial shift register's output mode: a written byte waits for a timer A underflow
  to load; the SDR flag rises 3 cycles after the 15th underflow counted from that one (4 at latch 1, 6 at
  latch 2, as the test's own model has it), and a byte waiting follows on. An internal level, set and cleared a few cycles after alternate underflows and
  clocked with timer A (frozen while it is stopped, gone after a long stop), raises the SDR flag at once
  when a byte is written while it is high; at latch 0 the register does not run and a written byte raises
  the flag. All of it is fitted to the CIA/timerbasics dumps and the cia-sdr-icr references, which a
  model inside that test generates from real machines' behaviour (`cia6526.c` has the constants).
- **Keyboard**: the passive matrix, readable from either side. RESTORE drives /NMI with CIA2.

## Speed

About 16x real time on PAL at the READY prompt (one thread, Node, an Apple-silicon Mac; 2026-11-29; 19x
before the pixels were drawn in two halves). The register-write pipeline costs nothing without a write:
the render body is compiled twice, and only a write's group runs the version with the apply points.

## VICE testprogs (Phase 4d)

`npm run cbm-tests:fetch -- vice` fetches VICE's testprogs (`VICII/`, the testbench's x64sc test list and
results) into `.local/commodore/vice-testprogs/`; `test/harness/c64/viceTestprogs.ts` runs an entry as the
testbench does (the debug cartridge at $D7FF, `c64SetDebugCart`/`c64RunUntilExit`; screenshots compared
with the reference through VICE's pepto palettes), and
`npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/runViceTestprogs.ts [VICII/] [filter]` writes a
report (`DUMP=1` adds pictures). The pass list is `vicii-testprogs-pass.txt`, pinned by the slow-tier
`test/c64-hw/vice-testprogs.test.ts`; it only grows.

| 2026-11-29 | entries | pass | fail | no reference | skipped (interactive, analyzer, images) |
|---|---|---|---|---|---|
| Klive | 361 | 231 | 58 | 27 | 45 |
| x64sc r45942 (the target) | 361 | 243 | 45 errors | 27 | |

| `CIA/`, 2026-11-30 | entries | pass | fail | skipped |
|---|---|---|---|---|
| Klive | 192 | 150 + 24 expected errors (`cia-testprogs-pass.txt`) | 14 | 4 |
| x64sc r45942 | 192 | 142 result lines, all ok (one line per program for most old/new pairs) | | |

Entry by entry against x64sc's results: 174 pass on both, 10 only on x64sc (ciavarious 4, 4new, 6, 8, 8new, 9,
dd0dtest old and new, cia-sdr-load, hzsync6), none only on Klive; cia-sdr-icr's test2 variant (4) has no x64sc
result line.

The CIA tests run on the model their `cia-old`/`cia-new` option names (the old without one). The test list
marks 24 of them `expect:error` (cia-sdr-icr's 4485 variants, written for the old CIAs with that date code
only): they fail as on x64sc, which its results count as ok, and the driver reports them as "xfail". irqdelay,
timerbasics and cia-sdr-icr's single tests and latch sweeps pass whole (the irqdelay folder also needed a
6502 fix: an NMI edge in a same-page taken branch's last cycle was shifted out and lost: dd0drw). Open
there (14 failures; latch 1's timing is open: the timers carry three fitted latch-1 exceptions - the
force-loading start's cycle, timer B's undelayed count of timer A, the PB pulse - and the ICR's bit 7 rule
skips latch 1, which suggests our reload/underflow phase at latch 1 is a cycle off; reload0b's stop resting at
0 then reads ciavarious/cia4's tests 0 and 6 wrong, and an x64sc run of a latch-1 probe would settle it): ciavarious (Andre Fachat's timer and flag tests, 6; cia8's timer B flag, counting
timer A above latch 1, shows a read early on the real chip), 7 more of shiftregister
(cia-sdr-icr's test2 variant, which reads the ICR after the stop that also turns the register to input: its
first sample after each latch change differs; cia-sdr-load), dd0dtest, and TOD's hzsync6, which VICE marks not 100%
stable (7 failed passes where 5 are allowed, the phase of the power line against the frames deciding).

The driver picks the chip as x64sc's testbench does: `-pal`/`-ntsc` give the 6569/6567R8 (compared with
the plain reference), `vicii-new` the 8565/8562 (compared with `<program>-8565.png`/`-8562.png`). The
alignment follows the reference's size (272 lines PAL, 247 NTSC), not its palette: some NTSC references use
the PAL palette, and aligning them as PAL put 42 correct NTSC pictures 12 lines off.

What is open: **15 entries x64sc passes and Klive does not** (videomode 8, whose references the readme calls
hand-crafted and temperature-dependent; spritesplit 5 (hires/multicolour switches
mid-sprite: how the pairs line up), and 2 in smaller groups). The count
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
(lp-trigger/test2new, split-tests/lightpen). VICE 3.9
is installed on the
author's Mac as the oracle (C64.md §9) but does not start from the sandboxed shell the work ran in.

## Constants (C64.md §10)

| Constant | Value | Why |
|---|---|---|
| RAM power-on pattern | 64-byte blocks of $00/$FF | the most often reported real pattern (C64_SYSTEM.md §2.7); Q3 settles it |
| Colour RAM high nibble on read | the VIC's last phi1 byte | Q4's default |
| CIA start delay | 2 cycles, 3 when the write also force-loads a latch above 1 | bascan's dump, ciavarious/cia2, timer_test1_new; latch 1 keeps 2 (ciavarious/cia7) |
| CIA counts after a stop | 2 (none with a force load) | timer_test1's dumps and cia-sdr-icr's references together |
| CIA /IRQ after a timer's flag | 2 cycles (6526), 1 (6526A, ICR bit 7 at once); the CPU sees the line at once | irqdelay, irqdelay2, timerbasics; the RESTORE-disabling NMI trick |
| SDR flag | 3 cycles after the 15th underflow (4 at latch 1, 6 at latch 2) | cia-sdr-icr's references, every latch 0-127 |
| SDR internal level | 2 cycles behind the test model's events (5 at latch 2); frozen with timer A; gone after 10,000 stopped cycles | the references; the decay is provisional (between a test's ~100 cycles and a latch sweep's checks) |
| CIA force load into a running timer | 3 cycles without a count | best of 1-4 on the `VICII/` testprogs (2: 134, 3: 138, 4: 129 passes, before timer B shared the pipeline; 1 makes spritecrunch2 later still) |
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

In the VIC-II: what the testprogs still fail (above), the sprite multicolour flip-flop's update pixel (7
NMOS, 6 HMOS: the pair simply follows the shift here), the 6569's "fetch magic" when BMM switches to the
character ROM, the C128's VIC-IIe. Then the CIAs' exact timer pipeline, old/new interrupt delays and serial
register, the SID (its registers are stored; reads return an idle SID's values), joysticks, paddles,
NTSC timing in the host. The ROMs are uploaded by the host into `c64BasicPtr()`, `c64KernalPtr()`,
`c64ChargenPtr()`.
