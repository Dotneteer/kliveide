# TEC-1 research pack

The hardware facts behind `dev/plans/TEC1_PLAN.md`. Every number below has a source. **UNCONFIRMED** marks
what no source settles (collected in §14). **DERIVED** marks what Klive worked out from a cited source, such as a
T-state count of a cited listing or a reading of a schematic; a test pins each of those once a core exists.

Compiled 2026-12-18. Scope: the classic Talking Electronics TEC-1 and its revisions up to the TEC-1F. The TEC-1G
is a different machine and is out of scope.

## 1. Sources

| Short | What | Where (read 2026-12-18) |
|---|---|---|
| **TE10**...**TE15** | *Talking Electronics* issues 10-15, OCR'd scans. The PDF page number is the printed page number (checked against the footers). Cited as TE*n* p*m*. | `github.com/tec1group/TE-Magazines` (`talking_electronics_10.pdf`...`_15.pdf`) |
| **JHL** | John Hardy's repository: MON-1, MON-1A, MON-1B, MON-2, JMON, the utilities ROM, `music tec-1.bin`, a schematic. Cited by file and **ROM address** (the listings' first column), which is stable across edits. | `github.com/jhlagado/tec-1`, commit `92a442e577860a017aee8aec350ec5a4075dbffb` (2022-01-10) |
| **JPDF** | Jim Robertson's commented JMON listing with his covering letter (`JMon/jmon_rom_listing.pdf`, text layer) | JHL |
| **SCM** | Craig Jones's Southern Cross Monitor 1.8, which assembles for the Southern Cross **or the TEC-1F** (`#IFDEF TEC-1F`). Cited by line. | `github.com/crsjones/Southern-Cross-Computer-z80`, `SouthernCrossSBC_Monitor/SCMonitorV18/SCM18.asm`, commit `68b5612` (the commit `dev/research/southern-cross/README.md` uses) |
| **CRS** | Craig Jones's TEC-1D reverse-engineered schematic and the TEC-1F | `github.com/crsjones/TEC-1` |
| **MAME** | MAME driver `src/mame/ausnz/tec1.cpp` (BSD-3, Robbbert). Read for interface facts only (plan D1). | `github.com/mamedev/mame`, master |
| **TN-IO**, **TN-MEM**, **TN-KBD**, **TN-SC**, **TN-CHIPS** | Craig Hart's community technical notes. Hart worked at Talking Electronics (PCB-HIST). A second source: where one disagrees with the magazine or the ROM bytes, the magazine and the bytes win. | `github.com/tec1group/TechNotes` |
| **PCB-HIST** | PCB revision history and its "Changes Summary" | `github.com/tec1group/PCB-Revision-History` |
| **SC-RP** | Klive's Southern Cross research pack | `dev/research/southern-cross/README.md` |

The magazine page citations were collected from the OCR text and the schematic scans. Milestone 0 of the plan
re-reads each one against the scan before a number goes into code.

## 2. Board revisions

