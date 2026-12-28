# RC2014 research pack

The hardware and software facts behind `dev/plans/RC2014_PLAN.md`. Every number below has a source. **UNCONFIRMED**
marks what no source read so far settles (collected in §12). **DERIVED** marks what Klive worked out from a cited source
(a reading of a schematic, arithmetic); a test pins each of those once a core exists.

Compiled 2026-12-24, §7.3, §13 and §14 on 2026-12-25. Scope: the official kits Classic II, Mini II (with its CP/M Upgrade Kit),
Pro, Zed / Zed Pro and Zed II / Zed Pro II, and the modules in them, and the DS1302 and YM2149 modules. Other modules, the 8085 CPU module and the kits' predecessors are outside it.

Milestone 0 added the chips' datasheets, the monitor's own archive and the factory images. What a program does comes from its source or its bytes;
**no real board has been asked anything**. §12 lists what is still open.

## 1. Sources

| Short | What | Version |
|---|---|---|
| **WEB** *page* | The designer's site, `https://rc2014.co.uk/<page>/` (Spencer Owen) | read 2026-12-24 |
| **SHOP** *kit* | `https://z80kits.com/shop/<kit>/` | read 2026-12-24 |
| **GH** | `github.com/RC2014Z80/RC2014` at `6eea4589b1b88b1505a2f532d8e87abc9504bf35`, by path. GitHub reports no licence for it | 2026-10-13 |
| **SCH-C2** | `wp-content/uploads/2020/06/classicii_schematic.pdf` | SHA-1 `c2c856c1290c53fa0364880168fea6fd7ddf55d5` |
| **SCH-M2** | `.../2023/08/Mini-II.pdf`, rev 1.1 | `35673d30a8bc7c725ef3432251182a00f425ae05` |
| **SCH-M2C** | `.../2023/09/Mini-II-CPM-Upgrade-Schematic.pdf`, rev 1.1 | `0c65e74040cd035c3674da8d5e2218f8b53ed87f` |
| **SCH-PR** | `.../2017/03/Paged-ROM.pdf` | `d3b635a5bc856dbf0dbfc8ec3d3fc7944bcb9f1c` |
| **JMP** | `.../2017/03/RC2014-Pageable-ROM-Jumper-Settings.pdf` | `5eafd1700694416247b808e5e1087e46d7503a6d` |
| **SCH-64** | `.../2016/09/64kRAM.pdf` | `81220f2fcbd7b72f363ee017fb4ec257b0a5b9be` |
| **SCH-SIO** | `.../2017/06/SIO2.pdf` | `fee1f56bc79e8020a392c453b6cdf0518515fb38` |
| **SCH-CF** | `.../2023/02/CompactFlash2.1Schematic.pdf` | `1c285a7a538c838cea8fd150bc9366a2bc62efc9` |
| **SCH-512** | `.../2018/04/512kROMRAM.pdf` | `ba9a725590c002f35a1d6d74a6e3e03186034227` |
| **SCH-IO** | `.../2016/04/RC2014-IO-Board-v2_2.pdf` | `81fdca5cedea8a41fd564778935e90a96927a1a4` |
| **SCM-UG** | Small Computer Monitor 1.0 User Guide, Stephen C Cousins, edition 1.0.0, 83 pages (`smallcomputercentral.com/wp-content/uploads/2018/05/scmon-v1-0-userguide-e1-0-0.pdf`), by printed page | `794d072bd159a1f5eaa168c44898d3c946b0b67c` |
| **SCM-REF** | Its one-page Reference Sheet (`scmon-v1-0-reference-e1-0-0.pdf`) | `664124b15e79c9cf8d2a71961868acb145d195ff` |
| **SCM-ZIP** | The author's own archive, `rc2014.co.uk/wp-content/uploads/2025/06/SCW020_SCM100_20190124.zip`: notice, sources, builds | `fe9a9225e25f054eaa27c981c43d3f81de823aee` |
| **SCM-CR** | SCM-ZIP `SCMonitor/Source/Copyright.txt` | `13efa07732a5dd075a7ff74ef8c1e98933f5e085` |
| **ACIA-DS** | Motorola MC6850 / 68A50 / 68B50 data sheet, GH `Hardware/MC68C50.pdf` (the file name says C50, its pages MC6850), by printed page | `660f9bbb7fb2e98ad79494d35f0af336f62b5289` |
| **SIO-UM** | Zilog, *Z80 Family User's Manual*, DC 8309-00 (1994), SIO chapters by printed page (E3-3 ... E7-12), bitsavers | `55f5fa37d5038ba08ed1a349a1c4bca59334cd86` |
| **CF-PM** | SanDisk, *CompactFlash Memory Card Product Manual*, rev. 10.1 (2003), farnell.com/datasheets/39782.pdf | `e8c1e7409488b3dd404956cde864ce7182109cf8` |
| **FLASH-DS** | Microchip, *SST39SF010A/020A/040*, DS20005022C | `70ab88f779cc4944820610332a6e39a2d75b9c1b` |
| **M2-AG** | Mini II assembly guide, `.../2023/08/mini-ii-assembly-guide.pdf`, v1.0 | `1e970b4660ad36a1c23e951fd5640d8c2f19aef3` |
| **GS** | Grant Searle, "Grant's 9-chip CP/M computer", `http://searle.x10host.com/cpm/index.html` | read 2026-12-24 |
| **CBIOS** | GH `CPM/SIO2/cbios128.asm`, by line | SHA-1 `65a8fecb708b851fb7308addc4716702f816a887` |
| **WBW** | `github.com/wwarthen/RomWBW` at `9cc8c03275f249f089453a036ecc7915805aaac1`: `LICENSE`, `Source/Images/ReadMe.txt`, `Source/Images/diskdefs`, `Source/HBIOS/{ide,sio,acia,hbios,cfg_RCZ80}.asm`, `Source/HBIOS/Config/RCZ80_std.asm`; and its System Guide, `wwarthen.github.io/RomWBW/SystemGuide/` | read 2026-12-24 |

