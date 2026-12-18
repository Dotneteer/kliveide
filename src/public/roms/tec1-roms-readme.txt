TEC-1 monitor ROMs (tec1-*.rom)

The TEC-1 is a Z80 trainer kit designed by John Hardy with Ken Stone and
published by Talking Electronics in issue 10 (1983). These are the
monitor ROMs Klive's TEC-1 emulator runs, unmodified except where stated.

MON-1, MON-1A, MON-1B and MON-2
-------------------------------

Source: https://github.com/jhlagado/tec-1 (John Hardy's repository),
commit 92a442e577860a017aee8aec350ec5a4075dbffb (2022-01-10), taken on
2026-12-18. The repository publishes each ROM's original binary with a
reconstructed, labelled and annotated assembly listing, which is the
source of each image (the folder named below).

  tec1-mon1.rom    Mon-1/mon1.bin       MON-1, John Hardy, 1983
                   2048 bytes  CRC32 5d379e6c
                   SHA1 5c810885a3f0d03c54aea74aaaa8fae8a2fd9ad4
  tec1-mon1a.rom   Mon-1A/mon1A.bin     MON-1A, John Hardy with portions
                   by Ken Stone (the sequencer at 05B0h)
                   2048 bytes  CRC32 b3390c36
                   SHA1 18aabc68d473206b7fc4e365c6b57a4e218482c3
  tec1-mon1b.rom   Mon-1B/mon1B.bin     MON-1B, John Hardy with portions
                   by Ken Stone. The repository's file is a 64K programmer
                   dump that is zero after the first 2K; this is its first
                   2K, the ROM itself.
                   2048 bytes  CRC32 6088811d
                   SHA1 2cec14a24fae769f22f6598b5a63fc79d90db394
  tec1-mon2.rom    Mon-2/mon2.bin       MON-2, Ken Stone
                   2048 bytes  CRC32 082fd7e7
                   SHA1 7659add30ca22b15a03d1cbac0892a5c25e47ecd
  tec1-mon1b2.rom  The 2732 EPROM Talking Electronics supplied from issue
                   14: MON-2 in the lower half and MON-1B in the upper
                   half (Talking Electronics 14, p12), built by Klive by
                   joining tec1-mon2.rom and tec1-mon1b.rom.
                   4096 bytes  CRC32 1c131da0
                   SHA1 69707b6aa40b39b72a82898c0fb7c39f3bcc4fe2

The repository licenses these ROMs under the GNU General Public License,
version 3. Its full text is in licences/GPL-3.0.txt beside this file.
The corresponding source is the repository named above, at that commit.

SCM 1.8 for the TEC-1F
----------------------

  tec1-scm18-1f.rom  The Southern Cross Monitor 1.8, the TEC-1F build,
                     by Craig R. S. Jones, unmodified.
                     8192 bytes  CRC32 b6d7c191
                     SHA1 2b0d20c2a04e46ceea5271a4fcb298744bccdcf4

Source: https://github.com/crsjones/Southern-Cross-Computer-z80, file
SouthernCrossSBC_Monitor/SCMonitorV18/SCM18-TEC-1F/SCM18-TEC-1F.bin, taken
from commit 68b56124612e7f3557c5a530d1bba38b2205aebb (2026-12-12) on
2026-12-18. The monitor's source says it contains music and sound code from
MON-1 by John Hardy and Ken Stone, and a 16-bit multiply from Rodnay Zaks'
"Programming the Z80".

It is distributed under the MIT licence of its repository:

MIT License

Copyright (c) 2021 Craig RS Jones

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Not included
------------

JMON and the utilities ROM by Jim Robertson (with Mike Donaghy) are not
bundled: their licence is unclear. Load your own copy through the
Machine menu.

The sizes and CRC32s are checked by test/machines/tec1-rom-images.test.ts.
Klive ships no annotations for the GPL monitors.
