# Third-party notices

Klive IDE includes code derived from, and data from, the projects below. Each notice is reproduced
as its licence requires.

## Clock Signal (CLK) by Thomas Harte — MIT

The Sinclair ZX80/ZX81 emulation ports the ULA logic, the memory map, the tape pulse format, the
program-file recognition, the keyboard mapping and the typer tables of Clock Signal
(<https://github.com/TomHarte/CLK>, commit `096de574…`). The derived files carry this notice too:

- `src/emu/machines/zx8081/wasm/zx8081/zx8081.c` and the `zx8081-*.c` files it includes
- `src/emu/machines/zx8081/ZxPFile.ts`, `Zx8081KeyMappings.ts`, `Zx8081Typer.ts`

```
The MIT License (MIT)

Copyright (c) 2015 Thomas Harte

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

```

## lkesteloot/trs80 by Lawrence Kesteloot — MIT

The HT-1080Z's tape-file reader (`src/emu/machines/ht1080z/Ht1080zTapeFile.ts`) ports the cassette
header detection of lkesteloot/trs80 (`packages/trs80-base/src/Cassette.ts`, commit 11ed9327): the
500-baud header and sync found at any bit offset, and the 1500-baud header refused.

```
MIT License

Copyright (c) 2021 Lawrence Kesteloot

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
```

## SAASound by Dave Hooper and Simon Owen — BSD-3-Clause

The SAM Coupé's Philips SAA 1099 sound chip (`src/emu/machines/samcoupe/wasm/sam/sam-saa.c`, which
carries this notice too) ports the tone, noise, envelope and amplitude stages of SAASound
(<https://github.com/stripwax/SAASound>, commit `3d923220…`, pinned in
`dev/research/sam-coupe/saasound/`): their rules, level tables and pulse-density table. Klive keeps its
own exact-time stepping in place of SAASound's per-sample one.

