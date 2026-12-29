# xvic reference pictures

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
