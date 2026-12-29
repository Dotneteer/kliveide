# The VIC-20 Core

One C/WASM core for the VIC-20 and the VIC-1001 (`dev/plans/commodore/VIC20.md`, milestone M2), built by
`npm run build:vic20-wasm` into `dist/vic20.wasm`. Klive's own code, written from the research pack
`dev/research/commodore/VIC20.md` (VIC20 §n in the comments). Read `../../common/wasm/README.md` for the shared parts.

**State: step 9l.** It boots every KERNAL to READY in every RAM configuration, its picture is exact to the dot, and it has its sound, its
control port, drive 8, the Datasette and cartridges, and the debugger's shared parts are proved on it. The IDE runs, debugs and exports projects for it
and shows its chips. What is left is ca65 and the release (the plan's §8).

| File | What |
|---|---|
| `vic20/vic20.c` | the translation unit: the master tick, the CPU's bus, the frame loop, the exports, the debugger's shared parts |
| `vic20/vic6561.c` | the VIC 6560/6561: the beam, the fetches, the dots, the light pen |
| `vic20/vic20-memory.c` | the RAM blocks, the ROMs, the cartridge, colour RAM, what the VIC sees |
| `vic20/vic20-input.c` | the keyboard matrix, RESTORE, the VIAs' pins, the control port: joystick, paddles, the light pen |
| `vic20/vic20-tape.c` | the cassette port around the shared deck |
| `vic20/vic20-audio.c` | the voices, the noise, the volume, the board's filter, the mixer's four channels, drive 8's sounds |

## The hardware model

- **The master tick is one CPU cycle:** the VIC's φ1 half (one fetch, 4 dots out), then φ2: the CPU's access, both VIAs'
  tick, the interrupt lines, the CPU's tick, and the drive cycles it yields. The VIC never stalls the CPU.
- **The frame** is 71 cycles by 312 lines on PAL (6561, 1 108 405 Hz), 65 by 261 on NTSC (6560, 1 022 727 Hz). It starts
  where the raster register returns to 0: at the start of a line on PAL, 33 cycles into one on NTSC. The frame buffer holds
  every cycle of every line, one colour index a dot.
- **NTSC interlace** (`$9000` bit 7): two fields of 262.5 lines take turns, both drawn into the same frame buffer rows. `vic20GetFrameCycles` gives
  the coming field's length, and the host paces each field by it (`Vic20WasmV2Machine.syncFromCore`).
- **The picture:** `$9001` opens the window on the line where line / 2 equals it, `$9000` places each line's first matrix
  fetch, and a character takes two cycles: its code with its colour nibble, then its pattern. The first dot comes 11
  dots after the matrix fetch's cycle began (V10).
- **Memory:** `vic20Init(chip, ramBlocks)` takes any combination of the blocks: bit 0 3K ($0400), 1 BLK1 ($2000), 2 BLK2
  ($4000), 3 BLK3 ($6000), 4 BLK5 ($A000). The map is fixed until the next power-on. An address nothing answers reads
  one of two buses: see "The idle bus".
- **The VIC sees** the character ROM, colour RAM and the internal RAM only. The RAM expansion, the 3K block included, is
  out of its reach (V2).
- **The RAM at power-on** is $FF at even addresses and $00 at odd ones, the commonest pattern in the dumps of VICE's
  `raminitpattern` readme (V9).
- **`$9000-$93FF`** (V4): A8 = A9 = 0 selects the VIC, A4 VIA1, A5 VIA2, each without regard to the others. A read is the
  AND of whoever answers, a write reaches them all. That `$9010-$903F` reach the VIC too is xvic's word alone.
- **VIA1** ($9110) interrupts through /NMI, RESTORE on its CA1; **VIA2** ($9120) through /IRQ, the keyboard on its ports
  and the 60 Hz jiffy on its timer 1. A low spreads through every chain of pressed keys (ghosting).
- **The serial bus** has the VIC-20's inversions (VIA1 PA7 is ATN out, PA0 and PA1 read CLK and DATA; VIA2's CA2 and CB2 pull
  them), and drive 8 is the shared 1541, at 16 000 000 / 17 734 475 drive cycles per CPU cycle on PAL and 14 000 000 /
  14 318 181 on NTSC. The disks the DOS writes here are byte for byte those of xvic (`disks.json`).
- **The VIC-20 is at READY before its drive is.** For about 20 frames the DOS still runs its power-on test, and a KERNAL
  that calls it in that time waits for ever at SEARCHING FOR. xvic stops the same way, so the core leaves it so; the
  host's Load and Run waits until the drive's motor has stopped.
- **The Datasette** is the shared deck (`cbm-tape.c`): the motor is on while VIA1's CA2 is low, PA6 reads low while a key is
  held, VIA2's PB3 writes and its CA1 reads. A pulse ends with a falling edge, the one the KERNAL times; the line rises halfway
  through the next pulse, a guess for programs that use the other edge. PB3 is a keyboard line too, so keys
  scanned while the tape records at READY leave long pulses on it, which a LOAD skips.