```
SAASound - a portable Phillips SAA 1099 sound chip emulator

Copyright (c) 1998-2004, Dave Hooper <dave@beermex.com>
Copyright (c) 2004-2025, Dave Hooper <dave@beermex.com> + Simon Owen <simon@simonowen.com>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

- Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

- Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

- Neither the name Dave Hooper nor the names of its contributors may
  be used to endorse or promote products derived from this software without
  specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## The ZX Spectrum Next's system software (not part of Klive)

Klive IDE does not contain System/Next, the system software of the ZX Spectrum Next, nor any of its
files: not the ROMs, not NextZXOS, not an SD card image. It is a free download from SpecNext Ltd
(<https://www.specnext.com>) under the Next License
(<https://gitlab.com/thesmog358/tbblue/-/blob/master/LICENSE.md>). When the user selects a ZX Spectrum
Next model and agrees to the download, Klive gets the release that model needs from SpecNext's official
repository (<https://gitlab.com/thesmog358/tbblue>) to the user's own computer. System/Next is not
covered by Klive's MIT licence.

- System/Next is © SpecNext Ltd.
- NextZXOS, with NextBASIC and the NextZXOS ROMs, is © Garry Lancaster.

The annotations Klive has for these ROMs (`roms/zxnext/*/*.rom.dis`) are Klive's own text and have none
of the ROMs' bytes.

## The ZX80 and ZX81 ROMs

`src/public/roms/zx80.rom` and `src/public/roms/zx81.rom` (shipped as `roms/zx80.rom` and
`roms/zx81.rom`) are not covered by the MIT licence above, nor by Klive's own. Their notice, kept
beside them in `zx8081-roms-readme.txt`:

```
The ZX80 and ZX81 ROM files may be used free of charge in any non-commercial (i.e., not paid-for) product.
For information on obtaining a commercial license, please contact John Grant.
This notice must be retained.
```

## The ZX Interface 1 ROM

`src/public/roms/if1-2.rom` (shipped as `roms/if1-2.rom`) is the second edition of the Sinclair ZX
Interface 1's 8K ROM, unmodified. It is not covered by the MIT licence above, nor by Klive's own, nor
by Amstrad's permission for the Spectrum ROMs: its rights stayed with Sinclair Research Ltd. No
explicit permission to redistribute it is known: it is included because emulators and distributions
have published it openly for decades, and it will be removed on request from a rights holder. The
details are kept beside it in `if1-roms-readme.txt`.

## The HT-1080Z ROMs

`src/public/roms/ht1080z-s1*.rom`, `ht1080z-s2*.rom` and `ht1080z-s64*.rom` (shipped under `roms/`)
are the BASIC, extension and character-generator ROMs of the HT-1080Z Series I, Series II and
HT-1080Z/64, unmodified. They are not covered by the MIT licence above, nor by Klive's own. Their
rights belong to Microsoft (Level II BASIC), EACA and Hiradástechnika Szövetkezet. No explicit
permission to redistribute them is known: they are included because the HT preservation group
publishes them openly (https://ht.homeserver.hu/, dumps by Majzik István), and they will be removed
on request from a rights holder. The details and the file list are kept beside them in
`ht1080z-roms-readme.txt`.

## The Videoton TV Computer ROMs

`src/public/roms/tvc12-*.rom` and `tvc22-*.rom` (shipped under `roms/`) are the BASIC 1.2 (TVC 64K)
and BASIC 2.2 (TVC 64K+) system and extension ROMs of the Videoton TV Computer, and `tvc-vtdos.rom`
is the VT-DOS ROM of its HBF floppy interface card, unmodified. They are
not covered by the MIT licence above, nor by Klive's own. Their rights belong to Videoton. No
explicit permission to redistribute them is known: they are included because the TVC community
publishes them openly (taken from the rtvc emulator's repository, each image matching MAME's tvc64
and tvc64p sets), and they will be removed on request from a rights holder. The details and the file
list are kept beside them in `tvc-roms-readme.txt`.

## The Enterprise 64/128 ROMs

`src/public/roms/ep-exos20.rom`, `ep-exos21.rom`, `ep-basic20.rom`, `ep-basic21.rom` and
`ep-exdos13.rom` (shipped under `roms/`) are the EXOS 2.0 and 2.1 system ROMs, the IS-BASIC 2.0 and
2.1 cartridges and the EXDOS 1.3 disk ROM of the Enterprise 64 and 128, developed by Intelligent
Software Ltd for Enterprise Computers Ltd, unmodified. They are not covered by the MIT licence above,
nor by Klive's own. They are included under the permission Werner Lindner, former managing director of
Enterprise Computers GmbH, gave the Enterprise community to use and modify the software freely, on two
conditions: no money may be asked for it, and the names of the original development companies must
not be removed. They will be removed on request from a rights holder. The details, the source of the
images and the file list are kept beside them in `ep-roms-readme.txt`. `ep-klive-fileio.rom` is not
one of them: it is Klive's own, assembled from `src/emu/machines/enterprise/fileio/ep-klive-fileio.asm`.

## The SAM Coupé ROMs

`src/public/roms/sam-rom30.rom` and `sam-rom31.rom` (shipped under `roms/`) are the SAM Coupé's system
ROM, versions 3.0 and 3.1 (SAM BASIC and its firmware), by Dr Andrew J. A. Wright for Miles Gordon
Technology plc, unmodified. They are not covered by the MIT licence above, nor by Klive's own. They are
included under the author's grant of 16 April 2008: "I hereby allow all my SAM Coupé titles (including
ROMs) and associated manuals to be freely (re)distributed." Klive charges nothing for them and credits
the author; they will be removed on request from a rights holder. The details, the grant's sources and the
images' checksums are kept beside them in `sam-roms-readme.txt`. Klive's SAM boot loader is not part of
them: it is Klive's own, assembled from `src/public/sam/sam-klive-boot.asm`.

## The TEC-1 monitor ROMs by John Hardy and Ken Stone — GPL-3.0

`src/public/roms/tec1-mon1.rom`, `tec1-mon1a.rom`, `tec1-mon1b.rom` and `tec1-mon2.rom` (shipped under
`roms/`) are the TEC-1's monitor ROMs MON-1 (John Hardy, 1983), MON-1A and MON-1B (John Hardy with portions
by Ken Stone) and MON-2 (Ken Stone), from John Hardy's repository <https://github.com/jhlagado/tec-1> at
commit 92a442e577860a017aee8aec350ec5a4075dbffb, which licenses them under the GNU General Public License,
version 3. `tec1-mon1b2.rom` joins MON-2 and MON-1B into the 2732 image Talking Electronics supplied. The
images are separate files that Klive's TEC-1 emulator loads; Klive's own code stays under its MIT licence.
The licence's full text ships beside them as `roms/licences/GPL-3.0.txt`; their source is the repository
above at that commit. The details and checksums are kept in `tec1-roms-readme.txt`.

`src/public/roms/tec1-scm18-1f.rom` is the Southern Cross Monitor 1.8's TEC-1F build (`SCM18-TEC-1F.bin`) by
Craig R. S. Jones, from the repository and commit of the Southern Cross Monitor below, under the same MIT
licence.

## The TEC-1G diagnostic ROM by Craig Hart — GPL-3.0

`src/public/roms/tec1g-diags.rom` (shipped as `roms/tec1g-diags.rom`) is DIAGs 1.1, the TEC-1G's hardware
diagnostic ROM (`DIAG-1G_CH24-11.bin`) by Craig Hart, unmodified, from Mark Jelic's TEC-1G repository
<https://github.com/MarkJelic/TEC-1G> at commit f67f3ca5e5ca769a2f0dbad156c9da68532234ab. Its source,
`ROMs/DIAGs/source/` in that repository at that commit, says "Copyright (C) 2023, Craig Hart. Distributed under
the GPLv3 license", and the repository is licensed under the GNU General Public License, version 3. The image is
a separate file that Klive's TEC-1G emulator loads; Klive's own code stays under its MIT licence. The licence's
full text ships beside it as `roms/licences/GPL-3.0.txt`. The details and checksums are kept in
`tec1g-roms-readme.txt`.

## The Small Computer Monitor by Stephen C Cousins — free for non-commercial use

`src/public/roms/rc2014-scm10.rom` (shipped as `roms/rc2014-scm10.rom`) is the Small Computer Monitor 1.0, build R1 for
the RC2014, by Stephen C Cousins, unmodified, from
<https://rc2014.co.uk/wp-content/uploads/2025/06/SCW020_SCM100_20190124.zip>. It is a separate file that Klive's RC2014
emulator loads. **It may be used and passed on for non-commercial purposes only**; Klive's own MIT licence does not cover
it, and whoever sells a copy of Klive has to remove that file. The details and checksums are kept in
`rc2014-roms-readme.txt`. Its notice:

```
**************************************************************
**                     Copyright notice                     **
**                                                          **
**  This software is very nearly 100% my own work so I am   **
**  entitled to claim copyright and to grant licences to    **
**  others.                                                 **
**                                                          **
**  You are free to use this software for non-commercial    **
**  purposes provided it retains this copyright notice and  **
**  is clearly credited to me where appropriate.            **
**                                                          **
**  You are free to modify this software as you see fit     **
**  for your own use. You may also distribute derived       **
**  works provided they remain free of charge, are          **
**  appropriately credited and grant the same freedoms.     **
**                                                          **
**                    Stephen C Cousins                     **
**************************************************************

Thanks to all those who have contributed to this software,
particularly:

Jon Langseth for all the input, testing and encouragement during
the conversion and extension for the LiNC80 SBC1.

Bill Shen for porting to his Z280RC and Z80SBCRC systems.
```

## The Southern Cross Monitor ROM by Craig R. S. Jones — MIT

`src/public/roms/sc-scm18.rom` (shipped as `roms/sc-scm18.rom`) is the Southern Cross Monitor 1.8
(`SCM18-SC.bin`, the 74C923 build) of the Southern Cross Computer, unmodified, from
https://github.com/crsjones/Southern-Cross-Computer-z80. Its source says it contains music and sound code
from the Talking Electronics TEC-1 monitor MON-1 by John Hardy and Ken Stone, and a 16-bit multiply from
Rodnay Zaks' "Programming the Z80". The details and checksums are kept beside it in `sc-roms-readme.txt`.

Its annotations, `src/public/roms/sc-scm18.rom.dis`, carry the labels and comments of the monitor's own
listing (`SouthernCrossSBC_Monitor/SCMonitorV18/SCM18-SC/SCM18-SC.lst` at commit
68b56124612e7f3557c5a530d1bba38b2205aebb of the same repository), under the same licence.

```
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
```

## The Commodore ROMs

`src/public/roms/commodore/*.rom` (shipped under `roms/commodore/`) are system ROMs of Commodore 8-bit
computers and drives (the C64's and VIC-20's BASIC, KERNALs and character ROMs, the 1541's DOS), unmodified. They carry the
copyright of Commodore Business Machines, whose 8-bit software copyrights are today claimed by Amiga
Corporation (Cloanto). They are not covered by the MIT licence above, nor by Klive's own, and **Klive
claims no licence for them**: they are included by the decision of Klive's author, as the VICE emulator
includes them. Klive charges nothing for them; they will be removed on request from a rights holder. The
file list and checksums are kept beside them in `cbm-roms-readme.txt`.

## The ZX Spectrum +2A/+3 ROMs

`src/public/roms/spp3-40-*.rom`, `spp3-41-*.rom` and `spp3-41es-*.rom` (shipped under `roms/`) are
Amstrad's +2A/+3 ROMs (v4.0 English, v4.1 English, v4.1 Spanish), unmodified. They are not covered by
the MIT licence above, nor by Klive's own. Their notice and source are kept beside them in
`spp3-roms-readme.txt`:

```
These ROMs are copyright Amstrad, who allow distribution of the ROMs but
retain the copyright. You may not sell the ROMs or embed the ROMs in
hardware, although it is allowed to sell a product which contains the
ROMs, so long as the charge is being made for the product, not for the
ROMs themselves. The copyright messages in the ROMs must be kept.
```

## The Cambridge Z88 OZ 4.7 ROM annotations — OZ source, GPL v2, used with permission

`src/public/roms/z88v47.rom.dis` (shipped under `roms/`), the annotations of the Cambridge Z88's OZ 4.7
ROM, takes most of its labels, routine descriptions and comments from the OZ project's assembler source
(<https://bitbucket.org/cambridge/oz>, tag `V4.7`, commit `603c979a…`): GPL v2 software by the Cambridge
Z88 developers, among them Gunther Strube, Thierry Peycru and Jorma Oksanen, over the original binary
implementation, (C) 1987, 1988 Trinity Concepts Limited, Protechnic Computers Limited and Operating
Systems Limited. Gunther Strube gave the Klive IDE project this permission, recorded on 2026-11-15:

```
I, Gunther Strube, allow the Klive IDE project to use the Cambridge Z88 OZ
source code to be publicly used in the ROM annotations.
```

The entries taken from the source are marked `source` in the file. The details are kept beside it in
`z88-roms-readme.txt`.

## The P64 reference implementation by Benjamin 'BeRo' Rosseaux — zlib

The Commodore 1541's P64 reader ports to TypeScript, and alters, the reading parts of the P64 reference
implementation (the container, its CRC32s, the range decoder of the pulse streams and the pulse-to-bit
conversion), as VICE carries it in `src/lib/p64/p64.c`. This is an altered version, plainly marked as
such in the derived file, which carries this notice too:

- `src/emu/machines/commodore/P64File.ts`

```
Copyright (c) 2011-2012, Benjamin Rosseaux

This software is provided 'as-is', without any express or implied
warranty. In no event will the authors be held liable for any damages
arising from the use of this software.

Permission is granted to anyone to use this software for any purpose,
including commercial applications, and to alter it and redistribute it
freely, subject to the following restrictions:

   1. The origin of this software must not be misrepresented; you must not
   claim that you wrote the original software. If you use this software
   in a product, an acknowledgment in the product documentation would be
   appreciated but is not required.

   2. Altered source versions must be plainly marked as such, and must not be
   misrepresented as being the original software.

   3. This notice may not be removed or altered from any source
   distribution.
```

## LZ80N by Zsolt Tarczali — MIT

The LZ80N highlighting ports the word lists and rules of the TextMate grammar in LZ80N's Visual Studio Code
extension (<https://github.com/zstarczali/LZ80N>, version 2.1.0), and a test fixture holds a program its compiler
built, with the compiler's runtime in it. The compiler itself is not part of Klive:

- `src/renderer/appIde/project/lz80nLanguageProvider.ts`
- `test/lz80n-int/fixtures/hello.nex.gz`

```
MIT License

Copyright (c) 2026 Zsolt Tarczali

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
```