| Board | Introduced | What changed | Source |
|---|---|---|---|
| **TEC-1** | TE10 (1983) | Z80; 2716 with MON-1; one 6116; two **8212** latches (digits, segments); 74C923; two 74LS138; 4049 RC clock; no Shift key | TE10 p32 parts list, p58, p66-67 schematic |
| (first batch) | 1983 | Five boards; the clock capacitor printed 220 pF, later 100 pF | PCB-HIST README |
| **TEC-1A** | TE12 p14 | Regulator under the board, 2200 µF → 1000 µF, latches → **74LS273** (or '374/'377). "In all other respects, the boards are identical." | TE12 p14 |
| **TEC-1B** | TE13 p9-10 | Adds the **Shift** key (push button, 47k, diode) and **MON-2** | TE13 p9-10 |
| TEC-1B, TE14 update | TE14 p9, p21 | Kits ship **MON-1B and MON-2 in one 2732**: MON-1B in the upper half, MON-2 in the lower, a switch takes pin 21 (A11) low. Crystal oscillator module published. | TE14 p9, p21 |
| **TEC-1B Rev.1 / 1C / 1D** | 1989-1996 | I/O decode extended to **A3** (16 ports); A14/A15 diode-ORed into the memory decoder (no 16K mirroring); the JMON 4k7 resistor fitted | PCB-HIST; TN-IO; TN-MEM; CRS `TEC-1D/TEC-1DSchematicOverlay.pdf` (MON SELECT on 2732 pin 21) |
| TEC-1E | 2019-2020, Ken Stone | "TEC-1E / MIT-Z MicroTrainer-Z80, Design by Ken Stone 2019" (title block of JHL `TEC-1E/TEC-1E-schematic.jpg`): 27C64, 6264s, a 4.00 MHz crystal with a clock selector, a page register, an LCD, I/O at 0-7 and 80-87h. **Not the 1983 board**; PCB-HIST calls it a prototype, "not 100% TEC-1 compatible". | JHL schematic; PCB-HIST |
| **TEC-1F** | 2021, Craig Jones | 2K mode (2716/6116 map) or **8K mode** (2764 ROM, 6264 RAM) by jumper; RC or **4.000 MHz** crystal oscillator; keyboard buffer chip; bit-banged serial | PCB-HIST; TN-MEM "TEC-1F"; CRS `TEC-1F-6/TEC-1F-6.pdf` |

TE14 p9: all models so far are software compatible, "as the only modifications have been in the hardware".

**Important for Klive:** the schematic in JHL (`TEC-1E/`) is the 2019 MIT-Z board, so it says nothing about the
1983 TEC-1. The original schematic is TE10 p66-67, and CRS has a TEC-1D one.

## 3. Clock

- **Original: a two-inverter 4049 RC oscillator** with a "SPEED" pot (TE10 p62, p67). Parts: 100 pF, 2K2, a
  20K pot, 10K (TE10 p67 schematic; TE13 p10 "It must be 100pf - not 100n").
- **Range: 250 kHz to 2 MHz**, "as determined by the speed control" (TE10 p63). The pitch of the tunes follows
  the pot (TE10 p58). There is a minimum below which the dynamic Z80 crashes; no figure is given (TE10 p62).
- **Crystal module** (TE14 p21): plugs into the 4049 socket; a 74LS04 oscillator and a **7473 divide-by-two**;
  the parts list gives a **3.5795 MHz** colour-burst crystal (4 MHz also mentioned). So the CPU runs at
  **1.78977 MHz** (or 2.0 MHz). "The speed control pot will have no effect".
- JMON's tape timing assumes half of 3.58 MHz; a tape saved at 3.58 MHz does not load on a 4 MHz TEC (TE15 p17, p22).
- MAME emulates the RC board at a fixed 1 MHz and the JMON board at `XTAL(3'579'545) / 2` (MAME, the clock lines).
- TEC-1F: RC or 4.000 MHz crystal (CRS `TEC-1F-6.pdf`); its test ROM's readme speaks of a "4MHz clock". Whether the
  1F divides it, and whether RC/crystal is a switch or a jumper: **UNCONFIRMED** (Q3).
- **"Slow/fast switch": no source found** on the TEC-1 to 1D. The two speeds in the record are the RC pot and the
  crystal module, swapped with RESET held (TE14 p21). The Southern Cross has a SLOW setting (SC-RP); that may be the
  origin of the claim.

## 4. Memory map

**Decoder** (TE10 p67 schematic): a 74LS138 with A = **A11**, B = **A12**, C = **A13**, /G2A = **/MREQ**, G1 = +5 V,
/G2B = GND. Y0 → 2716 /CE, Y1 → 6116 /CE, Y2 → "TO 2ND RAM"; Y3-Y7 are spare pads (TE10 p59). The ROM's and
RAM's /OE are tied to GND (TE10 p67).

