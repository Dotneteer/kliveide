# Z80-MBC2 research pack

The hardware and firmware facts behind `dev/plans/Z80_MBC2_PLAN.md`. Every number below has a source. **UNCONFIRMED**
marks what no source settles (collected in §15). **DERIVED** marks what Klive worked out from a cited source (a reading
of the schematic, a consequence of the firmware's code); a test pins each of those once a core exists.

Compiled 2026-12-22. Scope: the Z80-MBC2 board A040618 with the standard firmware **IOS S220718-R290823** and its SD
image **SD-S220718-R290823-v2**, the optional RTC, SD and GPIO parts, and the uTerm terminal. IOS-LITE, the ATmega1284
builds, the 20 MHz overclock and third-party firmware forks are outside it.

## 1. Sources

The project's files are cited from **one commit** of the designer's repository, `github.com/SuperFabius/Z80-MBC2` at
`b5a17c5fc72f5fabdd1d85a4157485af5ec21c16` (the head on 2026-12-22; last push 2024-04-28).

| Short | What | SHA-1 |
|---|---|---|
| **IOS** | `S220718-R290823_IOS-Z80-MBC2.ino`, 2801 lines, by line; inside `S220718-R290823_IOS-Z80-MBC2.zip` | zip `4e919e545c7eb627b2e2583fc44907317e1b8283` |
| **SCH** | `A040618 - SCH.pdf`, KiCad 4.0.7, 2018-07-25: sheet 2 "Base System", sheet 3 "Options"; by part reference | `298329e20293dc14766e551888aa8d65be09320f` |
| **UM** | `Z80-MBC2 User Manual - D081023-R280424.pdf`, 66 pages, by the printed page number | `2d4b164890135b58eb5292194915dbb365333eb9` |
| **SD** | `SD-S220718-R290823-v2.zip`, by path inside it | `fef52bbde4702338bde93a0e26ea93d35bb24de7` |
| **IL** | `SD/src/S200718 iLoad.asm`, by line | in SD |
| **CB22** | `SD/src/CPM_22_Custom_BIOS/BIOS CPM22 - S030818-R120923.asm` | in SD |
| **UT** | uTerm's project page, `hackaday.io/project/165325-uterm`; firmware notes and `ansi.c` in `github.com/gdampf/uTerm` (`STM32F030F4/Firmware/ChibiTerm/`) | read 2026-12-22 |

**Everything here was read for facts.** IOS is GPL-3.0; nothing is copied from it but opcode numbers, names, bit
positions and limits, in Klive's own words (plan D1).

**Errors found in the documents** (the code that runs and the schematic win):
- IOS L829/L840 comment "0 = low or 1 = high" for the clock is backwards: L313, L421-427 and the timer formula at L821
  give 0 = 8 MHz, 1 = 4 MHz.
- IOS L1305 gives physical bank 2 as "0x01000 to 0x17FFF"; it is 10000h-17FFFh.
- IOS L1403-1404 have the two comments (Systick, serial Rx) swapped; the code follows L1342-1345.
- IOS L82-85 and L1481 say the GPIO write opcodes are ignored in SPP mode. **The code does not do that**: L974-1068 test
  only `moduleGPIO`, never `SPPmode`. Klive follows the code.
- IOS L1489 computes AUTOFD as `(!ioData) & 1`, so *any* nonzero byte, not just bit 0, turns it on.
- `SD/UCSD_Pascal/readme.txt` describes an older menu and Disk Set 2; this IOS boots UCSD Pascal as Disk Set 3
  (IOS L667-670).

## 2. The machine in one paragraph

A CMOS Z80 at 4 or 8 MHz with 128K of static RAM, **no ROM and no I/O chip**. An ATmega32A runs the firmware "IOS": it
makes the Z80's clock and reset, loads the first program into RAM by feeding instructions to the Z80, and answers
**every** I/O cycle while a flip-flop holds the Z80 in WAIT. The Z80 sees two ports. Behind them IOS offers numbered
operations ("opcodes"): a serial terminal, disks kept as files on an SD card, RAM banking, a real-time clock, 16 GPIO
pins, an LED and a key. It has no display and no keyboard of its own: its user sits at a serial terminal. It runs
Basic, Forth, CP/M 2.2 and 3, QP/M, UCSD Pascal, Collapse OS and Fuzix (UM p5, p25, p65).

## 3. Clock and reset

| Fact | Source |
|---|---|
| The Z80's clock comes from the ATmega's Timer 2: `16 MHz / ((OCR2 + 1) * 2)`: **8 MHz** or **4 MHz** | IOS L819-829; SCH Y1 16 MHz, U3 pin 21 (CLK) |
| The speed is chosen in the boot menu and kept in EEPROM byte 13 (1 = low, 0 = high); a value above 1 (a blank EEPROM) becomes 1 = 4 MHz | IOS L234-235, L421-427, L575-578 |
| The clock is started at every boot, after the program is loaded; it never changes while a program runs | IOS L817-858 |
| **RESET (SW2) resets the ATmega**, which holds the Z80 in reset, runs the whole boot again and then releases it | SCH SW2 → SYS_RES → U3 pin 9; IOS L368-374, L858 |
| **RAM keeps its contents over RESET**; only the bytes the boot loads are written. Basic's warm start depends on it | IOS has no RAM clear; `SD/src/S210718 uBIOS + BASIC/S210718.asm` tests a "basicStarted" byte and offers "Cold or warm start (C/W)?" |
| At power-on the RAM's contents are undefined | static RAM; **DERIVED** |
| After reset, the Z80's registers hold what the loader left (HL = the byte after the last one loaded); SP is not set. A program must set its own stack | IOS L2506-2573; **DERIVED** |

## 4. Memory

SCH: U4 TC551001-70 (128K x 8), U1A/U1B 74HC00, D8/D9; IOS L1266-1335.

| Z80 address | What answers |
|---|---|
| 8000-FFFF | Physical bank 1, always ("common fixed bank") |
| 0000-7FFF | The bank SETBANK chose: OS bank 0 → physical 0; OS bank 1 → physical 2; OS bank 2 → physical 3 |

- After RESET: OS bank 0 (IOS L403-407). An OS bank number above 2 changes nothing (IOS L1313, L1315-1334).
- The board has a fourth setting (logical bank 0), which would show the common bank in both halves; IOS never selects it
  after the boot (IOS L1293, L1309-1310).
- The whole address space is RAM and writable. There is no write protection and no hole.
- **DERIVED** check of the wiring: RAM_A15 = A15 OR NOT BANK0 (U1A, U1B); RAM_A16 = BANK1, pulled low by D9 while A15 = 1.
  This gives exactly the table of IOS L1289-1296.

## 5. The Z80's I/O

### 5.1 Decoding
Only **A0** is looked at (SCH: A0 is the one address line wired to U3; IOS L878, L1579). So every even port is port 0
and every odd port is port 1; the upper byte is ignored.

| Port | Direction | What it does | Source |
|---|---|---|---|
| 1 | OUT | **STORE OPCODE**: keeps the byte as the operation to run; clears the byte counter | IOS L936-940 |
| 0 | OUT | **EXECUTE WRITE**: gives one data byte to the stored operation | IOS L941-1562 |
| 0 | IN | **EXECUTE READ**: takes one data byte from the stored operation | IOS L1625-1977 |
| 1 | IN | **SERIAL RX**: takes a received character, **without** any opcode, leaving the stored one as it is | IOS L1584-1624 |

- After a one-byte operation the stored opcode becomes **FFh**, "no operation": the program stores it again each time.
  Multi-byte operations keep it until they are complete: writes 0Ah and 0Ch, reads 84h and 86h (IOS L1560, L1975).
- A read with a write opcode stored (or the reverse, or an unknown one) does nothing, returns **00h** on a read, and still
  sets the opcode to FFh (**DERIVED**: `ioData = 0` at L1580, no matching `case`, then L1975/L1560).

### 5.2 The write operations (IOS L894-914)

| Op | Name | Bytes | What it does |
|---|---|---|---|
| 00h | USER LED | 1 | bit 0: 1 = on |
| 01h | SERIAL TX | 1 | sends a character; **the Z80 waits while the transmit buffer is full** (L1884-1885) |
| 03h, 04h | GPIOA, GPIOB write | 1 | the MCP23017 register, if the GPIO option is fitted |
| 05h, 06h | IODIRA, IODIRB | 1 | the same |
| 07h, 08h | GPPUA, GPPUB | 1 | the same |
| 09h | SELDISK | 1 | 0-99: opens `DSxNyy.DSK` (x = the current Disk Set, yy = the number). Above 99: error 16 |
| 0Ah | SELTRACK | 2 | low byte, high byte; 0-511 |
| 0Bh | SELSECT | 1 | 0-31 |
| 0Ch | WRITESECT | 512 | writes the sector; written to the card in 32-byte pieces and finalised at byte 512 |
| 0Dh | SETBANK | 1 | the OS bank, 0-2 (§4) |
| 0Eh | SETIRQ | 1 | bit 0: serial Rx interrupt; bit 1: Systick interrupt |
| 0Fh | SETTICK | 1 | the Systick period in ms, 1-255; 0 is ignored; 100 after reset |
| 10h | SETOPT | 1 | bit 0: CP/M's warm boot message |
| 11h | SETSPP | 1 | turns the GPIO port into a parallel printer port, until RESET; pulses INIT |
| 12h | WRSPP | 1 | sends a byte to the printer (STROBE pulse); no check that it is ready |

02h is not defined.

### 5.3 The read operations (IOS L919-932)

| Op | Name | Bytes | What it returns |
|---|---|---|---|
| 80h | USER KEY | 1 | 1 = pressed |
| 81h, 82h | GPIOA, GPIOB read | 1 | the pins; 00h without the GPIO option |
| 83h | SYSFLAGS | 1 | bit 0 Autoexec on; bit 1 RTC found; bit 2 a received character waits; bit 3 the last SERIAL RX found nothing; bit 4 warm boot message on |
| 84h | DATETIME | 7 | seconds, minutes, hours, day, month, year (0-99), temperature in °C (two's complement); binary, not BCD. All 00h without an RTC |
| 85h | ERRDISK | 1 | the last disk error (§6.3) |
| 86h | READSECT | 512 | the sector; 00h bytes after an error |
| 87h | SDMOUNT | 1 | mounts the card and returns the result **itself**, not through ERRDISK |
| 88h | ATXBUFF | 1 | free bytes in the transmit buffer |
| 89h | SYSIRQ | 1 | bit 0 serial Rx, bit 1 Systick caused an interrupt; **reading clears both** |
| 8Ah | GETSPP | 1 | 00h, or bit 0 = 1 with ACK, BUSY, PAPEREND, SELECT, ERROR on bits 3-7 |

### 5.4 Serial receive
- No character waiting returns **FFh** (L1614-1620). To tell it from a received FFh, a program reads SYSFLAGS bits 2-3.
- There is **no handshake**: characters that arrive while IOS's receive buffer is full are lost (UM p38-40: a 50-90 ms
  delay per line for iLoad; a 128-byte buffer for XMODEM). IOS announces a buffer of 128 or more at boot (L464-465).
- 8 data bits, no parity, 1 stop bit (**DERIVED**: `Serial.begin(baud)`'s default, L461). Speeds: 600, 1200, 2400, 4800, 9600,
  19200, 28800, 38400, 57600, **115200** (default), kept in EEPROM byte 15 (L237, L453-461, L2126-2145).

### 5.5 WAIT
Every I/O cycle **and every interrupt acknowledge** sets the flip-flop U1C/U1D (/IORQ on its set input), which pulls /WAIT;
IOS serves the cycle, then releases the Z80 through a short BUSREQ (SCH U1C, U1D; IOS L1564-1568, L1981-1988, L2012-2016).
How long a service takes depends on the operation and the ATmega's code, and **no source gives numbers** (**UNCONFIRMED**, Q2).

## 6. Disks

### 6.1 The card
FAT16 or FAT32, SDSC or SDHC (UM p35). IOS uses files in the **root folder** only, read and written with Petit FatFs,
which cannot create, extend or rename a file (IOS L28-46, L216, L2595-2679; **DERIVED** for the write limits, from Petit
FatFs's documented restrictions).

| File | Purpose | Loaded at | Source |
|---|---|---|---|
| `BASIC47.BIN` | Basic | 0000h | IOS L171, L182 |
| `FORTH13.BIN` | Forth | 0100h | L172, L183 |
| `CPM22.BIN` | CP/M 2.2 (Disk Set 0) | D1E0h (`CBASE` D200h - 32) | L173, L184-185 |
| `QPMLDR.BIN` | QP/M loader (1) | 0080h | L174, L186 |
| `CPMLDR.COM` | CP/M 3 loader (2) | 0100h | L175, L187 |
| `UCSDLDR.BIN` | UCSD Pascal (3) | 0000h | L176, L188 |
| `COS.BIN` | Collapse OS (4) | 0000h | L177, L189 |
| `FUZIX.BIN` | Fuzix (5) | 0000h | L178, L190 |
| `AUTOBOOT.BIN` | the user's program | 0000h | L179, L191 |
| `DSxNyy.DSK` | disk yy of Disk Set x | — | L180 |
| `DSxNAM.DAT` | the Disk Set's name, shown in the menu | — | L181, L2783-2799 |

### 6.2 A disk file
512 tracks of 32 sectors of 512 bytes, **8,388,608 bytes**; the file offset is `((track << 5) | sector) * 512` (IOS
L1081-1083, L1238, L2678). A shorter file works until its end is reached (error 19): UCSD Pascal's are 1,261,568 bytes
and start at disk 20.

CP/M layout (SD `cpmtools/diskdefs`; CB22's DPBs): 4K blocks, 512 directory entries, no skew, extent mask 1, 16-bit
block numbers. Reserved tracks: **one** on CP/M 2.2's and QP/M's disk 0 and on **every** CP/M 3 disk; **none** on
CP/M 2.2's disks 1-15. **Checked:** reading the directories of `DS0N00`, `DS0N01`, `DS1N00` and `DS2N00` at these offsets
lists sensible files.

**Observed on the card's own disks** (all 52, read 2026-12-22; `test/mbc2-hw/cpm-files.test.ts` checks the first three):
- CP/M 3's disks have the reserved track on disks 1-15 too, so where the directory starts tells the layout, on every disk.
- A UCSD disk is 1,261,568 bytes; the Collapse OS disk starts with `Collapse OS` and a zero; the Fuzix disk's second
  sector from sector 4096 starts with C6h 31h.
- Entries that are not files: user 32, a disk label, first on disks 1-15 of Sets 0 and 1 and on all of Set 2; user 33,
  every fourth entry on Set 2 (CP/M 3's date stamps: 10 bytes for each of the three entries before it, dates first);
  user 31, one `TIMDAT` file on each Set 1 disk (QP/M's dates).
- S1 (byte 13) holds values such as 10, 53, 87 and 103 on many files; what they mean was not found. S2 is 0 on all.
- CP/M 3 shows no date in `DIR [FULL]` for an entry whose 10 stamp bytes are 0 (observed on Klive's core).

### 6.3 Errors (IOS L1770-1786)
0 none; 1 DISK_ERR; 2 NOT_READY; 3 NO_FILE; 4 NOT_OPENED; 5 NOT_ENABLED; 6 NO_FILESYSTEM; 16 illegal disk; 17 illegal
track; 18 illegal sector; 19 unexpected end of file. 19 is also the value after reset (L343).

- SELTRACK (at its second byte) and SELSECT **overwrite** the error with 0, 17 or 18 (L1148-1159, L1186-1197), so a failed
  SELDISK is lost unless ERRDISK is read before them. The sector is judged first: a bad sector gives 18 whatever the track.
- READSECT and WRITESECT with an error pending transfer nothing. WRITESECT then never returns the opcode to FFh by itself
  (L1245-1262: the reset is inside the no-error branch; L1560 excludes 0Ch); READSECT does, at byte 512 (L1851-1854).

### 6.4 When the card is needed (**DERIVED**, and what the plan's §3.3 rests on)
A read cannot start before its opcode is stored, and selecting another disk, track or sector replaces that opcode. So
what READSECT will read is **fixed at the moment 86h is stored**, one instruction before the first `IN` that needs the
data. The same holds for SDMOUNT (87h). SELDISK opens its file on an `OUT`, and WRITESECT finishes on its 512th `OUT`.

## 7. Interrupts (IOS L1337-1405, L1890-1933, L1990-2030, L2058-2068)

- One line, /INT, with two sources: a received character, and the Systick timer. /NMI is tied to +5 V (SCH U2 pin 17): the
  board **has no NMI**.
- **Serial Rx**: /INT goes low when a character waits, the interrupt is enabled, and the program has done a SERIAL RX read
  since the last one. The acknowledge cycle raises /INT; no new one comes until the next SERIAL RX read.
- **Systick**: /INT goes low each time the period has passed.
- A SERIAL RX read raises /INT **whatever caused it** (L1621): a Systick interrupt not yet accepted is withdrawn, with its
  SYSIRQ bit still set.
- SYSIRQ's bits: Rx is cleared by a SERIAL RX read or by SYSIRQ; Systick by SYSIRQ only.
- Both are off after reset, except that booting Basic turns Rx on, and booting Fuzix turns on both (L641, L680-681).
- IOS is written for **IM 1** (L1366-1372). During the acknowledge nothing drives the data bus but the ATmega's pull-ups, so
  IM 0 and IM 2 would read FFh (**DERIVED**, L396-397, L1997-2017).
- **An interrupt between STORE and EXECUTE breaks the operation** if its handler uses an opcode, since there is one stored
  opcode. The program must disable interrupts around every operation (L1393-1399).

## 8. The boot (IOS L350-859)

1. Z80 in reset; USER key sampled: held means "show the menu". The uTerm is reset (MCU_RTS low 100 ms, L415-419).
2. EEPROM settings are read, invalid ones replaced (§9). The banner and the system lines go to the serial port (L460-482).
3. The menu, if the key was held **or the stored boot mode is invalid** (a new board): 0 no change, 1 Basic, 2 Forth,
   3 load/set OS (cycles through the Disk Sets), 4 Autoboot, 5 iLoad, 6 clock speed, 7 CP/M Autoexec, 8 serial speed,
   9 set the RTC (only with one). 1-5 are remembered as the boot mode; 6-9 change a setting and boot the stored mode
   (L491-621).
4. If the start address is not 0000h, `JP start` is written at 0000h **first**; then the file is loaded from the start address
   up (L699-810). A card error is shown and retried on a key press.
5. Received characters are thrown away, the clock starts, the Z80 is released (L817-858).

iLoad (UM p38-39; IL): waits for Intel HEX on the serial line, loads it, jumps to **the first address in the stream**.
It sits at FCF0h-FF79h and refuses records at FCF0h or above ("address violation"). After an error it halts. It swallows
waiting input before the jump (IL L103-106).

## 9. Kept settings (the ATmega's EEPROM, IOS L232-237)

| Byte | What | If invalid |
|---|---|---|
| 10 | boot mode 0-4 | the menu is shown |
| 12 | CP/M Autoexec | off |
| 13 | clock: 1 = 4 MHz, 0 = 8 MHz | 4 MHz |
| 14 | Disk Set 0-5 (`maxDiskSet` = 6, L240) | 0 |
| 15 | serial speed index | 115200 |

"Baud recovery": holding USER for 3 s more in the menu puts the speed back to 115200, if it was another (L2072-2122; UM p33).

## 10. Lights and keys (SCH sheets 2 and 3)

| Part | Shows |
|---|---|
| D1 HALT | /HALT low |
| D2 DMA | /BUSACK low |
| D3 IO_OP | the WAIT flip-flop is set |
| D4 IOS | the WAIT_RES line high: steadily on while a program runs, blinking in the menu (IOS L137-138, L697, L2096-2101) |
| D5 USER | the USER LED operation |
| D11 SD | on the SD module's connector |
| SW1 USER, SW2 RESET | the two keys |

## 11. Options

- **RTC**: a DS3231 at I2C 68h. If its oscillator has stopped, the boot asks to set it to IOS's compile time (L2210-2285).
- **GPIO** ("GPE"): an MCP23017 at I2C 20h, 16 pins on J7; interrupt outputs not connected (SCH U5). When it is found,
  pull-ups are turned on for GPA0 and GPA2 (L437-451).
- **SPP adapter**: a Centronics port on the GPIO pins, §11.1.
- **uTerm**: a VT100-like terminal on the serial port, 115200 baud, US keyboard, **80 columns x 30 rows** (UT). Its firmware
  knows cursor keys, scrolling regions, insert and delete line, inverse text and the VT100 line-drawing set; it does **not**
  answer ENQ or device-status requests (both disabled for the uTerm), and has no bell (UT, `ansi.c` comments).

### 11.1 The printer port

The pins (IOS L1460-1479). GPB0-GPB7 are the data, D0-D7.

| Pin | Line | Active | From |
|---|---|---|---|
| GPA0 | STROBE | low | the board |
| GPA1 | AUTOFD | low | the board |
| GPA2 | INIT | low | the board |
| GPA3 | ACK | low | the printer |
| GPA4 | BUSY | high | the printer |
| GPA5 | PAPEREND | high | the printer |
| GPA6 | SELECT | high | the printer |
| GPA7 | ERROR | low | the printer |

- **SETSPP** (L1442-1524) needs the expander. It sets a mode that lasts until RESET, puts STROBE and INIT high, makes port B
  and GPA0-GPA2 outputs, turns on all of port A's pull-ups and pulses INIT low. AUTOFD goes low for **any data byte but 0**:
  the code negates the whole byte, though its comment speaks of a bit.
- **WRSPP** (L1527-1560) works only in that mode: the byte goes to port B, then STROBE goes low and high again. It does not
  look at BUSY.
- **GETSPP** (L1936-1975) gives 00h outside the mode; in it, GPA3-GPA7 on bits 3-7 and a 1 in bit 0.
- **CP/M 2.2's list device** (CB22 L469-481, L912-923) waits until GETSPP gives **C9h** (ACK, SELECT and ERROR high, BUSY
  and PAPEREND low); 00h drops the character, and a printer that is never ready stops CP/M. `MBASIC SPP` on drive A: turns
  the port on with the byte 0 (UM p.23).
- A printer takes the byte while STROBE is low, and with AUTOFD low feeds one line after a carriage return (the IBM Parallel
  Port FAQ, `sfu.ca/phys/430/datasheets/parport.html`, "-Strobe" and "-AutoFd", read 2026-12-22). That Klive adds the line
  feed at the **carriage return** is the usual convention, not something the project's files say.
- **Demos** on DS0N00.DSK: `GPELED.BAS` blinks an LED on GPA5; `GPIO.BAS` is for another board, whose ports it uses directly.

## 12. What the programs use
CP/M 2.2: SERIAL TX/RX, SYSFLAGS, SELDISK, SELTRACK, SELSECT, READSECT, WRITESECT, ERRDISK, and the SPP operations (CB22's
equates and calls). CP/M 3 adds SETBANK and DATETIME. Basic uses the Rx interrupt, in IM 1. Fuzix uses both interrupts.

**Fuzix's handler is not safe against a second interrupt** (observed on Klive's core, `fuzix.bin` of §13, 2026-12-22). It
enables interrupts for a moment (`EI` at F73Fh) before it marks itself busy (F8B4h). An interrupt accepted before that
saves the handler's own stack pointer over the interrupted program's at F6FEh. Two things cause it: a key and a
Systick within about 40 us (one key in thousands), and characters that arrive back to back, since the next one raises
/INT inside the handler. So text pasted into Fuzix at full line speed loses characters or stops the system; typed text
is safe. By IOS's rules (§7) a board must do the same; nobody has tried it on one (**DERIVED**).

At `bootdev:` answer `hda2`, then log in as `root` (UM p51).

## 13. Files for the tests

| File | SHA-1 |
|---|---|
| `basic47.bin` | `4788ea23b3d12d01383009c8bf3c7e6f0dc8f112` |
| `forth13.bin` | `2ef7bf67c7574d19b88dcece3a16fe3d0cb30eb2` |
| `cpm22.bin` | `e0c33414b48c3d9ca395f15b86ea26e7e6fd1ec2` |
| `QPMLDR.BIN` | `b591192e512d6eb254312cad32a4f93b7427d47a` |
| `CPMLDR.COM` | `47ddd6677e9eaa46624988d7952d83add904ca9e` |
| `ucsdldr.bin` | `3cae3f97bba3dc06f02f6f3b4b41f1fc8a3acc18` |
| `cos.bin` | `418551d0fe789ab48357e3ce6dcc723b1b4b2186` |
| `fuzix.bin` | `8c367d351131cc4a3ab73dfd7d43d47c86cddbd3` |
| `autoboot.bin` (ViDiT, a disk test) | `3df719e8a6aa926b84e6a786ffec3899a99759ed` |

The card holds 52 disk files: 16 each for Disk Sets 0, 1 and 2; two for UCSD Pascal, one for Collapse OS, one for Fuzix
(and another pair of UCSD disks in a subfolder).

## 14. Licences

| Work | On the record |
|---|---|
| Hardware, IOS, the custom BIOSes | GPL v3 (UM p66, the repository's LICENSE) |
| iLoad | Distributed under the project's GPL v3, but its source says it takes "a large part" from Bernd Ulmann's tiny_z80 page and that the HEX loader was "more or less stolen from a boot program written by Andrew Lynch" (IL L9-10, L128-130). The tiny_z80 page states no licence (read 2026-12-22) |
| CP/M 2.2 and 3 | Digital Research's; Bryan Sparks (DRDOS, Inc.) wrote on 2022-07-07 that CP/M and its derivatives may be used, distributed, modified and enhanced (`BryanSparks-CPM-20220707.pdf`, [The Register, 2022-07-15](https://www.theregister.com/2022/07/15/cpm_open_source/)) |
| Basic | Microsoft's code (1978); Grant Searle's adaptation is for **non-commercial use only** |
| QP/M | "restricted usage": non-commercial, personal use (UM p44) |
| Forth | fig-FORTH; its source says the FIG publications are public domain |
| UCSD Pascal | the port is (c) 2019 GmEsoft; the p-System's own terms were not read (Q6) |
| Collapse OS, Fuzix | third parties'; not read (Q6) |
| Programs on the CP/M disks | includes MBASIC (Microsoft), Turbo Pascal (Borland), games: **not redistributable by Klive** |

## 15. Open

Q1, Q2, Q3 and Q5: `board-test/` holds a program for an owner of a board, and a decoder for what it prints.

| # | Question |
|---|---|
| Q1 | Is the released firmware's receive buffer 64 or 128 bytes? The source allows both; the manual describes 128 as the user's own build (UM p40-42) |
| Q2 | How long does IOS hold the Z80 for each operation? Needs a board: a program that counts a loop of one operation against the Systick timer |
| Q3 | The transmit buffer's size (what ATXBUFF returns when idle): depends on the MightyCore build. One program on a board answers it |
| Q4 | What terminal most owners use: 80 x 24 (VT100, a PC terminal program) or the uTerm's 80 x 30 |
| Q5 | Does a program see anything on the data bus in an IM 2 acknowledge but FFh? |
| Q6 | The terms of the UCSD p-System disks, Collapse OS and Fuzix images. Only needed if Klive should ever ship them |
