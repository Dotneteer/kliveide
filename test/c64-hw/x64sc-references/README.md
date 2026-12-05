# x64sc reference pictures

VICE's testprogs (`npm run cbm-tests:fetch -- vice`, never committed) have no reference picture for 27
`VICII/` entries on the 6567R56A, the 1982 NTSC VIC-II (`[vicii-ntscold]`). These are x64sc 3.9's own
exit screenshots of those programs, recorded as an oracle (COMMODORE_PLAN.md D1: x64sc is run, its observed
results are recorded) and checked by eye against Klive's pictures by the project author on 2026-12-05.

- The folders mirror the testprogs' (`VICII/dentest/<program>.png`). `referenceFile()` in
  `test/harness/c64/viceTestprogs.ts` reads a picture here only when VICE has none of its own.
- x64sc ran `-default -ntscold -VICIImodel 5 -cia1model 0 -cia2model 0 -debugcart -exitscreenshot`; its
  colours were mapped to colour indices through its own palette (a calibration program's colour bars) and
  written in VICE's pepto NTSC (Sony) palette at x64sc's size (384x247), so the harness reads them like
  VICE's own NTSC references.
- x64sc's 247 lines reach 13 lines past Klive's 221-line window on this chip (C64.md §11, 8b); the
  comparison leaves the lines Klive's frame does not cover out, as it does for every NTSC reference.
- A new picture here needs the same: x64sc's run recorded, the picture checked by eye, never Klive's own
  output.
