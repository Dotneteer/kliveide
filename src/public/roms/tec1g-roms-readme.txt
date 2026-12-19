TEC-1G ROMs (tec1g-*.rom)

The TEC-1G is a Z80 single-board computer by Mark Jelic with John Hardy,
Ken Stone, Craig Hart, Brian Chiha and Ian McLean (2023-2025), the modern
descendant of the Talking Electronics TEC-1. These are the ROM images
Klive's TEC-1G emulator ships, unmodified.

DIAGs 1.1
---------

  tec1g-diags.rom  DIAG-1G_CH24-11.bin   The TEC-1G hardware diagnostic
                   ROM by Craig Hart, version 1.1
                   16384 bytes  CRC32 89f20df0
                   SHA1 4f685d3e39433073568eab5107f8c7aa9ea733dc

Source: https://github.com/MarkJelic/TEC-1G, file
ROMs/DIAGs/DIAG-1G_CH24-11.bin, commit
f67f3ca5e5ca769a2f0dbad156c9da68532234ab (2026-12-10), taken on
2026-12-19. Its assembly source is in the same repository at that commit,
ROMs/DIAGs/source/ (assembled with TASM: tasm -80 -b -fFF Diags_Main.asm).

The source says: "Copyright (C) 2023, Craig Hart. Distributed under the
GPLv3 license". Its pi.asm is GmEsoft's Z80-MBC2 Pi spigot, used under the
GPL v3. The repository is licensed under the GNU General Public License,
version 3. Its full text is in licences/GPL-3.0.txt beside this file. The
corresponding source is the repository named above, at that commit.

MON3 (not shipped)
------------------

MON3, the TEC-1G's monitor by Brian Chiha, is not shipped with Klive yet.
Klive loads the user's own MON3 image (Machine > ROM > Load MON3 Image...),
for example MON3-1G_BC25-16.bin from the repository above
(16384 bytes, CRC32 e9f33245,
SHA1 90a32688474edcaf939c47aa2be8f33ac867b357). The reasons are recorded in
dev/plans/TEC1G_PLAN.md (decision D2, open questions Q1 and Q2).

The TEC-1 monitors
------------------

The TEC-1G also runs the TEC-1's monitors (MON-1, MON-1A, MON-1B, MON-2)
as 2K and 4K chips. Klive loads them from the tec1-*.rom files; see
tec1-roms-readme.txt. The first 2K of the TEC-1G repository's
ROMs/MON1/MON-1B_JH83-16.bin is byte-identical to tec1-mon1b.rom.
