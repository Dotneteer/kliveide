---
type: feature
highlight: "**Commodore ROM annotations:** the C64's BASIC, all five KERNALs and the 1541's DOS, named and explained to level 2."
---

**Commodore ROM annotations:** the C64's BASIC (901226-01), all five KERNALs (901227-01, -02, -03,
the SX-64's and the C64GS's) and the 1541 drive's DOS (325302-01/901229-05) are annotated to level 2.
Every routine is named and has a synopsis with its entry and exit conditions, the KERNAL's jump table
says what each call takes and returns, the listing names the zero-page and page 2-3 variables after
the Programmer's Reference Guide, and every ROM exports as 6502 source that reassembles to the ROM.
The Disassembly view shows the DOS annotations when its CPU selector is on drive 8, and a ROM page
opened from the ROM annotation editor is listed at the address it runs at ($A000, $E000, $C000).
