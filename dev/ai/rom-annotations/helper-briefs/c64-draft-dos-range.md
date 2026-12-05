<!-- Template: what is different for the 1541 DOS ROM when a helper drafts level 1 for one offset range of it with
     `c64-draft-a-range.md` (plan dev/plans/commodore/ROM_ANNOTATIONS.md, Phase 5). Give the helper both files:
     the range brief with <WORKDIR>, <ROM> = commodore/1541-dos-325302-01-901229-05.rom, <CHIP> = 1541 DOS and
     <ORIGIN> = $C000, then this one. -->
# Brief addendum: the 1541 DOS ROM

Read `c64-draft-a-range.md` first: everything in it applies, with these differences.

## The chip
- `src/public/roms/commodore/1541-dos-325302-01-901229-05.rom` is the 1541 disk drive's 16K ROM, run at $C000 by
  the drive's own 6502. Page offsets are $0000-$3FFF (offset = address - $C000). There is no "other chip": every
  address outside $C000-$FFFF is the drive's own RAM or I/O.
- The drive's map (Klive's emulator, `src/emu/machines/commodore/common/wasm/drive1541.c`; hardware, allowed):
  RAM $0000-$07FF (not mirrored); VIA1 at $1800-$180F, mirrored through $1BFF (port B: the serial bus, PB0 DATA in,
  PB1 DATA out, PB2 CLK in, PB3 CLK out, PB4 the ATN acknowledge, PB5-PB6 the device-number jumpers, PB7 ATN in;
  CA1 is ATN); VIA2 at $1C00-$1C0F, mirrored through $1FFF (port A: the byte read from or written to the head;
  port B: PB0-PB1 the stepper phase, PB2 the motor, PB3 the LED, PB4 write protect in, PB5-PB6 the density, PB7
  SYNC in; CA1 byte ready, CA2 the SO pin's enable, CB2 read/write mode). The 6522's registers are its data
  sheet's (ORB, ORA, DDRB, DDRA, T1 counter and latches, T2, SR, ACR, PCR, IFR, IER, ORA without handshake).
  The CPU's SO pin is wired to byte ready, so `bvc *` waits for a byte from or to the disk.
- The 6502's vectors at $FFFA-$FFFF are a words region already, with manual provenance; their targets are yours to
  name from the code.

## Sources (D-CR1, unchanged)
- Allowed manual facts: the 1541 User's Guide's DOS commands as the user types them (`NEW`, `SCRATCH`, `RENAME`,
  `COPY`, `INITIALIZE`, `VALIDATE`, `B-R`, `B-W`, `B-A`, `B-F`, `B-P`, `B-E`, `M-R`, `M-W`, `M-E`, `U1`-`U9`/`UA`-`UJ`,
  `P` for relative records, the `@` save-with-replace) and its error numbers and messages; file types SEQ, PRG,
  USR, REL, DEL. The command letters and the message texts are also in the ROM's bytes: read them there.
- **Off limits, as for the C64's chips:** every commented disassembly of the 1541 DOS, in print or online, its label
  names (they are famous and you have seen them), and remembered lists of its RAM variables or job codes. A name
  that arrives before you have read the code is a remembered one. **Never open `dev/research/`.**
- The drive's RAM has no documented variable names: write a RAM address by its address and its use in notes,
  never by a remembered name.

## What you may read
- `<WORKDIR>/full.lst` lists the ROM with Klive's drive coverage (`x` fetched as code, `r` only read): the run
  typed DOS commands, opened sequential and relative files, ran block and memory commands, validated, formatted
  and reset the drive. Blank never proves data: error paths and rare commands were not run.
- `<WORKDIR>/facts.md`.

## Running the ROM (optional)
A throwaway probe as in the range brief: `createC64Session()` boots the C64 with drive 8 attached, `mountD64` a
disk, type BASIC lines that send the command; the drive's RAM and PC are read through the session's exports
(`c64GetDrivePc`; read `test/harness/c64/README.md` and `test/c64-hw/drive-*.test.ts` for how drive state is read).
Delete the probe when done.
