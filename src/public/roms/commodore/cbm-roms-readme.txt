Commodore ROMs (src/public/roms/commodore/*.rom)

These are system ROMs of Commodore 8-bit computers, unmodified. They carry the
copyright of Commodore Business Machines; the copyrights in Commodore's 8-bit
software are today claimed by Amiga Corporation (Cloanto).

Klive does NOT claim a licence for these images. They are included, as the VICE
emulator includes them, by the decision of Klive's author (decision D2 of
dev/plans/commodore/COMMODORE_PLAN.md, 2026-11-28). They are not covered by the
MIT licence of Klive, and Klive charges nothing for them. They will be removed
on request from a rights holder.

The C64 images are the author's own copies, matched against the checksums
published by MAME and VICE; none was copied out of another project's source tree.
The 1541 DOS image was copied, on the author's decision (2026-12-02), from the
drive ROMs that VICE 3.9 installs (DRIVES/dos1541-325302-01+901229-05.bin);
its two chips match the CRC-32s MAME publishes for 325302-01 (29ae9752) and
901229-05 (361c9f37).

  Klive file                  Part       Size  CRC32     SHA1
  c64-basic-901226-01.rom     901226-01  8K    f833d117  79015323128650c742a3694c9429aa91f355905e
  c64-kernal-901227-03.rom    901227-03  8K    dbe3e7c7  1d503e56df85a62fee696e7618dc5b4e781df1bb
  c64-chargen-901225-01.rom   901225-01  4K    ec4272ee  adc7c31e18c7c7413d54802ef2f4193da14711aa
  1541-dos-325302-01-901229-05.rom
                              325302-01  16K   57224cde  ab16f56989b27d89babe5f89c5a8cb3da71a82f0
                              + 901229-05

  - BASIC V2 is the C64's BASIC interpreter, at A000h-BFFFh.
  - KERNAL revision 3 (the "universal" PAL/NTSC KERNAL used from about 1983, and
    in the C128's C64 mode), at E000h-FFFFh.
  - The character ROM, seen by the VIC-II at 1000h-1FFFh and 9000h-9FFFh of its
    banks 0 and 2, and by the CPU at D000h-DFFFh when CHAREN is 0.
  - The 1541 disk drive's DOS 2.6, run by the drive's own 6502 at C000h-FFFFh:
    325302-01 at C000h-DFFFh, 901229-05 at E000h-FFFFh.

The checksums are in src/common/commodore/cbmRomSets.json and are checked by
npm run cbm-roms:check and test/machines/cbm-rom-sets.test.ts.
This notice must be retained.
