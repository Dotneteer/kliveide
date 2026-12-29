# The VIC-20 Core

One C/WASM core for the VIC-20 and the VIC-1001 (`dev/plans/commodore/VIC20.md`, milestone M2), built by
`npm run build:vic20-wasm` into `dist/vic20.wasm`. Klive's own code, written from the research pack
`dev/research/commodore/VIC20.md` (VIC20 §n in the comments). Read `../../common/wasm/README.md` for the shared parts.

**State: step 9e.** It boots every KERNAL to READY in every RAM configuration, and its picture is exact to the dot. The table's last column says what is still to come; the steps are the plan's §8.

| File | What | Still to come |
|---|---|---|
| `vic20/vic20.c` | the translation unit: the master tick, the CPU's bus, the frame loop, the exports, the debugger's shared parts | the debugger proved (9j) |
| `vic20/vic6561.c` | the VIC 6560/6561: the beam, the fetches, the dots, the light pen | paddles (9g) |
| `vic20/vic20-memory.c` | the RAM blocks, the ROMs, colour RAM, what the VIC sees | cartridges (9i) |
| `vic20/vic20-input.c` | the keyboard matrix, RESTORE, the VIAs' pins, the light pen's line | joystick (9g), the Datasette (9i) |
| `vic20/vic20-audio.c` | what drive 8's block asks for | the sound (9f) |

## The hardware model

- **The master tick is one CPU cycle:** the VIC's φ1 half (one fetch, 4 dots out), then φ2: the CPU's access, both VIAs'
  tick, the interrupt lines, the CPU's tick, and the drive cycles it yields. The VIC never stalls the CPU.
- **The frame** is 71 cycles by 312 lines on PAL (6561, 1 108 405 Hz), 65 by 261 on NTSC (6560, 1 022 727 Hz). It starts
  where the raster register returns to 0: at the start of a line on PAL, 33 cycles into one on NTSC. The frame buffer holds
  every cycle of every line, one colour index a dot.
- **NTSC interlace** (`$9000` bit 7): two fields of 262.5 lines take turns, both drawn into the same frame buffer rows. The
  host still paces a field as 261 lines, so an interlaced picture runs 0.6% fast.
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
- **The serial bus** is wired with the VIC-20's inversions and drive 8 runs on it, but step 9h proves it: nothing here has
  loaded from a disk yet.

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

## The idle bus

There are two data buses, joined only while the CPU uses the internal memory. `$0400-$0FFF`, the gaps of `$9000-$93FF` and
colour RAM's upper nibble read the VIC's, where a fetch or the CPU's last access on it still lies; unfitted RAM and cartridge
areas read the CPU's own last byte, usually the operand's high byte.

**Chips differ here.** While the VIC fetches nothing, `$9100` reads `$91` on a 6560-101, a 6561E and one 6561-101 (nothing drives
the bus: Klive's model), but `$20` on a 6560 and another 6561-101. `VIC20/split-tests/timing/dumps` has all four.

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

## Tests and tools

- The harness `test/harness/vic20/` (read its README), the tests `test/vic20-hw/`.
- `npm run check:vic20-wasm-size` holds the artifact's size, `npm run benchmark:vic20-wasm` measures the speed (M2's gate
  is 10x real time with drive 8): 24x with the drive and 48x without it after step 9e (2026-12-29, the author's Mac),
  without sound.
- `test/harness/vic20/runViceTestprogs.ts` runs VICE's testprogs; `xvic-testprogs-pass.txt` and `xvic-testprogs-known.txt` here
  pin every automatic entry of xvic's list. Open: eight `via_sr` entries and `via_T2wrap2a`, which use a shift register
  clocked by timer 2. The dumps show T2's low byte itself counting the shift clock and reloading from its latch;
  `via6522.c` has a divider of its own.
- `dev/scripts/vic20-picture-oracle.ts` records xvic's pictures (`test/vic20-hw/xvic-references/README.md`).