| Range | TEC-1, 1A, 1B | 1B Rev.1, 1C, 1D | TEC-1F 8K mode | Source |
|---|---|---|---|---|
| 0000-07FF | ROM (2716, or the selected half of a 2732) | same | ROM 0000-1FFF (8K) | TE10 p67; TE14 p9; TN-MEM |
| 0800-0FFF | RAM (6116) | same | (ROM) | TE10 p67 |
| 1000-17FF | expansion socket ("2ND RAM") | same | (ROM) | TE10 p67 |
| 1800-3FFF | five spare 2K selects (Y3-Y7) | same | RAM 2000-3FFF (8K) | TE10 p59; TN-MEM |
| 4000-FFFF | **mirror of 0000-3FFF** (A14, A15 undecoded) | nothing selected | 4000-5FFF expansion | TN-MEM; MAME `global_mask(0x3fff)`; PCB-HIST "64k (2x1n4148 diode mod)" |

- **Writes to the ROM** drive the bus against the ROM (its /OE is grounded): a bus clash, no lasting effect; fixed on
  the 1E and 1F (TN-MEM "Data Bus Conflict"; PCB-HIST). An emulator ignores the write.
- **Unmapped reads float**: there are no data-bus pull-ups on TE10 p66-67. MON-2 assumes undriven bits read as 1
  (TN-KBD). The value: **UNCONFIRMED** (Q1), FFh assumed, as for the Southern Cross (SC-RP Q2).
- The 2732 dual monitor: **MON-1B in the upper 2K (A11 high, the default), MON-2 in the lower 2K** when the switch
  grounds pin 21 (TE14 p9).
- The JMON utilities ROM sits at **3800-3FFF** (TE15 p20 "reserved for the utilities ROM at 3800"). JMON CALLs 3800h
  when the byte there is C3h (JHL `JMon/jmon.asm`: `LD hl,0x3800` / `CP 0xc3` / `CALL z,0x3800`, about line 100).
  MAME's JMON machine maps RAM 0800-37FF and the utilities at 3800.

## 5. I/O map

**Decoder** (TE10 p66 schematic): the second 74LS138 decodes **A0, A1, A2**, enabled by **/IORQ** (TE13 p11; TE14 p9).
It uses **neither /RD nor /WR** (DERIVED from the schematic), and A3-A15 are not decoded, so the ports repeat every 8
(TN-IO; MAME `global_mask(0x07)`). From the 1B Rev.1 on, A3 is decoded too: **16-port wrap** (TN-IO; PCB-HIST).

| Port | Dir | Bits | Source |
|---|---|---|---|
| **0** | IN | 74C923 code in bits 0-4. Bit 5: **Shift, active low** (1B on; a 47k pull-up otherwise). Bit 6: undriven, or **/DA through the JMON 4k7 resistor** (low while a key is held). Bit 7: undriven. | TE10 p62; TE14 p10; TE15 p49; TN-IO; MAME `kbd_r` |
| **1** | OUT | Bits 0-5: digit select, **bit 0 = rightmost** (data low nibble), **bit 5 = leftmost** (address high nibble). Bit 6: not connected. **Bit 7: speaker**. | JHL `Mon-1/mon1.asm` equates PORTDIGIT/PORTSPKR, SCANDISP 0140-015E; SCM 739-757; TN-IO; MAME `tec1_digit_w` |
| **2** | OUT | Segments: bit 0 **a**, 1 **f**, 2 **g**, 3 **b**, 4 **dp**, 5 **c**, 6 **e**, 7 **d** | DERIVED from MON-1's font at 015F (`EB 28 CD AD 2E A7 E7 29 EF 2F 6F E6 C3 EC C7 47`) and its DP at 00FA (`SET 4,(hl)`); the same font is SCM 712-717 (TEC-1F) and SCM 554 (`SET 4` for the DP); TN-IO and MAME `segment_w` agree |
| 3 | IN/OUT | Uncommitted on the bare board. MON-1A's slow sequencer writes it. With the DAT board: input latch, **bit 6 = /DA**, **bit 7 = cassette in**. | JHL `Mon-1A/mon1A.asm` PORTSLOW; TE11 p29; TE15 p47; JPDF RST 18/20 notes |
| 4 | OUT | MON-1A's fast sequencer; with the DAT board, the HD44780 LCD's instruction register | JHL PORTFAST; TE15 p49 |
| 84h | IN/OUT | DAT board LCD data register (A7 = RS) | JHL `JMon/jmon.asm` `OUT (0x84),a`, `IN a,(0x84)` |
| 5-7 | | Uncommitted. 7 is the single stepper's port on the TEC-1F (SCM 69) and the music module's SN76489 (§9). | SCM 60-70; TN-IO |

