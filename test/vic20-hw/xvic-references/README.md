# xvic references

## Pictures

xvic 3.9's own pictures, recorded as an oracle (`dev/plans/commodore/VIC20.md` D1, D-9.6: VICE is run and its observed results are
recorded; its code is not read). `test/vic20-hw/vic-pictures.test.ts` compares Klive's pictures with them dot for dot.

**Not yet checked by eye by the project author** (D-9.6 asks for it). `SHEET=1` with the script below puts Klive's picture
and xvic's side by side in `.local/vic20-oracle/sheets/`.

- `probes/`: Klive's own probes (`test/harness/vic20/vicPictures.ts`), ROMs in the KERNAL's place that write VIC registers at exact
  cycles of every frame.
- `vic6561/`: VICE's `VIC20/vic6561/` programs, after 1500 frames on xvic; their pictures stand still. The programs are fetched, never committed
  (`npm run cbm-tests:fetch -- vice`). Seven write in mid-line by the PAL machine's cycles, so they have no NTSC picture.
- A picture holds every dot of every line, a colour index as a grey of 17 times its value, in the core's frame: xvic's rows,
  with its first dot moved to where the core has it.

What is compared:

- Dots 11 to 271 of a PAL line and 11 to 247 of an NTSC one. The rest is the horizontal blanking, where xvic draws a write in the
  line's last cycles at the edge of its picture. No television shows it.
- A program that ends at READY has a blinking cursor: the closest of 42 frames counts, and it must match entirely.

What has no picture here, because a real machine contradicts xvic: a line too wide to finish, and a window that reaches past
the end of the frame. `vic-timing.test.ts` has those, from the machines' reports (the core's README says where).

Record again, or compare only, on a Mac with VICE 3.9 installed (`XVIC` names another `xvic`):

```bash
npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-picture-oracle.ts [filter]
COMPARE=1 SHEET=1 npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-picture-oracle.ts [filter]
```

A new picture must be xvic's, never Klive's own output.

## Sounds

`sound.json` holds what was measured in xvic 3.9's recordings of Klive's sound tests (`test/harness/vic20/vicSounds.ts`: ROMs in
the KERNAL's place, 96 kHz). For each sound, in its steady part:

- `low`, `high`: the level's range with the board's filter taken off, 1 being full scale;
- `rms`: the loudness as recorded;
- `runs`: the cycles between changes, none where several voices play.

`test/vic20-hw/vic-sound.test.ts` measures Klive's own output the same way. The start of a sound is left out: there Klive
differs from xvic on purpose (the core's README, "Sound"). **Not yet judged by ear by the project author.**

```bash
npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-sound-oracle.ts [filter]
COMPARE=1 npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-sound-oracle.ts [filter]
```

Both leave the two recordings of each case in `.local/vic20-oracle/sound/`: `<case>.wav` (xvic) and `<case>-klive.wav`.

## The control port

`input.json` holds what the VIAs read on xvic 3.9 with the joystick released, in each direction, firing and in two mixed
positions, under a ROM of Klive's own (`test/harness/vic20/vicInput.ts`). The switches are held through VICE's binary monitor, as
its manual describes. `test/vic20-hw/input.test.ts` compares every position. The pen and paddle registers are left out:
a pen line held low latches otherwise on real chips, and xvic's simulated joystick reads the paddles as 0.

```bash
npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-input-oracle.ts
```

## Disks

`disks.json` holds a hash per track of the D64 xvic 3.9 (with its own 1541) wrote in each session of
`test/harness/vic20/vicDisk.ts`: files saved, replaced and scratched, on PAL and on NTSC, and a format. The directory
and the BAM are in it, so a match says the DOS did the same work. `test/vic20-hw/drive8.test.ts` runs the same commands.

```bash
npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-disk-oracle.ts
```
