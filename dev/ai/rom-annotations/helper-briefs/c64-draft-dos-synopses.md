<!-- Template: what is different for the 1541 DOS ROM when a helper drafts level 2 for one offset range of it with
     `c64-draft-synopses.md` (plan dev/plans/commodore/ROM_ANNOTATIONS.md, Phase 5). Give the helper both files:
     the synopsis brief with <WORKDIR>, <ROM> = commodore/1541-dos-325302-01-901229-05.rom, <CHIP> = 1541 DOS and
     <ORIGIN> = $C000, then this one. -->
# Brief addendum: level 2 of the 1541 DOS ROM

Read `c64-draft-synopses.md` first: everything in it applies, with these differences.

- **The chip.** The 1541's 16K DOS ROM, run at $C000 by the drive's own 6502; page offsets $0000-$3FFF. There is
  no other chip: addresses below $C000 are the drive's RAM ($0000-$07FF), VIA1 ($1800, the serial bus) and VIA2
  ($1C00, the head, motor, stepper, LED, density, SYNC). The hardware facts and the sources allowed are in
  `c64-draft-dos-range.md`: read its "The chip" and "Sources" sections.
- **No documented variable names.** The listing shows the drive's RAM as bare addresses. Write a RAM address by
  its address and its use (`$7F, the current drive`), never by a remembered name. The level-1 notes and
  `facts.md` give the uses the level-1 helpers found: a start, not evidence.
- **Openings.** A command routine opens with its command as the 1541 User's Guide names it (`The SCRATCH command
  (S).`, `The B-P command: sets a buffer's position.`); a U command with its letter. A job the controller runs
  says its job code (`Job $E0: ...`). An error report gives the error number and the message text the ROM's own
  table holds (`Error 62, FILE NOT FOUND`).
- **The check.** Use `node $T/c64-dis.cjs 0000 3FFF ...`, not `1FFF`.
- **Running the ROM.** A probe boots the C64 with drive 8 (`createC64Session()`, `mountD64`), types BASIC lines
  that send the commands, and reads the drive's state through the session's exports (`test/harness/c64/README.md`,
  `test/c64-hw/drive-*.test.ts`). Delete it when done.