The TEC-1F build of SCM names the ports (SCM 58-70): `KEYBUF 00h`, `SCAN 01h`, `DISPLY 02h`, `PORT3`
"ST3 (8X8), STROBE (RELAY BOARD) DATLATCH (DAT BOARD)", `PORT4` "ST4 (8X8), LCD 'E' (DAT BOARD)", `PORT7` "single
stepper".

**RESET and the latches** (TE10 p66 schematic, read against the scan on 2026-12-18): on both 8212s, pins DS2, CLR,
STB and MD are tied together to +5V, so CLR is never asserted and **RESET does not clear the latches**; they keep what
was last written until the monitor's scan rewrites them. MD high makes each 8212 an output latch clocked by DS1, which
the decoder drives. The TEC-1A's 74LS273s (TE12 p14) have a /MR pin whose wiring on that board is not read yet.

**Strobes on the wrong direction** (DERIVED): because the decoder ignores /RD and /WR, `IN A,(1)` or `IN A,(2)`
clocks the latch with whatever is on the bus, and `OUT (0),A` enables the 74C923 outputs against the CPU. The
Southern Cross has the same property for 84h/85h (SC-RP §5), and Klive models it there. **UNCONFIRMED** on a real
TEC-1 (Q5).

## 6. Keypad

- **74C923** 20-key encoder; **DA → a 4049 inverter (pin 15) → /NMI** (TE10 p66 schematic; TE10 p67: the Z80
  "is interrupted by the 74c923, via the inverter of the 4049 chip ... branches to a routine at 0066H"). The crystal
  module's 74LS04 provides the same inverter (TE14 p21). The TEC-1F keeps NMI on the inverted DA (SCM 242-246).
- **Codes** (TE10 p62; JHL `mon1.asm` 00A3-00B2; MAME):

| Key | 0-F | + | − | GO | AD |
|---|---|---|---|---|---|
| Code (port 0 bits 0-4) | 00h-0Fh | 10h | 11h | 12h | 13h |

  The Southern Cross differs: Fn 10h, AD 11h, + 12h, − 13h. SCM's `KEYCVT` converts TEC codes to SC codes
  (SCM 949-973).
- **Layout**, top row first (TE10 p66 schematic): `AD 3 7 B F` / `GO 2 6 A E` / `− 1 5 9 D` / `+ 0 4 8 C`. RESET
  apart; Shift on the 1B and later.
- **Shift** (TE14 p10; TE13 p10): a 47k pull-up on D5 and a push button with a diode to the 74C923's /OE, so D5
  reads low only during a port 0 read with Shift held. It raises no NMI (TN-KBD).
- **JMON resistor**: 4k7 from 4049 pin 15 (the inverted DA) to Z80 D6, so bit 6 reads low while a key is held
  (JPDF covering letter; TE15 p49). It is a weak drive: it shows on **every read of an undriven bit 6**, any port
  (TN-KBD note 3). Standard from the 1B Rev.1 on (PCB-HIST).
- **Timing**: OSC 100 nF, KBM (debounce) 1 µF (TE10 p66 schematic; TE13 p11; MAME `set_cap_osc(CAP_N(100))`,
  `set_cap_debounce(CAP_U(1))`). TN-KBD reads the datasheet as about 1 kHz scan and 10 ms debounce: **UNCONFIRMED**
  (Q6). The Southern Cross's 3.3 µF gave an assumed 5 ms there (SC-RP Q4).
- JPDF (RST 18/20 notes): DA "(usually) pulses, when a key is pressed, in time with the key encoder chip's
  scanning", so JMON reads the keyboard many times. This is a 74C923 behaviour the Southern Cross model does not
  have (Q6).

## 7. Display