| **SCH-U2** | `.../2025/09/16C550-Twin-UART-Schematic.pdf`, "16C550 Twin Serial Module v1.1" | `9cbdad7416ed49fd7f01a83b63bc586f2303d64b` |
| **SCH-U1** | `.../2025/03/16550-UART-v1.2.pdf`, the single one | `412636c799db98ad40b2487e243b5ab294b23f53` |
| **UART-DS** | Texas Instruments, *TL16C550C*, SLLS177I | `84fe1ff2a21008ae7d3213be84e78831ab4e6277` |
| **SCH-RTC** | `rc2014.co.uk`, "DS1302 RTC v2.pdf", the clock module's schematic (WEB `ds1302-real-time-clock-module-v2`) | `2eb1fa665f7a116c469c4d6ff91ee5c918b1c566` |
| **RTC-DS** | Maxim, *DS1302 Trickle-Charge Timekeeping Chip* (web.archive.org's copy of datasheets.maximintegrated.com) | `a4c2ed7c5711333f602d3123959b72788fe118a8` |
| **SCH-YM6** | `github.com/electrified/rc2014-ym2149`, schematic Rev 6.1 | `f46d84852cff352405b1a2722a4990867a272ecb` |
| **SCH-YM5** | The same at `4b8af539`, `rc2014-ym2149-schematic.pdf`, Rev 5 | `eae652dac16f80af13d4782782fcc46ff91abff0` |

**Everything here was read for facts** (plan D1). Where a page and a schematic disagree, the schematic wins:
- WEB `rc2014-mini-ii-cp-m-upgrade-kit` says the paging circuit detects a **write** to port 48 or 56. SCH-M2C and SCH-PR
  have no /WR in the decoder: **a read pages the memory as well** (§5).
- WEB `512k-rom-512k-ram-module` speaks of 32K pages. SCH-512 pages in **16K** (§6); 32K is RomWBW's software choice.
- WEB `serial-io` and `rc2014-classic-ii` give the ACIA two ports. SCH-C2 decodes only A7, A6 and A0, so it answers at 64
  addresses (§7).
- SCM-UG p6 says the monitor uses RAM FD00h-FFFFh; SCM-REF says FC00h-FFFFh. Klive takes the larger, FC00h.

## 2. The kits

Common to all: a Z80 at **7.3728 MHz**, no video, no sound, no keyboard. The user sits at a serial terminal at **115,200
baud, 8-N-1** (WEB `rc2014-classic-ii`, SHOP `rc2014-pro`).

| Kit | Form | ROM | RAM | Serial | Storage | Runs | Source |
|---|---|---|---|---|---|---|---|
| **Classic II** | 5 modules on an 8-slot backplane | 8K seen of a 64K chip, by 3 jumpers | 32K | 68B50 ACIA | none | Microsoft BASIC, SCM | WEB, SHOP `rc2014-classic-ii` |
| **Mini II** | single board | 8K or 16K seen of a 128K flash, by jumpers | 32K | 68B50 | none | BASIC (3 variants), SCM (2), CamelForth | WEB, SHOP `rc2014-mini-ii` |
| Mini II + **CP/M Upgrade Kit** | mezzanine board | the same, can be paged out | 64K | 68B50 | Compact Flash | the same, CP/M 2.2 | WEB `rc2014-mini-ii-cp-m-upgrade-kit` |
| **Pro** | 6 modules on the 12-slot Backplane Pro | Pageable ROM, 64K chip | 64K | Z80 SIO/2, two ports | Compact Flash, 64 or 128 MB | BASIC, SCM, CP/M 2.2 | SHOP `rc2014-pro` |
| **Zed**, **Zed Pro** | 4 modules on Backplane 8 / Pro | 512K, paged | 512K, paged | SIO/2 | optional CF or IDE | RomWBW: CP/M 2.2, Z-System | SHOP `rc2014-zed`, `rc2014-zed-pro` |
| **Zed II**, **Zed Pro II** | as Zed; the shop's current versions | 512K | 512K | **16C550** UART, one / two | optional CF, SD, IDE, USB | RomWBW 3.6.0 | SHOP `rc2014-zed-ii`, `rc2014-zed-pro-ii` |
| Micro | single board | as Classic II | 32K | 68B50 | none | BASIC, SCM | WEB `rc2014-micro` |

To a program, a Micro is a Classic II (WEB `rc2014-micro`: "essentially a cut down version of the RC2014 Mini"); its
schematic has not been read.

## 3. Clock and reset

| Fact | Source |
|---|---|
| One 7.3728 MHz crystal clocks the CPU and the ACIA; the SIO's port A too | SCH-C2 Y501, CLK → U401 RX_CLK, TX_CLK; SCH-SIO CLK → RXCA, TXCA |
| The Pro's and Zed's Dual Clock module can also give the CPU 3.6864, 2.4576, 1.8432, 1.2288, 0.9216, 0.6144 or 0.3072 MHz, and the second port another of these. The serial speed follows: 57,600, 38,400, ... 4,800 | WEB `dual-clock-reset-v2-3` |
| The same module has a clock of about 3 Hz and a single-step clock | WEB `dual-clock-reset-v2-3` |
| RESET pulls /RESET low: CPU, SIO, CF, the page counter and the page-enable latch. The **68B50 has no reset pin**: a program resets it by a control word | SCH-C2 SW501; SCH-SIO; SCH-CF; SCH-PR; SCH-512; GH `ROMs/MSBASIC/rc2014.inc` L91 |
| RAM keeps its contents over RESET; BASIC offers a warm start | WEB `rc2014-classic-ii` |
| /WAIT, /NMI and /BUSRQ are pulled high and driven by nothing in these kits; /INT is open to every module | WEB `rc2014-classic-ii`; SCH-M2 R1-R5 |
| **DERIVED**: 20 ms of machine time is exactly 147,456 T-states, and a 10-bit character at 115,200 baud exactly 640 | 7,372,800 / 50; 10 x 64 |

## 4. Memory without paging (Classic II, Mini II)

| Address | Classic II (SCH-C2) | Mini II (SCH-M2) |
|---|---|---|
| 0000-1FFF | ROM: /CE = A15 or A14 or A13. JP201-203 drive the chip's A13-A15 | ROM |
| 2000-3FFF | nothing | ROM: /CE = A15 or A14 or PAGE. JP1 passes A13 through (16K) or not; JP2-5 drive the chip's A13-A16 |
| 4000-7FFF | nothing | nothing |
| 8000-FFFF | RAM: /CS = not A15 | RAM |

Mini II, which jumpers select what (WEB `rc2014-mini-ii`, its two tables; M2-AG p6). The jumpers are **+1**, **2**, **4** and
**8**: the 8K bank number in the 128K chip. Set sideways, the +1 jumper gives 16K.

| Bank | At | Jumpers | Content of `Mini II v1.2.HEX` |
|---|---|---|---|
| 0 | 00000 | none | Microsoft BASIC 4.7c, Phillip Stevens |
| 2 | 04000 | 2 | Microsoft BASIC, Phil Green |
| 6 | 0C000 | 2, 4 | SCM R4, monitor only |
| 8 | 10000 | 8 | CamelForth |
| 12 | 18000 | 4, 8 | Microsoft BASIC, Grant Searle |
| 14, 15 | 1C000, 1E000 | 2, 4, 8; with +1 | SCM R1, twice the same bytes |
| 16K bank 2 | 08000 | 16K, 4 | CP/M monitor (needs the CP/M kit) |
| 16K bank 3 | 0C000 | 16K, 2, 4 | SCM R4 with BASIC and the CP/M loader (CP/M needs the kit) |

Checked against the image's bytes and texts. WEB's map prints the start of bank 14 as "AC000" and the last but one 16K bank
as 8; the image has 1C000 and 6.

Mini II, jumper JP1 out: the 8K repeats at 2000h (**DERIVED**: A13 is then not looked at). The kit's 39SF010 can hold
128K; its /PGM pin is tied high (JP6), so the CPU cannot write it (SCH-M2).

**Reads where nothing answers**: the data bus has no pull-ups on these schematics. The value is **UNCONFIRMED** (Q4).

## 5. The Pro's paging (also the Mini II CP/M kit)

- **Pageable ROM.** Page size 1K to 32K by jumpers, start address in the 64K chip by six more (JMP). Outside the page
  size nothing answers. The ROM is read only while PAGE = 0 (SCH-PR U4B).
- **64K RAM.** 8000h-FFFFh always. The lower chip starts at 0000h, 1000h, 2000h or 4000h by jumpers, and in "paged" mode
  answers only while PAGE = 1 (SCH-64 U5B, JP3; WEB `64k-ram`). For CP/M all jumpers are to the right: full 64K, paged
  (WEB `simple-guide-to-getting-cpm-running-on-rc2014`).
- **DERIVED**: with paging on, a **write** below 8000h while the ROM is in is lost: the lower RAM's /CS is off, not
  only its reads (SCH-64, SCH-M2C U4C).

| Port | Effect | Decoded | Source |
|---|---|---|---|
| **38h** | PAGE flips: ROM out and RAM in, or back | A6 = 0, A5-A3 = 111, M1 high, /IORQ: 38h-3Fh **and B8h-BFh** | SCH-PR U2 (A7 is not connected), U5C, U6A |
| **30h** | PAGE = 0: ROM in | A5-A3 = 110: 30h-37h and B0h-B7h | SCH-PR U5B, U4D |
| RESET | PAGE = 0 | | SCH-PR U5A |

On the Mini II's kit A6 and A7 must both be 0 (SCH-M2C D1, D2), so the mirrors at B0h-BFh are not there. The counter
steps at the **end** of the I/O cycle (the '393 counts a falling edge; SCH-PR U5C inverts Port56) and both reads and
writes step it. It flips; it is not set by the data byte.

GH `CPM/MonitorLoad.z80` shows the use: copy ROM to A000h, jump there, `OUT (38h),A`, copy back down to 0000h, `JP 0`.

## 6. The Zed's 512K ROM + 512K RAM (SCH-512)

Four 16K windows; two 74LS670s hold a page number for each.

| Port | Dir | Effect | Decoded |
|---|---|---|---|
| **78h-7Bh** | OUT | page number of window 0000h, 4000h, 8000h, C000h (A1, A0) | A7 = 0, A6-A4 = 111, A2 = 0: also 70h-73h |
| **7Ch** | OUT | bit 0: 1 = paging on | A2 = 1: 74h-77h, 7Ch-7Fh |

Reads do nothing (/WR enables U5B). A3 is not decoded.

| Page number | What | Why |
|---|---|---|
| 00h-1Fh | ROM pages 0-31 | MA20 = MA19 = 0 → U1 |
| 20h-3Fh | RAM pages 0-31 | MA19 = 1, MA20 = 0 → U2 |
| 40h-7Fh | nothing | MA20 = 1 |
| 80h-FFh | as 00h-7Fh | MA21 goes nowhere |

After RESET paging is off: the 670s' outputs float and R1-R8 pull them low, so **all four windows show ROM page 0**. RESET
does not clear the page numbers; their power-on value is undefined. The flash's /PGM is on /WR, so a program can erase
and write it with the chip's command sequence.

**The flash's commands** (FLASH-DS): writes of AAh to 5555h, 55h to 2AAAh, then the command at 5555h; the chip compares A14-A0.
A0h programs the byte of the next write, 1s to 0s only (20 us); 80h, then AAh, 55h again and 30h at an address erases its 4K sector
(25 ms), or 10h at 5555h the chip (100 ms); 90h shows the ID, BFh at A0 = 0 and B7h at A0 = 1, until F0h. While it works, a read
gives the complement of bit 7 of the byte (0 for an erase) and a bit 6 that changes at each read; writes are ignored. The
times are the datasheet's maxima. RESET does not reach the chip. **DERIVED**: 5555h and 2AAAh are the *chip's* addresses, so on this
board they are in ROM pages 1 and 0, and every window takes part through its own page.

## 7. Serial

### 7.1 The 68B50 ACIA (Classic II, Mini II; SCH-C2 U401, SCH-M2 U6)

- Selected by M1 = 1, A7 = 1, A6 = 0: **80h-BFh**. A0 = 0: control (write), status (read); A0 = 1: data. The usual
  addresses are 80h and 81h.
- /IRQ goes to /INT. **During an interrupt acknowledge nothing drives the bus** (M1 low deselects it): programs use
  IM 1. An IM 2 vector would be the floating bus (Q4).
- CTS and DCD are grounded; RTS goes to the terminal's CTS.
- Register bits, as the BASIC's include file names them (GH `ROMs/MSBASIC/rc2014.inc` L91-121): control 03h master
  reset; bits 0-1 divide by 1, 16, 64; 14h = 8N1, 10h = 8N2; bits 5-6 RTS and the transmit interrupt; bit 7 the receive
  interrupt. Status: 0 RDRF, 1 TDRE, 2 DCD, 3 CTS, 4 FE, 5 OVRN, 6 PE, 7 IRQ. Divide by 64 gives 115,200 baud.
- **Word format**, bits 4-2: 000 7E2, 001 7O2, 010 7E1, 011 7O1, 100 8N2, 101 8N1, 110 8E1, 111 8O1. A change works at once
  (ACIA-DS p8). With 7 bits and parity the received bit 7 is 0 (p6).
- **Bits 6-5**: 00 RTS low; 01 RTS low, transmit interrupt on; 10 RTS high; 11 RTS low and a **break** on the line (p8).
- **Master reset** (bits 1-0 = 11) clears the status except CTS and DCD, holds TDRE at 0, and leaves the other control bits
  alone; after power-on it is required, and until the first one IRQ and RTS stay high (p5, p6, p8). Programs find the chip by
  this: RomWBW writes 03h and wants status **00h**, then 02h and wants TDRE = 1 with CTS = DCD = 0 (WBW `acia.asm`
  L612-639). SCM wants CTS = DCD = 0, resets, then wants TDRE = 1 (SCM-ZIP `Serial6850.asm`).
- **The master reset is not needed in practice**: the factory BASIC (bank 0 of `R0000009.BIN`) writes 96h to the control port
  and nothing before it, and runs on every Classic II. So Klive takes any first control write as the end of the power-on
  reset. **DERIVED** from the ROM's bytes at 00C9h.
- **Transmit**: one data register before the shift register. TDRE falls at the write and rises when the byte moves on: within
  one bit time on an idle line, else when the character before it ends (p7).
- **Receive**: RDRF rises when a whole character has moved to the data register; reading data clears it, and the register
  keeps its value. With RDRF set, a new character is lost and the old one stays (p7).
- **Overrun** shows only **after** the last good character has been read; RDRF stays set until then, and the next data read
  or a master reset clears both (p8-9). FE and PE belong to the character in the register (p8-9).
- **IRQ** = receive interrupt on and (RDRF or overrun or DCD lost), or transmit interrupt on and TDRE. Reading or writing data
  clears it (p6, p9).
- The supplied BASIC uses 8N2 and RTS (GH `ROMs/MSBASIC/README.md`), SCM 8N1 without flow control (SCM-UG p75).

### 7.2 The SIO/2 (Pro, Zed; SCH-SIO)

- Selected at A7-A3 = 10000: **80h-87h** (A2 not decoded). 80h A control, 81h A data, 82h B control, 83h B data
  (C/D = not A0, B/A = A1; WEB `dual-serial-module-sio2`).
- IEI is tied high and IEO goes nowhere: no daisy chain. /M1, /IORQ and /RD are connected, so the SIO sees interrupt
  acknowledges and `RETI`: **IM 2 vectors work**.
- CTS and DCD of both ports are grounded; each RTS goes to its connector.
- **Registers.** WR0's bits 2-0 point at the register of the *next* control access; after it the pointer is 0 again. WR0's bits
  5-3 are commands: 2 reset external/status interrupts, 3 channel reset, 4 interrupt on the next character, 5 reset transmit
  interrupt pending, 6 error reset, 7 return from interrupt (channel A only) (SIO-UM E7-1, E7-2).
- WR1: bit 0 external, bit 1 transmit interrupts, bit 2 status affects vector (**channel B only**), bits 4-3 receive: off, first
  character, all (parity counts as special), all (parity does not); bits 7-5 WAIT/READY, not wired here (E7-3, E7-4).
- WR3: bit 0 receiver on, bit 5 auto enables, bits 7-6 bits per character 00 = 5, 01 = 7, 10 = 6, 11 = 8. WR4: bit 0 parity,
  bit 1 even, bits 3-2 stop bits (00 = synchronous), bits 7-6 clock x1, x16, x32, x64. WR5: bit 1 RTS, bit 3 transmitter
  on, bit 4 break, bits 6-5 transmit bits as in WR3, bit 7 DTR. In asynchronous mode RTS goes high only once the transmitter
  is empty (E7-5 to E7-8).
- RR0: 0 character available, 1 interrupt pending (channel A only), 2 transmit buffer empty (1 after a reset), 3 DCD, 5 CTS,
  6 underrun (1 after a reset), 7 break. RR1: 0 all sent, 4 parity, 5 overrun, 6 framing. RR2, channel B only: the vector
  (E7-9 to E7-12). CTS and DCD are grounded here, so RR0 has **bits 3 and 5 set**.
- **Receive buffer: three characters.** A fourth overwrites the third, which is then marked as overrun. Overrun and parity
  stay until the error reset command; framing goes with its character. RR1 must be read before the data (E4-4, E7-12).
- **Vector**: WR2, or with "status affects vector" bits 3-1 changed: B transmit 000, B external 001, B receive 010, B special
  011, A the same with 1xx. RR2 with nothing pending gives 011 there. Priority: A before B, and in each receive, transmit,
  external (E3-4, E7-3, E7-12).
- The acknowledge puts the cause under service; `RETI`, or command 7, releases the highest one. RESET stops both
  channels, raises RTS and DTR and disables interrupts (E3-3, E7-2).
- **How programs find it.** SCM wants RR0 bits 2, 3 and 5 set in both channels, trying the module's addresses first, then Grant
  Searle's, where 83h is B's *data* (SCM-ZIP `RC2014/!Manager.asm`, `SerialSIO2.asm`). RomWBW writes WR2 = 0 and FFh and
  reads each back through RR2, then writes A5h to "register 12" and wants *not* to read it back: the pointer has 3 bits, so
  that is command 1 and register 4 (WBW `sio.asm` L1048-1105). What RR3-RR7 read is **UNCONFIRMED**; anything but A5h will do.
- **A trap in the factory's SIO/2 BASIC** (bank 0 of `24886009.BIN`): its input and status routines take port B when A = 1
  and nothing sets port B's character counter (8093h) up, so a program with `FOR` waits for a key it does not show. It is the
  ROM's, and does the same on a board. **DERIVED** from 00B3h and 0133h.
- **How programs use it.** SCM polls (WR1 = 0). RomWBW: WR1 = 18h, WR3 = E1h (auto enables), **IM 1** (WBW `sio.asm` L43,
  L994-1004; `cfg_RCZ80.asm` L72). The CP/M BIOS: WR1 = 18h, vector E0h, **IM 2** (CBIOS).
- Port A runs on CLK. Port B runs on CLK too with JP1, else on the bus's CLK2.

### 7.3 The 16C550 (Zed II, Zed Pro II)

Read from SCH-U2, SCH-U1 and UART-DS.

- **Selected** by a 74HCT138 at A7 = 1, A4 = 0, M1 high and /IORQ low; A6, A5 and A3 choose one of 80h, 88h, A0h, A8h, C0h, C8h, E0h
  and E8h by a jumper for each chip. A2-A0 are the register. WEB `16c550-twin-uart` and the module's shop page: as the only serial
  module it is set to 80h. RomWBW looks at 80h, 88h, A0h and A8h (WBW `cfg_RCZ80.asm`). **88h for the Zed Pro II's second chip is
  assumed** (Q12).
- **Clock**: the bus clock (or CLK2, by a jumper), divided by 4 on the board: 1.8432 MHz. The chip's divisor 1 gives 115,200 baud. A bit is
  16 of these clocks, 64 T-states; so a character of 8N1 lasts 640.
- **Interrupts**: both INT outputs go through diodes and a gate to /INT. Nothing gives a vector: IM 1.
- RESET reaches MR. CTS is pulled low (100K) and comes from the connector; DSR and DCD are grounded, RI is high; DTR, OUT1 and OUT2 go
  nowhere. RTS goes to the terminal's CTS.
- **Registers** (UART-DS): 0 RBR / THR, 1 IER (4 bits), 2 IIR / FCR, 3 LCR, 4 MCR (6 bits, bit 5 autoflow), 5 LSR, 6 MSR, 7 SCR; LCR bit 7
  puts the divisor into 0 and 1. Master reset clears IER, FCR, LCR, MCR, sets IIR to 01h and LSR to 60h, and leaves SCR, the
  divisor and the receive buffer.
- **FIFOs**: 16 characters each way with FCR bit 0; IIR bits 7-6 are 11 then. The receive trigger is 1, 4, 8 or 14. An overrun with
  the FIFO on loses the character in the shift register; off, the new one replaces the old.
- **Interrupt causes** by priority: 06h line status (cleared by reading LSR), 04h data at the trigger (by reading below it), 0Ch
  time-out: data, and no traffic for four characters' time (by reading), 02h transmitter empty (by reading IIR or writing THR), 00h modem status.
- **Autoflow** (MCR bit 5 with RTS): the chip raises RTS at the trigger level and lowers it when the FIFO is empty; at the trigger level 14 it
  waits for the 16th character's start.
- **How programs find it**: RomWBW writes the scratch register, then tells a 16550C by its FIFOs and autoflow (WBW `uart.asm`), polls, and uses
  autoflow.

## 8. Compact Flash (Pro, Zed, Mini II CP/M kit; SCH-CF)

- True-IDE mode, 8-bit data. **10h-17h**: data, error/features, sector count, LBA 0-7, 8-15, 16-23, LBA 24-27 with the
  drive bits, status/command (CBIOS L61-74). On the module A7 is not decoded, so 90h-97h answers as well; on the Mini
  II's kit A6 and A7 must be 0.
- INTRQ is not connected: programs poll the status.
- **Status**: 7 BSY, 6 RDY, 5 write fault, 4 DSC, 3 DRQ, 2 corrected, 0 ERR; with BSY set the others mean nothing. **Error**: 7 bad
  block, 6 uncorrectable, 4 sector not found, 2 ABRT (also for an unknown command), 0 general (CF-PM 4-5 to 4-7).
- **Drive/head**: bit 6 LBA, bit 4 the drive, bits 3-0 LBA 27-24. The alternate status and device control registers need
  -CS1, which the module does not drive, so there is **no soft reset** (CF-PM 4-4, 4-7; SCH-CF).
- **Reading**: BSY within 400 ns of the command, then a sector in the buffer, DRQ on, BSY off; the same before each further
  sector. **Writing**: DRQ comes first, then the program fills the buffer; after the last sector BSY stays until the card is done. A
  count of 0 means 256. After success the count register is 0 and the address is the last sector's (CF-PM 4-5, 5-1, 5-12, 5-22).
- **SET FEATURES** (EFh): 01h 8-bit transfers, 81h 16-bit. Power-on and RESET give 16-bit (CF-PM 5-15, 5-16). **DERIVED**: until a
  program sets 8-bit mode, it reads only the low byte of each word. 82h is not in SanDisk's list, so a card may answer
  it with ABRT; the programs here do not look.
- **IDENTIFY** (ECh) goes like a read. Word 0 = 848Ah, 7-8 the size (high word first), 49 bit 9 LBA, 60-61 the size
  (low word first) (CF-PM 5-4 to 5-8).
- **Presence**: SCM's loader writes 5 to the count register and reads it back (SCM-ZIP `SCMon_CPM_loader.asm`). RomWBW does so with
  AAh and 55h in two LBA registers, sets 8-bit mode, sends IDENTIFY, and asks for a second drive too. For that one it wants RDY = 0
  or a failure; if so it tries A1h and takes no DRQ as "nothing there". It reads word 83 bit 2 as "Compact Flash"
  (WBW `ide.asm` L1575-1830, L905-930).
- **All the commands used**: EFh, 20h, 30h, ECh, plus RomWBW's A1h; SCM's test programs add 90h, the self-diagnosis (SCM-ZIP
  `CompactFlash_Generic.asm`). All transfers are one sector.
- What CP/M's BIOS uses (CBIOS L77-82, L258-268): SET FEATURES EFh with 01h (8-bit) and 82h (no write cache), READ
  SECTORS 20h, WRITE SECTORS 30h, one sector at a time.
- The LED is the card's activity line (DASP).

## 9. CP/M 2.2 on the card

GS and CBIOS L114-170, L901-943:

- LBA = drive x 16384 + track x 32 + sector: each drive has 512 tracks of 32 sectors of 512 bytes, 8 MB.
- 4K blocks, 512 directory entries, extent mask 1. **A: has one reserved track** (the system); the others none.
- 128 MB card: A: to O: 8 MB, P: 2 MB. 64 MB card: A: to G: 8 MB, H: 5 MB. No partition table. In blocks of 4K, the BIOS says
  2044 for A:, 2048 for the others and 512 for P:, or 1280 for H: on the smaller card; 240 (F0h) in the allocation byte keeps four blocks for each directory
  (CBIOS L140, L152, L165: DSM 2043, 2047, 511, 1279).
- **DERIVED**: an 8 MB drive has exactly the layout of the Z80-MBC2's CP/M 2.2 disks, which `src/common/diskfs/cpmfs.ts`
  reads and writes today (`dev/research/z80-mbc2/README.md` §6.2). The last, shorter drive has the same layout and fewer blocks.
- CCP at D000h, BDOS entry base CCP + 0806h, BIOS at CCP + 1600h (CBIOS L18-20). The ACIA's version has not been read.
- To start it from the Pro's or Mini II's CP/M ROM: press Space at the prompt, then `X`, `Y` (WEB
  `rc2014-mini-ii-cp-m-upgrade-kit`). From an SCM with the CP/M loader: `CPM` (SCM-UG p41).

**Two card images** are in GH: `CPM/CPM 128MB inc transient apps.zip` for the ACIA (Mini II's kit) and
`CPM/CPM Inc Transient Apps SIO2.img.zip` for the SIO (Pro). Each unpacks to 129,540,608 bytes, 253,009 sectors, so P: is
short. Their directories are where the formula above puts them: `DOWNLOAD.COM` on A:, nine programs on C:.

**RomWBW** (WBW): file systems of 8 MB, "slices", up to 256 on a disk. `hd512`: 512 directory entries, slices from the
first sector, no partition. `hd1k`: 1024 directory entries, inside an MBR partition of type 2Eh. A slice is
16,640 sectors in `hd512`, 256 of them reserved, slice n at sector 16,640 x n; in `hd1k` 16,384 sectors, 32 reserved, slice n at
2,048 + 16,384 x n, the partition starting at 1 MB (WBW `diskdefs` L381-507). ROM banks are 32K; the upper 32K is common, and the proxy of its HBIOS is at FE00h-FFFFh.

The standard ROM for these kits is `RCZ80_std.rom`: 7.3728 MHz, 115,200 8N1 with RTS, paging at 78h-7Ch, IM 1. It also
looks for a clock chip at C0h, and it keeps its settings **in that chip's RAM, not in the flash**; without one it uses its defaults
(WBW `cfg_RCZ80.asm` L71-85, `hbios.asm` NVR_INIT). It drives LEDs and **reads switches at port 0**
(`RCZ80_std.asm` FPLED_ENABLE, FPSW_ENABLE), so the Digital I/O module's buttons are its boot switches.

## 10. Digital I/O module (optional; SCH-IO)

Eight LEDs behind a latch (write) and eight push buttons (read; 1 = pressed), each at port 0, 1, 2 or 3 by a jumper; 0 is
usual. Fully decoded: A7-A2 must be 0. The latch has no reset. SCM shows its self-test there at every RESET, leaves bit 0 on when it finds no
serial chip, and uses the port as the default of its port functions (SCM-UG p76; SCM-REF).

## 11. ROMs, and who owns them

GH `ROMs/Factory/README.md` names the 64K images by their eight 8K banks, one character each: **0** empty; **R** BASIC,
32K, ACIA; **K** BASIC, 56K, ACIA; **1** CP/M monitor, ACIA; **2** BASIC, 32K, SIO/2; **4** BASIC, 56K, SIO/2; **6** CP/M
monitor, SIO/2; **88** SCM with BASIC and the CP/M loader, pageable, any of the two chips; **9** SCM, any ROM, any RAM,
any of the chips. The Classic II has `R0000009`; `24886009` is the one with SIO/2 parts. Which image the Pro ships is Q3.

| Software | Owner and terms | Source |
|---|---|---|
| **SCM 1.0** (bank "9") | Stephen C Cousins. Free for **non-commercial** use if the notice stays and he is credited; derived works free of charge, credited, under the same freedoms | SCM-CR |
| **BASIC** 4.7 (R, K, 2, 4) | (C) 1978 Microsoft, from the NASCOM; Grant Searle's changes for non-commercial use only; Phillip Stevens's under MPL 2.0 | GH `ROMs/MSBASIC/bas32k.asm` header |
| **CP/M monitor and BIOS** | Grant Searle: personal use; publishing elsewhere needs his permission; no commercial use | GS |
| **CP/M 2.2** | Digital Research and its successors. GH keeps a letter of 2022 (`ROMs/CPM-IDE/docs/BryanSparks-CPM-20220707.pdf`), not read | Q6 |
| **RomWBW** | AGPL-3.0, with third-party programs in its images | WBW `LICENSE` |
| **CamelForth** (Mini II) | not read | Q6 |
| The factory images | "Copyright of their respective owners" | GH `ROMs/Factory/README.md` |

### SCM 1.0 as Klive needs it

- **The bytes.** The archive's build `SCMonitor-v100-R1-RC2014-08k-ROM.hex`, padded with FFh to 8K, has SHA-1
  `d71afa985c4dcc25536b6597a099dabc815a8eb2`. It is byte for byte bank "9" of `R0000009.BIN`, `R0001009.BIN` and
  `24886009.BIN`, and banks 14 and 15 of the Mini II's chip. "88" is the build **R4**: 16K, with BASIC and the CP/M loader, so
  it holds Microsoft's code and cannot ship. R1 has neither.
- Its configuration puts its data at FC00h-FFFFh (SCM-ZIP `RC2014/Config.asm`), which settles §1's difference.
- **DERIVED**: it looks for a second ACIA at 40h, where nothing answers. If an undriven read gave 00h, it would find one there; with
  FFh it does not (`Serial6850.asm`, the CTS and DCD test).

- 8K, 0000h to about 1E00h; RAM from FC00h (§1). It uses **no interrupts** (SCM-UG p6) and finds the serial chip itself.
- Prompt `*`. `G <address>` starts a program; `RET` comes back to the monitor (SCM-UG p22). A one-letter command needs no
  space, and parameters are hexadecimal (SCM-UG p7). With no address, it uses the PC the `R` command shows.
- API: `LD C,function`, `RST 30h`. 01h input a character (waits), 02h output, 03h status, 06h output a string at DE, 07h
  new line, 0Ah delay DE ms. RST 08h output, 10h input, 18h status (SCM-REF).
- **RST 28h is its breakpoint**; one breakpoint, in RAM only (SCM-UG p14). RST 38h, NMI and the RSTs go through a jump
  table that API 09h changes.
- An Intel HEX file sent to the prompt is loaded, and the monitor answers "Ready" or "File error" (SCM-UG p31).

**A trap of names:** Klive's Southern Cross has another "SCM", the *Southern Cross Monitor* 1.8. Klive's code, menus and
docs write "Small Computer Monitor" in full.

## 12. Open questions

| # | Question | Settle by |
|---|---|---|
| Q3 | The Pro's factory ROM and jumper settings; the Zed's RomWBW version | the assembly guides; the designer |
| Q4 | What an undriven read gives, and an IM 2 acknowledge with the ACIA | a program on a board. Until then FFh, assumed; SCM's search for a second ACIA speaks for it |
| Q5 | How long a CompactFlash card stays busy | no fixed answer (CF-PM 5-1 gives only limits: DRQ for a write within 700 us); one assumed constant |
| Q6 | Terms of CP/M 2.2 today and of CamelForth | only if Klive should ship them |
| Q11 | What the CF answers for a second drive that is not there, and the SIO's RR3-RR7 | a program on a board. Assumed: status 00h; 00h |
| Q12 | Which address the Zed Pro II's second UART is jumpered to | its build guide. Assumed: 88h, the next one RomWBW looks at |

Settled in milestone 0: Q1 (§6, §7, §8), Q2 (§11), Q7 (§8), Q8 (§9), Q10 (§4). Settled later: Q9 (§7.3).

The designer's site has a page on AI (WEB `ai-policy`). It leaves people free to use it, but asks **not to be sent
AI-written questions**. Questions for him are the project author's to write and send. **Never write to him, to Stephen
Cousins or to the RC2014 group without asking the project author.**

## 13. DS1302 clock module (optional; SCH-RTC, RTC-DS)

Port **C0h** (or 0Ch by a jumper), fully decoded. OUT writes a latch that RESET clears: bit 7 the data line, bit 6 the clock line, bit 5
1 = the chip drives the data line (/WE), bit 4 the chip enable. IN gives the data line in bit 0.

- A transfer: CE high, a command byte, then data, bit 0 first. The chip takes a bit at the clock's rising edge and gives one at its falling
  edge. CE low ends it. Command: bit 7 = 1, bit 6 = 1 RAM / 0 clock, bits 5-1 the address, bit 0 = 1 read; address 31 is a burst.
- Clock registers 0-6: seconds (bit 7 = halt), minutes, hours (bit 7 = 12-hour mode, bit 5 PM), date, month, day of the week, year, BCD; 7
  write protect (bit 7), 8 the trickle charger. A burst write of the clock must have all eight bytes. A read shows the time as it was at its start.
- 31 bytes of RAM, kept by the battery with the time.
- RomWBW looks for it at C0h, shows the date, and keeps its settings in the RAM (WBW `dsrtc.asm`; §9).

## 14. YM2149 sound module (optional; SCH-YM5, SCH-YM6)

The `electrified` module on GitHub. Two revisions matter to a program:

| Revision | Select | Write | Read | Decoded |
|---|---|---|---|---|
| **5** | D8h | D0h | D8h | A7-A5 = 110, A4 = 1, A1 = 0; A3 chooses the two; A2 and A0 not |
| **6.1, MSX** | A0h | A1h | A2h | A7-A4 by jumpers, A3 = A2 = 0 |
| **6.1, ColecoVision** | 50h | 51h | 52h | the same |

- Clock: the bus clock divided by 4 (or 2, by a jumper); /SEL high. RESET reaches the chip.
- **Audio out**: left = B through 1K and C through 1K6; right = A through 1K and C through 1K6. **DERIVED**: C is 1/1.6 as loud as A or B.
- RomWBW's mode `AYMODE_RC2014` is Revision 5's ports. Its standard ROM for these kits has no sound driver (`RCZ80_std.asm`
  AYENABLE), but its `TUNE.COM` finds the module by itself.
- A0h is also the 68B50's (§7.1): the MSX ports do not fit the Classic II and the Mini II. **DERIVED**.
