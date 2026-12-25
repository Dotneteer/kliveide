RC2014 ROMs (rc2014-*.rom)

The RC2014 is a Z80 computer kit of plug-in modules by Spencer Owen
(RFC2795 Ltd). Klive ships one ROM image for it, unmodified.

Small Computer Monitor 1.0
--------------------------

  rc2014-scm10.rom  The Small Computer Monitor by Stephen C Cousins,
                    version 1.0, build R1 for the RC2014, 8K
                    8192 bytes  CRC32 e8745176
                    SHA1 d71afa985c4dcc25536b6597a099dabc815a8eb2

It is not the monitor of the Southern Cross that Klive also ships
(sc-scm18.rom): that one is the Southern Cross Monitor.

Source: https://rc2014.co.uk/wp-content/uploads/2025/06/
SCW020_SCM100_20190124.zip, file SCMonitor/Builds/
SCMonitor-v100-R1-RC2014-08k-ROM.hex, padded with FFh to the 8K of the chip.
The archive holds its assembly source. The size and the CRC32 are checked by
test/machines/rc2014-rom-images.test.ts.

NON-COMMERCIAL USE ONLY. Its author allows the use and the distribution of
this file for non-commercial purposes, with the notice below and with credit
to him. Klive is free and open source, and its own licence (MIT) does not
cover this file. Whoever sells a copy of Klive has to remove the file.

The notice, as it is in the archive (SCMonitor/Source/Copyright.txt):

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

Not shipped
-----------

The kits' own ROM chips hold Microsoft BASIC, a CP/M loader by Grant Searle,
CamelForth or RomWBW. Klive ships none of them: choose your own image with
Machine | RC2014 | ROM.