- Six **FND500** common-cathode digits, segments from the port 2 latch, cathodes from the port 1 latch through
  **BC547** buffers (TE10 p62, p66). Multiplexed in software: "turn the speed control down to minimum and shake
  the board. You will be able to detect the strobing" (TE10 p62). It blanks while the monitor beeps (TE10 p62).
- **MON-1 scan** (JHL `mon1.asm` SCANDISP 0140-015E, GETKEY 0131-013D; DERIVED counts): per digit `OUT (2)`,
  `OUT (1)` with the digit bit, a 10-pass `DEC A / JP NZ` loop, `OUT (1)` with 0. **238 T per digit**, the digit lit
  for **about 170 T**; one pass of GETKEY with six digits is **about 1,536 T**, so each digit's duty is about
  **11 %**. That is about 650 passes a second at 1 MHz, 1,165 at 1.79 MHz.
- **MON-2 scan** (JHL `mon2.asm` DISPLAY 02A0-0349): `LD B,20h` / `DJNZ` with the digit on: about 433 T lit per digit
  plus a call to HEX2SEG per digit; the pass length: **UNCONFIRMED** until counted (Q4).
- **JMON scan** (JPDF 01BA-01D4): `LD B,40h` / `DJNZ` with the digit on, about 860 T lit of about 910 T per digit;
  clears port 1 "TO PREVENT GHOSTING" before moving on. Duty of a whole pass: **UNCONFIRMED** (Q4).
- **SCM 1.8 on the TEC-1F** uses the same scan as on the Southern Cross with TEC ports, digit bits 20h down to 01h
  (SCM 736-768).
- Ghosting is real on the board: JMON's comment says so (JPDF 01CB).

## 8. Interrupts

- **NMI**: the key, through the inverted DA (§6). **INT**: pulled up (10K), no source on the bare board (TE10 p67
  schematic, DERIVED). JMON's single stepper is a flip-flop on /INT on the DAT board (TE15 p19).
- **MON-1**: `NMINT` at 0066: `IN A,(0)`, `AND 1Fh`, `LD I,A`, `RET`. It destroys A and ends with **RET, not RETN**
  (JHL `mon1.asm` 0066-006C, which marks both as bugs; TE15 p24). Programs wait for keys with HALT (TE10 p67).
  MON-1 executes no `EI` or `IM`.
- **MON-2**: `PUSH AF`, `IN A,(0)`, `LD (08E0),A`, `POP AF`, `RETN` (JHL `mon2.asm` lines 98-102); 08E0 = FFh means
  no key (TE14 p9).
- **JMON**: its NMI handler is `RETN` (JPDF 0066); it polls the keys (port 3 bit 6, port 0); **IM 1** and EI for the
  single stepper (JPDF 006B; JHL `jmon.asm` lines 71-75).
- **SCM 1.8 TEC-1F**: NMI handler `RETI` (SCM 244-245); polls port 0, testing **bit 6 low** for a key and **bit 5
  low** for Shift (SCM 811-826).

## 9. Sound

- **Port 1 bit 7** through Q7 (BC547) to the speaker (TE10 p62, p66 schematic). "The speaker is simply an amplified
  version of a 'BIT'" (TE10 p67).
- **MON-1 BEEP** (018E): C = 0Ah, HL = 50h, then PLAYTONE (0193-01A6): writes 0 to port 2, then toggles port 1
  between FFh and 7Fh, so **all six digits are selected with blank segments** while it sounds. One half-period is
  `OUT`, `LD B,C`, `DJNZ`, `XOR 80h`, `SBC HL,DE`, `JR NZ`: **13·C + 44 T** (DERIVED); HL counts half-periods after
  `ADD HL,HL`. Boot plays C = 0Ah for 50h, then C = 20h for 30h (0594-05A1).
- **MON-1 tunes**: PLAYTUNE (01B0) plays note bytes from the address at (0800): 1Fh ends, 1Eh repeats, 00h is a rest
  (a 1000h-count loop); a note indexes FREQWL (01F8, the DJNZ constant) and FREQNC (0210, the cycle count). TUNE1 at
  0230 (RST 28h) and TUNE2 at 0530 (RST 30h). MAME names them "Bealach An Doirin" and "Biking up the strand",
  started with AD 0028 GO GO and AD 0030 GO GO.
