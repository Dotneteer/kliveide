# The VIC-20 Core

One C/WASM core for the VIC-20 and the VIC-1001 (`dev/plans/commodore/VIC20.md`, milestone M2), built by
`npm run build:vic20-wasm` into `dist/vic20.wasm`. Klive's own code, written from the research pack
`dev/research/commodore/VIC20.md` (VIC20 §n in the comments). Read `../../common/wasm/README.md` for the shared parts.

**State: step 9c, the skeleton.** It boots every KERNAL to READY in every RAM configuration and shows BASIC's text
screen. The table's last column says what is still to come; the steps are the plan's §8.

| File | What | Still to come |
|---|---|---|
| `vic20/vic20.c` | the translation unit: the master tick, the CPU's bus, the frame loop, the exports, the debugger's shared parts | the debugger proved (9j) |
| `vic20/vic6561.c` | the VIC 6560/6561: the beam, the fetches, the dots | exact timing, mid-line writes, interlace, the light pen (9e); paddles (9g) |
| `vic20/vic20-memory.c` | the RAM blocks, the ROMs, colour RAM, what the VIC sees | cartridges (9i) |
| `vic20/vic20-input.c` | the keyboard matrix, RESTORE, the VIAs' pins | joystick (9g), the Datasette (9i) |
| `vic20/vic20-audio.c` | what drive 8's block asks for | the sound (9f) |

## The hardware model

- **The master tick is one CPU cycle:** the VIC's φ1 half (one fetch, 4 dots out), then φ2: the CPU's access, both VIAs'
  tick, the interrupt lines, the CPU's tick, and the drive cycles it yields. The VIC never stalls the CPU.
- **The frame** is 71 cycles by 312 lines on PAL (6561, 1 108 405 Hz), 65 by 261 on NTSC (6560, 1 022 727 Hz). It starts
  at line 0, cycle 0. The frame buffer holds every cycle of every line, one colour index a dot.
- **The picture:** `$9001` opens the window on the line where line / 2 equals it, `$9000` is the cycle of each line's first
  matrix fetch, and a character takes two cycles: its code with its colour nibble, then its pattern. The first dot comes
  2 cycles after the matrix fetch (provisional: V10, step 9e).
- **Memory:** `vic20Init(chip, ramBlocks)` takes any combination of the blocks: bit 0 3K ($0400), 1 BLK1 ($2000), 2 BLK2
  ($4000), 3 BLK3 ($6000), 4 BLK5 ($A000). The map is fixed until the next power-on. An address nothing answers reads the
  VIC's last fetch, and so does the upper nibble of colour RAM.
- **The VIC sees** the character ROM, colour RAM and the internal RAM only. The RAM expansion, the 3K block included, is
  out of its reach (V2).
- **The RAM at power-on** is $FF at even addresses and $00 at odd ones, the commonest pattern in the dumps of VICE's
  `raminitpattern` readme (V9).
- **`$9000-$93FF`:** A4 selects VIA1, A5 VIA2 and both answer together, a read ANDed; the VIC answers when neither is
  selected and A8 is 0. Provisional: V4, step 9e.
- **VIA1** ($9110) interrupts through /NMI, RESTORE on its CA1; **VIA2** ($9120) through /IRQ, the keyboard on its ports
  and the 60 Hz jiffy on its timer 1. A low spreads through every chain of pressed keys (ghosting).
- **The serial bus** is wired with the VIC-20's inversions and drive 8 runs on it, but step 9h proves it: nothing here has
  loaded from a disk yet.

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
  is 10x real time with drive 8). The skeleton measured 26x with the drive and 57x without it (2026-12-29, the author's
  Mac), without sound.
