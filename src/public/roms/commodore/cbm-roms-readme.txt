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
The four further KERNALs (the old PAL and NTSC C64s, the SX-64 and the C64
Games System) were copied, on the author's decision (2026-12-05), from the
ROMs that VICE 3.9 installs (C64/kernal-<part>.bin). Each matches the CRC-32
and SHA-1 MAME publishes, its ID byte at FF80h and VICE's additive checksum;
the C64GS image is VICE's 8K KERNAL, whose SHA-1 VICE publishes (MAME loads
390852-01 as a 16K image with BASIC).
The six VIC-20 and VIC-1001 images were copied, on the author's decision
(2026-12-29), from the ROMs that VICE 3.9 installs (VIC20/). Each matches the
CRC-32 and SHA-1 MAME publishes.

  Klive file                  Part       Size  CRC32     SHA1
  c64-basic-901226-01.rom     901226-01  8K    f833d117  79015323128650c742a3694c9429aa91f355905e
  c64-kernal-901227-03.rom    901227-03  8K    dbe3e7c7  1d503e56df85a62fee696e7618dc5b4e781df1bb
  c64-kernal-901227-01.rom    901227-01  8K    dce782fa  87cc04d61fc748b82df09856847bb5c2754a2033
  c64-kernal-901227-02.rom    901227-02  8K    a5c687b3  0e2e4ee3f2d41f00bed72f9ab588b83e306fdb13
  sx64-kernal-251104-04.rom   251104-04  8K    2c5965d4  aa136e91ecf3c5ac64f696b3dbcbfc5ba0871c98
  c64gs-kernal-390852-01.rom  390852-01  8K    505365d4  3ad6cc1837c679a11f551ad1cf1a32dd84ace719
  c64-chargen-901225-01.rom   901225-01  4K    ec4272ee  adc7c31e18c7c7413d54802ef2f4193da14711aa
  1541-dos-325302-01-901229-05.rom
                              325302-01  16K   57224cde  ab16f56989b27d89babe5f89c5a8cb3da71a82f0
                              + 901229-05
  vic20-basic-901486-01.rom   901486-01  8K    db4c43c1  587d1e90950675ab6b12d91248a3f0d640d02e8d
  vic20-kernal-901486-07.rom  901486-07  8K    4be07cb4  ce0137ed69f003a299f43538fa9eee27898e621e
  vic20-kernal-901486-06.rom  901486-06  8K    e5e7c174  06de7ec017a5e78bd6746d89c2ecebb646efeb19
  vic1001-kernal-901486-02.rom
                              901486-02  8K    336900d7  c9ead45e6674d1042ca6199160e8583c23aeac22
  vic20-chargen-901460-03.rom 901460-03  4K    83e032a6  4fd85ab6647ee2ac7ba40f729323f2472d35b9b4
  vic1001-chargen-901460-02.rom
                              901460-02  4K    fcfd8a4b  dae61ac03065aa2904af5c123ce821855898c555

  - BASIC V2 is the C64's BASIC interpreter, at A000h-BFFFh.
  - KERNAL revision 3 (the "universal" PAL/NTSC KERNAL used from about 1983, and
    in the C128's C64 mode), at E000h-FFFFh.
  - KERNAL revisions 1 (the first NTSC C64s) and 2 (1982-83, the first to tell
    PAL from NTSC), the SX-64's KERNAL (disk drive 8 the default device, no
    tape) and the C64 Games System's, each at E000h-FFFFh in its model.
  - The character ROM, seen by the VIC-II at 1000h-1FFFh and 9000h-9FFFh of its
    banks 0 and 2, and by the CPU at D000h-DFFFh when CHAREN is 0.
  - The 1541 disk drive's DOS 2.6, run by the drive's own 6502 at C000h-FFFFh:
    325302-01 at C000h-DFFFh, 901229-05 at E000h-FFFFh.
  - The VIC-20's BASIC V2, at C000h-DFFFh, the same in every model.
  - The VIC-20's KERNALs, at E000h-FFFFh: 901486-07 (PAL), 901486-06 (NTSC) and
    901486-02 (the Japanese VIC-1001).
  - The VIC-20's character ROM, at 8000h-8FFFh, and the VIC-1001's, which has
    katakana.

The checksums are in src/common/commodore/cbmRomSets.json and are checked by
npm run cbm-roms:check and test/machines/cbm-rom-sets.test.ts.
This notice must be retained.