- **MON-2 TONE** (0170): one table pair per note (count, DJNZ constant) at 0100h, writing 80h/00h to port 1.
- **`music tec-1.bin` is not a speaker program.** Its code is assembled for **1000h** (absolute jumps to 10xx/11xx)
  and writes SN76489-style commands (80h/90h/9Fh, A0h/B0h/BFh, C0h/D0h/DFh, FFh) to **port 7** (bytes at file
  offsets 80h-A2h, 1C0h-1CFh). It is the draft software for an SN76489 music module (JHL commit message;
  CRS `TEC-MusicModule/readme.md`: origin 1000h, entry 11C0h). Out of scope for a bare TEC-1.

## 10. Monitors

| ROM | Size, place | Entry and key handling | RAM use and user code | Source |
|---|---|---|---|---|
| **MON-1** (John Hardy) | 2716 at 0000 | `JP 0580`; NMI key into I; GETKEY scans until I ≠ FFh | SP 0FF0 at boot, 0FD0 in the key loop; variables 0FF1-0FFB (display buffer 0FF1-0FF6, ADDRESS 0FF7, MODE 0FF9, KEYFLAG 0FFA); **user code from 0800** (the boot address) | JHL `mon1.asm` 0000, 0066, 006D, 0131, 0580-05A4, equates |
| **MON-1A** | 2716 | MON-1 plus Ken Stone's **sequencer at 05B0** (RAM from 0800 to port 3, from 0B00 to port 4 at twice the rate) | as MON-1 | JHL `mon1A.asm` header line 5; TE11 p29 |
| **MON-1B** | 2716, or upper half of the 2732 | Pressing RESET in a program saves the registers below 0FF0 for display | stack 0FD0; registers 0FEF down | TE12 p38; TE11 p12; JHL README ("cleans up some junk at 0x07E2") |
| **MON-2** (Ken Stone) | 2716, or lower half of the 2732 | `JP 0200`; NMI key to 08E0; Shift functions; RSTs through RAM vectors 08C0-08CC | 0800-08FF; SP 08C0; **user code from 0900** | JHL `mon2.asm` lines 1-60, 98-102, 400-470; TE13 p10; TE14 p9 |
| **JMON** (Jim Robertson) | 2716 at 0000 | Polled keys (needs the 4k7 resistor or the DAT board); auto-repeat; tape; LCD; stepper with IM 1; RST 08-20 key calls | 0800-08FF, SP 0820, **user code from 0900** | JPDF; JHL `jmon.asm`; TE15 p18-25 |
| **Utilities** (Jim Robertson, Mike Donaghy) | 2K at **3800** | Called by JMON when 3800h holds C3h; `JP 3B00` | | JHL `jmon-util.asm` `.ORG 0x3800`; TE15 p20 |
| **SCM 1.8 TEC-1F** (Craig Jones) | 8K at 0000 (1F 8K mode) | System calls by `RST 30h`, as on the Southern Cross; polled keys on port 0; GO returns to the program, AD to the monitor (SCM 1385-1391) | RAM 2000-3FFF, variables from 3F00 (SCM 46-52) | SCM; CRS |

TE10 p58: after reset MON-1 shows 0800, and "pushing the GO button TWICE" runs a program entered there. TE14 p9 advises
starting MON-1B programs at 0900 so they also run under MON-2. TE15 p24 lists programs that do not run under JMON.

**Images** (2K each unless stated; SHA-1 of the 2K image):

