Southern Cross Monitor ROM (sc-scm18.rom)

This is the Southern Cross Monitor (SCM) version 1.8, the firmware of the
Southern Cross Computer, a Z80 single-board computer designed by Craig R. S.
Jones (Melbourne, Australia) in 1992/93 as an improved version of Talking
Electronics' TEC-1. It is the build for a stock board with the 74C923
keyboard encoder ("SCM18-SC"), unmodified.

Source: https://github.com/crsjones/Southern-Cross-Computer-z80, file
SouthernCrossSBC_Monitor/SCMonitorV18/SCM18-SC/SCM18-SC.bin, taken from
commit 68b56124612e7f3557c5a530d1bba38b2205aebb (2026-12-12) on 2026-12-18.

  Size   8192 bytes
  CRC32  0b193aba
  SHA1   4a625d5522c54b5445ca6b6765b990495073804e

The monitor's source says it contains music and sound code from the
Talking Electronics TEC-1 monitor MON-1 by John Hardy and Ken Stone, and a
16-bit multiply from Rodnay Zaks' "Programming the Z80".

The size and CRC32 are checked by test/machines/sc-rom-images.test.ts.

Klive's annotations of this ROM (sc-scm18.rom.dis, beside it) are imported
from the monitor's own listing, SouthernCrossSBC_Monitor/SCMonitorV18/
SCM18-SC/SCM18-SC.lst at the same commit, by dev/scripts/import-scm-listing.cjs:
its labels and comments, under the MIT licence below.

The ROM is distributed under the MIT licence of its repository:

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

This notice must be retained.
