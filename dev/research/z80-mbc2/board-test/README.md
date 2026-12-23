# The test program for a real Z80-MBC2

It answers Q2 (how long IOS holds the Z80), Q3 (the transmit buffer) and Q5 (the IM 2 vector) of the research pack; the
boot screen copied with it answers Q1. Klive's own code, tried on Klive's core only until an owner of a board runs it.

| File | What |
|---|---|
| `mbc2-board-test.hex` | what the owner gets: load it with iLoad, copy the text back |
| `mbc2-board-test.kz80.asm` | its source; the comments say how it measures |
| `decode.cjs` | `node decode.cjs <copied text>` gives microseconds |

- It takes 30-45 s and **never writes to the SD card**; it reads disk 0 of the current Disk Set. WRITESECT is not measured.
- It needs 115200 baud: at a lower speed the TX line shows the line's speed, not IOS's.
- iLoad needs a pause after each line of the file (UM p38-39: 50-90 ms).
- `test/mbc2-hw/board-test.test.ts` pins the HEX file to its source and checks that the decoder finds Klive's assumed
  times; `MBC2_BOARD_TEST_UPDATE=1` rewrites the HEX file.

**When results come:** keep the text in `results/<IOS version>-<clock>.txt` without the owner's name unless they agree,
put the numbers in the research pack with that source, and then replace the assumed table in `mbc2-ios.c` (D8).