| File | SHA-1 | CRC32 | Note |
|---|---|---|---|
| `Mon-1/mon1.bin` | `5c810885a3f0d03c54aea74aaaa8fae8a2fd9ad4` | 5d379e6c | equals MAME's MON-1 |
| `Mon-1A/mon1A.bin` | `18aabc68d473206b7fc4e365c6b57a4e218482c3` | b3390c36 | |
| `Mon-1B/mon1B.bin` | `2cec14a24fae769f22f6598b5a63fc79d90db394` (first 2K) | 6088811d | the file is a **64K** programmer dump, zero after 2K; the 2K equals MAME's "redump", not its other MON-1B dump (60daea3c) |
| `Mon-2/mon2.bin` | `7659add30ca22b15a03d1cbac0892a5c25e47ecd` | 082fd7e7 | |
| `JMon/jmon.bin` | `701588ec5640d633d90d94b2ccd6f65422e19a70` | 202c47a2 | `JMON_SOURCE_01.bin` differs in one byte (offset 4Eh: B4h vs B6h) |
| `JMon-Util/jmon-util.bin` | `dc5b3ade66bb11c54430056966ed99cdd299d82b` | 7c19700d | |
| SCM `SCM18-TEC-1F/SCM18-TEC-1F.bin` | (8K; to be hashed at import) | | MIT, Craig Jones; an `-SS` software-scanned-keyboard build sits beside it |

## 11. Loading programs

No monitor has an auto-run hook. Every monitor starts at 0000 on reset. A program runs from the keypad:
**AD, the address, GO** (MON-1 starts in data mode, so a fresh boot needs GO twice at 0800: TE10 p58; MAME's
"AD 0008 GO GO"). MON-1's GO is `LD HL,(ADDRESS)` / `JP (HL)` (JHL `mon1.asm` 00C2-00C5), so writing ADDRESS
(0FF7) and pressing GO once in data mode starts code from a known state. The equivalent for MON-2 and JMON is to be
read from their listings (plan milestone e).

## 12. Reference programs and media

- MON-1's built-in programs (TE10 p74; JHL): Invaders (AD 0008 GO GO), Nim (0010), Lunar Lander (0018), the two
  tunes (0028, 0030), the scrolling WELCOME text (0038 → 0270, text at 02D1).
- Magazine listings with bytes: TE10 p71-73 (first programs and a tune at 0800); TE11 p29 "Around the display"
  ("If the LED runs across the top of the display and HALTS, everything is working"); TE11 p12 tunes as key
  sequences through 01B0; TE14 p10 "Testing a blank 2716 for FF's" (runs under MON-1 or MON-2).
- CRS `TEC-1F_TestROM`: toggles the speaker, traps INT and NMI, HALTs on a key.
- `github.com/tec1group/Software`: community programs (`games/Dodgy.z80`, `Game_of_life.z80`, tune binaries).
- Video: "Z80cpu Talking Electronics Computer - TEC-1D", `youtube.com/watch?v=v0MKVq_SstY` (linked from Wikipedia's
  TEC-1 page). **Not watched**; what it shows is unconfirmed.

## 13. What the TEC-1 shares with the Southern Cross

| Area | TEC-1 | Southern Cross (SC-RP) | Same part? |
|---|---|---|---|
| CPU | Z80, no wait states | Z80, no wait states | yes |
| Key encoder | 74C923, 20 keys | 74C923, 20 keys | yes; wiring differs |
| Key reach | inverted DA → NMI; optional /DA on D6; Shift on D5 | DA polled on bit 5 of 86h | per board |
| Key codes | + 10h, − 11h, GO 12h, AD 13h | Fn 10h, AD 11h, + 12h, − 13h | per board |
| Display | 6 digits, two latches, software scan | same | yes; bit orders differ |
| Segment bits | a0 f1 g2 b3 dp4 c5 e6 d7 | a0 ... g6 dp7 (font `3F 06 5B ...`, SC-RP §5) | per board |
| Digit bits | bit 5 leftmost ... bit 0 rightmost | same, plus TX on bit 6 | yes |
| Speaker | port 1 bit 7 | 85h bit 7 | yes |
| Port decoding | A0-A2 (later A0-A3), no /RD,/WR | A0-A2 with A7=1, A6=0 | per board (a mask and a match) |
| Memory | 2K blocks; 16K mirror until Rev.1 | 8K blocks | per board |
| Monitor | MON-1/1A/1B/2, JMON; SCM 1.8 on the 1F | SCM 1.8 | SCM shared with the 1F |