- **The motor stops at once.** The KERNAL turns it off for some 29 000 cycles after a block's second copy and goes on writing (the end marker and 78
  shorts); those pulses are not recorded. xvic records them. Tapes load both ways (`dev/scripts/vic20-tape-oracle.ts`).
- **A cartridge** is ROM in BLK1, 2, 3 or 5 (`vic20CartRomPtr`, 32K in that order, then `vic20CartInsert(blocks)`, bits as the RAM's).
  It wins over RAM in its block and takes no writes. The KERNAL starts one with "A0CBM" at `$A004`, so the host power-cycles
  after a change. `Vic20CartFile.ts` reads the files.

## When a register is looked at

The horizontal counter `h` counts a line's cycles and is what `$9000` is compared with. The raster register steps at `h` 0 on
PAL and 28 on NTSC, so cycle c of its line is `h` = c on PAL and c + 28 on NTSC. A write is seen from the next cycle on.

| What | When | From |
|---|---|---|
| `$9000`, the left edge | at `h` = its value, once a line; the first matrix fetch comes 4 cycles later | real dumps; xvic for writes |
| `$9001`, the top | from `h` 1 of a line on, until the window opened; it opens once a field | xvic |
| `$9002` bits 0-6, columns | taken at `h` 1 of each line, 32 at most | xvic |
| `$9002` bit 7, `$9005` | at each fetch | xvic |
| `$9003` bits 1-6, rows | taken at `h` 2 of line 0 | xvic |
| `$9003` bit 0, 16 lines a character | at each fetch, and at the line's end (`h` 0) | xvic, `testcharheigh-1` |
| `$900E`, `$900F` | at each dot; a write shows 4 dots after the writing cycle began, bit 3 of `$900F` 2 dots later | xvic |

- **A line's end cuts its fetches off** at `h` 1. The next row starts where the last line's fetches stopped, counted in half
  characters and rounded up. This follows a real PAL machine (`VIC20/vic_9000test/readme.txt`), **not xvic**, whose next
  row starts as if the line had been complete. The readme also reports jumps at `$9000` = 28, 36 and 52 in its program that
  nothing here explains.
- **A window still open at the end of the field** shows its row's first line in line 0 and closes, as `VIC20/vic_vert0` says real
  machines of both kinds do. xvic does so on NTSC; on PAL it leaves lines 311 and 0 empty.
- **`$9000` = 0** misses the line the window opens on. xvic then shows one line more at the bottom; Klive does not.
- **The light pen:** the first cycle of a field in which its line is low latches 2 (`h` + 1) + 1 and line / 2. Nothing latches
  from cycle 2 of the last line to the vertical reset; a line still low latches right after it. Both dumps match.

## The control port

One port, one device (VIC20 §2.6, §4.1):

- **The joystick** grounds VIA1's PA2 (up), PA3 (down), PA4 (left) and PA5 (fire), and VIA2's PB7 (right). PB7 is also the
  keyboard's line 7, so a program reads right only with that bit as an input, and right then presses the keys held on
  the line as a second closed switch would. The VIAs read what xvic's read in all eight recorded positions (`test/vic20-hw/input.test.ts`).
- **Fire is the light pen's line**: it latches the beam, and so does a program that drives PA5 low.
- **The paddles** are measured every 512 cycles, the period at which `VIC20/paddlescope` samples a real chip. Klive takes the
  measurement to work as the SID's (discharge for 256 cycles, then count). Where it starts is not known, and the jitter
  `paddlescope` shows on real machines is not modelled. An input with nothing on it reads $FF. The buttons are left and right.
- **A light pen on the screen** (`vic20SetLightPenAt`, a dot of the frame buffer) pulls its line low as the beam passes that dot,
  for 8 cycles, which is a guess. The place is exact to two dots across and two lines down, the registers' own steps.

`paddlescope` and `joystick` show the same on xvic 3.9 and here, the paddles at both ends of their range: xvic without a window cannot turn them.

## The idle bus

There are two data buses, joined only while the CPU uses the internal memory. `$0400-$0FFF`, the gaps of `$9000-$93FF` and
colour RAM's upper nibble read the VIC's, where a fetch or the CPU's last access on it still lies; unfitted RAM and cartridge
areas read the CPU's own last byte, usually the operand's high byte.

**Chips differ here.** While the VIC fetches nothing, `$9100` reads `$91` on a 6560-101, a 6561E and one 6561-101 (nothing drives
the bus: Klive's model), but `$20` on a 6560 and another 6561-101. `VIC20/split-tests/timing/dumps` has all four.

## Sound

- **A voice** is a 7-bit counter and an 8-bit ring (VIC20 §2.7). The counter reloads the register's value plus one after
  $7F, so a ring step lasts 127 less the value, 128 for $7F, times 16, 8 or 4 cycles (low, middle, high). The ring takes the
  inverse of the bit that leaves it, or 0 while the voice is off, and its bit 0 is the output. Timed writes to the on bit
  give viznut's 16 waveforms.
- **The noise** is a 16-bit register with an XNOR of bits 3, 12, 14 and 15, stepped every 2 cycles times its counter's
  period. xvic plays the same bits from power-on.
- **The level** depends on 7 times the voices that are high plus about one, times the volume, on a curve that bends. The
  constants are Klive's own fit to xvic's levels. A volume change alone is heard, so 4-bit samples through `$900E` play.
- **The filter** between chip and socket is a low-pass at 0.1 ms and a high-pass at 1 ms, as xvic has it. It is not known from
  a real board.
- The generators are machine state and run whether or not a host listens; everything after them is on the volatile list.
  The mix bends, so a mixer gain cannot be applied after it: a second path makes the heard mix while a gain is not 1.

**How close to xvic 3.9** (`test/vic20-hw/vic-sound.test.ts` pins it): changes within 5 cycles, a voice's swing within 1.3 dB, loudness
within 0.6 dB. **Two differences are deliberate**, because the die-shot description, MAME, Clock Signal and viznut agree against
xvic: xvic silences a voice as soon as its on bit clears, where Klive lets the ring run empty; and xvic applies a new pitch in
mid-count, where Klive takes it when the counter reloads. No recording of a real machine has been compared.

## What the KERNALs do (read from the running ROMs)

| | PAL (901486-07) | NTSC (901486-06), VIC-1001 (901486-02) |
|---|---|---|
| `$9000`, `$9001` | $0C, $26 | $05, $19 |
| VIA2 timer 1's latch (the jiffy) | $4826 (60.00 Hz) | $4289 (60.04 Hz) |

The other registers are the same: `$9002` $96 ($16 with BLK1), `$9003` $2E, `$9005` $F0 ($C0 with BLK1), `$900F` $1B, the
rest 0. BASIC starts at $1001, $0401 with the 3K block, or $1201 with BLK1; with 3K and BLK1 both fitted it takes BLK1's
layout and leaves the 3K unused. The key wait is $E5E8-$E5EF in all three.

## In the IDE

`Vic20WasmLoader.ts` loads the core and lists the exports the host needs; `../Vic20WasmV2Machine.ts` is the host, on
`CbmMachineBase`. The TV window (`../vic20MachineInfo.ts`) and the palette (`../vic20Palette.ts`) are the host's: the core
gives colour indices for every dot of the frame.

The VIC and VIA panels read `vic20GetVicField(field)` and `vic20GetMachineViaField(via, field)`, whose fields are
`vic6561GetField` and `via6522GetField`; `../Vic20DebugState.ts` and `../../cbmViaState.ts` name them. Neither changes the
machine: no interrupt flag is cleared, and the VIA's pins are worked out on a copy.

## Tests and tools

- The harness `test/harness/vic20/` (read its README), the tests `test/vic20-hw/`.
- `npm run check:vic20-wasm-size` holds the artifact's size, `npm run benchmark:vic20-wasm` measures the speed (M2's gate
  is 10x real time with drive 8): 19x with the drive and 31x without it after step 9f (2026-12-29, the author's Mac),
  sound included; the same after steps 9g and 9h.
- `test/harness/vic20/runViceTestprogs.ts` runs VICE's testprogs; `xvic-testprogs-pass.txt` and `xvic-testprogs-known.txt` here
  pin every automatic entry of xvic's list. None fails; what is left is skipped, and the list says why.
- `dev/scripts/vic20-picture-oracle.ts` records xvic's pictures, `vic20-sound-oracle.ts` its sounds, `vic20-input-oracle.ts` what its VIAs read,
  `vic20-disk-oracle.ts` the disks it writes
  (`test/vic20-hw/xvic-references/README.md`).

## The debugger and state files

- **Two CPUs** by index, 0 the machine's and 1 drive 8's, both NMOS 6502s. The in-core loop stops where stepping one instruction
  at a time does, on either: `test/wasm/debug-loop-equivalence.test.ts` and `test/vic20-hw/drive-debugger.test.ts`.
- **The history's context** has the RAM expansion's blocks in byte 0 and the cartridge's in byte 1; the rest of the map never
  changes (`src/common/history/contexts/vic20Context.ts`).
- **The profile's offset** is the CPU address, as no two memories share one. The I/O, an empty block and writes to ROM are not
  profiled; a cartridge's bytes are named after the RAM partition.
- **A state file's identity:** the RAM expansion is the machine's configuration, so a state rebuilds a machine that has another one.
  The cartridge's ROM and blocks are in the image and replace the live ones; a hard reset keeps them, as `vic20Init` leaves
  the port alone.