SCM 1.8 assembles for both boards from one source (SCM 25-26, 38-39, 58-80), and its TEC-1F build is the proof that
the two are one family. TN-SC and TN-IO contradict each other on the Southern Cross's segment order; Klive's
SC-RP, read from the Southern Cross schematic and monitor, settles it (a = bit 0).

## 14. Open questions

| # | Question | Assumption until settled | Settle by |
|---|---|---|---|
| Q1 | The value of an unmapped memory read or an undriven port bit | FFh (as SC-RP Q2), with bit 6 = /DA when the JMON resistor is fitted | Measure a TEC-1D; ask the TEC-1 group |
| Q2 | The RC clock at a pot position; the lowest stable rate | The published range 250 kHz-2 MHz; a default inside it is an assumption | Measure; ask John Hardy |
| Q3 | TEC-1F: RC/crystal switch or jumper; is 4 MHz divided? | 4.000 MHz at the CPU, from CRS's test-ROM readme | Ask Craig Jones; read the 1F schematic's oscillator |
| Q4 | MON-2 and JMON scan duty and pass rate | Counted in the core by the harness, not estimated | A test (plan milestone b) |
| Q5 | Side effects of `IN` from ports 1/2 and `OUT` to port 0 | Modelled as the schematic implies (latch strobed with the open bus) | Measure; the Southern Cross precedent |
| Q6 | 74C923 debounce with 1 µF, scan rate with 100 nF, and DA pulsing in time with the scan | A named debounce constant; DA steady | The MM74C923 datasheet formulas; measure DA on a scope |
| Q7 | Ports of the TE11 8x8 programs | Out of scope for version 1 | TE11 p22-25 scans |
| Q8 | DAT board port 3 bits 1-5; where JMON reads Shift | Port 0 bit 5 (MAME, SCM, JMON's `IN A,(0)` / `BIT 5,A` at JPDF 0116) | TE15 p47 scan |
| Q9 | MON-1 stack: TN-MEM says 0DF0 | The bytes: 0FF0 and 0FD0 | Settled by the ROM bytes |
| Q10 | Which MON-1B dump shipped | JHL's (= MAME's redump) | Ask John Hardy |
| Q11 | Licence of each ROM image (§15) | See §15 | Ask the authors |
| Q12 | The speaker LED and the speaker's load (for the audio filter) | One bit, the Southern Cross's DC-blocking filter | TE10 p66 scan; a recording |
| Q13 | What the TEC-1D video shows | Not used | Watch it; ask owners for recordings |

## 15. Licences

| Item | What the source says | Status |
|---|---|---|
| MON-1, 1A, 1B, 2 | JHL: GPL-3.0 `LICENSE` in each folder; `mon1.asm` line 2-3: "TEC-1 Monitor ROM v1 (c) John Hardy 1983 - 2018, Released under the GNU GENERAL PUBLIC LICENSE 3.0". Published by John Hardy himself. MON-2's and the sequencer's author is Ken Stone. | Shippable as separate files with the GPL text and a pointer to the source. Ken Stone's consent to the GPL release is assumed through the repository: **confirm** (Q11). |
| JMON, utilities | JHL README: "Licensed under the MIT license". **But** both `LICENSE` files are the **AngularJS** MIT text, "Copyright (c) 2010-2018 Google, Inc.", which names neither Jim Robertson nor Mike Donaghy. **And** Jim Robertson's own listing says: "All rights reserved except as noted below. This document and the software in it are copyright 1989 by Jim Robertson. You may use this listing to burn your own JMON ROM for private use only." (JPDF "COPYRIGHT") | **Not shippable** on the present record. A user may supply the image (private use is what the 1989 notice allows). Ask Jim Robertson. |
| SCM 1.8 TEC-1F build | MIT, "Copyright (c) 2021 Craig RS Jones" (SC-RP §15); carries "music and sound code from Talking Electronics TEC-1 monitor, MON-1, by John Hardy and Ken Stone" (SCM 8-10) | Shippable, as the Southern Cross's SCM already is |
| The TEC-1 design | CRS readme: "Colin Mitchell has not open sourced the TEC design" | The emulator is Klive's own code from facts; no design files are shipped |
| PCB artwork | GPL-3.0 (JHL README) | Not used |
