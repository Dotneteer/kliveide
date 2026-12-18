# Southern Cross Computer — research pack for a Klive machine

Background collected on 2026-12-18 before writing a plan to add the Southern Cross Z80 single-board
computer (Craig R. S. Jones, 1992/93) to Klive. Nothing here is a plan: the plan is
`dev/plans/SOUTHERN_CROSS_PLAN.md`. This file holds the facts, where each one comes from, the conflicts
between sources and the questions the sources could not settle.

## Sources and how they are cited

Everything comes from Craig Jones's repository **https://github.com/crsjones/Southern-Cross-Computer-z80**,
read at **commit `68b56124612e7f3557c5a530d1bba38b2205aebb` (2026-12-12)**. MIT licence, "Copyright (c) 2021
Craig RS Jones" (`LICENSE`). Nothing from it is committed to Klive yet. Citations use these short forms; all
paths are relative to that repository.

| Short | File | Notes |
|---|---|---|
| **R33** | `SouthernCrossSBC_PCB_R33/SC33_Schematic.pdf` | Rev 3.3, dated 23/08/2024. p1 Processor, p2 Keyboard and Display. Vector drawing, read as rendered images. |
| **R34** | `SouthernCrossSBC_PCB_R32/SC_34-Schematic.pdf` | Rev 3.4, dated 20/03/2024, in the `R32` folder (the 3.2 BOM matches it) |
| **R30** | `SouthernCrossSBC_PCB_R3/SC_30_SouthernCross.pdf`, `.../Readme.md` | Rev 3.0, dated 11/06/2023 |
| **R2** | `SouthernCrossSBC_PCB_R2/SC_R2_Schematic.pdf` | 4 sheets, "SC15", dated 12-NOV-2000 |
| **UM** | `Docs/SC_Users_Manual.pdf` | Scan of the 1990s kit manual (no text layer), cited by **printed** page number |
| **SSKBD** | `Docs/SoftwareKeyboardModRev2.pdf`, `Docs/SC_KeyboardDisplaySS_34.pdf` | Software-scanned keyboard mod |
| **RAM56** | `Docs/SC56KRamMod.pdf` | 56K RAM mod |
| **MON** | `SouthernCrossSBC_Monitor/SCMonitorV18/SCM18.asm` | Monitor 1.8 source, cited by line |
| **INC** | `SouthernCrossSBC_Monitor/SCMonitorV18/SCM18_Include.asm` | System-call numbers |
| **V14** | `SouthernCrossSBC_Monitor/SCMonitorV14/ScmV14.asm`, `MonitorChangeLog.txt` | Monitor 1.4 |
| **READMEs** | `README.md`, `SouthernCrossSBC_Monitor/README.md` | "Current version" statements |

T-state counts marked *(count)* are our own arithmetic from the listing and the standard Z80 instruction
timings. They are not measurements; milestone (a) of the plan measures them on the running ROM.
Not consulted: the PCBWay/Tindie shop pages and the Silicon Chip articles. The articles (August 1993, and
December 1993 for the 8x8 matrix and relay board, per `README.md` lines 9–10) are not in the repository.

## 1. The machine at a glance

| Block | Fact | Source |
|---|---|---|
| CPU | Z80 (Z84C00), **4.000 MHz crystal** (FAST), or a variable RC oscillator (SLOW) chosen by switch SW1. No divider. | R33 p1 "CRYSTAL OSCILLATOR"/"VARIABLE RC OSCILLATOR"; UM p5–6 |
| ROM | 8K at 0000–1FFF (27C64; AT28C64B EEPROM on 3.3) | R33 p1 IC2/IC6; UM p8–9 |
| RAM | 8K at 2000–3FFF (6264). Nothing at 4000–FFFF. | R33 p1 IC2/IC7 |
| I/O | 74HC138 on A0–A2, enabled by A7=1, A6=0, /IORQ (and /M1 high on 3.3). Ports 80h–87h, mirrored 8× in 80h–BFh. | R33 p1 IC3; UM p9 |
| Display | 6 common-cathode digits, software-multiplexed: segment latch 84h, digit latch 85h | R33 p2 IC1, IC4 |
| Keypad | 20 keys on an MM74C923 encoder, **polled** through port 86h (DA on bit 5). No interrupt. | R33 p2 IC8, IC9 |
| Interrupts | No on-board source. /INT and /NMI have only 22K pull-ups and go to the expansion connector. | R33 p1 R16, R18 |
| Sound | Port 85h bit 7 → BC547 → magnetic transducer | R33 p2 T7, B1 |
| Serial | Bit-banged: TX on 85h bit 6, RX on 86h bit 7 | R33/R34 p2; MON 1716–1795 |
| Monitor | SCM 1.8 (current), 8K, IM 1, system calls through `RST 30h` | `SouthernCrossSBC_Monitor/README.md`; MON |

```
             4.000 MHz XTAL ─┐
   RC osc (P1 "SPEED") ──SW1─┴─► CLK
                                  │
   ┌──────────────────────────── Z80 ───────────────────────────┐
   │ A13-A15,/MREQ           A0-A2,A6,A7,/IORQ,/M1(3.3)          │ /INT,/NMI (pull-ups only)
   ▼                         ▼                                   ▼
 IC2 74HC138               IC3 74HC138                      40-way expansion
 Y0 → IC6 ROM 0000-1FFF    Y0-Y3 → CN1 (IO0-IO3, 80h-83h)
 Y1 → IC7 RAM 2000-3FFF    Y4 → IC1 74HC273 segments (84h) ──► a..g,dp of all 6 digits
                           Y5 → IC4 74HC273 scan (85h) ──► Q0-Q5 digit cathodes (T6..T1)
                                                          Q6 serial TX, Q7 speaker (T7)
                           Y6 → IC8 74HC244 (86h) ◄── 74C923 code D0-D4, DA D5,
                                                     pull-up D6, serial RX D7
                           Y7 → 87h, unused on the board (single-stepper add-on)
```

## 2. Board revisions

| Rev | What is distinctive | Source |
|---|---|---|
| V1.0–1.2 (1992–93) | The kit. V1.1 added CN4; V1.2 swapped resistors for a SIL network. EPROM/RAM /OE tied to GND by a link. Optional 74HC74 single stepper. | UM p29 "PCB History", p3, p24, p26 |
| R2 (2000) | 74C923 encoder. CN4 SIL connector: DATA IN1, DATA IN2, DATA OUT, SPEAKER. I/O decoder not qualified by /M1. 27C64 + 6264. | R2 sheets 1–4 |
| 3.0 (2023) | Mechanical changes: 6 mm switches, display spacing, discrete resistors, diodes for the bridge, speed switch replaced by pads, silkscreen legend. Logic as R2. | R30, `SouthernCrossSBC_PCB_R3/Readme.md` |
| 3.2 / 3.4 | CN4 becomes a 6-pin USB-serial header: Q6 → SC-TX through 2K7; SC-RX → IC8 2A4 (bit 7) through 2K7; bit 6 (DIN) has a 100K pull-up. No /M1 qualification. | R34; `SC_32 PartsList.pdf` |
| **3.3 (current)** | I/O decoder E3 = **A7 AND /M1** (diodes D6, D1 with R2 10K). HALT LED (LED2). Two USB-serial headers. Bit 6 is only a 100K pull-up. BOM: Z84C0008PEG, AT28C64B. | R33 p1–p2; `SC_33PartsListOverlay.pdf`; `README.md` "Current Version" |

**Recommendation: emulate 3.3 with the 74C923 first.** The repository calls it current (`README.md`). Its
decoding is the cleanest: no interrupt-acknowledge cycle can strobe a port. And it is what a learner buys
today. Everything software can see is the same on R2, 3.0 and 3.4, except the /M1 qualification and the
level on 86h bit 6. The software-scanned keyboard needs a different ROM build (the `SC-SS` variant) and comes later.

## 3. CPU clock

- **FAST:** XTL1 4.000 MHz in a 74HCU04 Pierce oscillator (IC10A, R20 10M, R19 560R, C12/C13 33 pF), buffered
  by IC10B, to SW1 pin 3 (R33 p1). The manual explains 4 MHz as an easy number for delay loops (UM p6).
  The CLOCK demo says the crystal "must be 4.000000MHz" (`Code/CLOCK.TXT` lines 9–10).
- **SLOW:** IC10E/D/F ring with R21 10K, R22 2K2, P1 20K "SPEED" and C16 100 pF, to SW1 pin 1 (R33 p1). The
  manual uses SLOW for teaching: the multiplex becomes visible (UM p10, p13, p21). **Its frequency range is
  not stated anywhere** (open question Q1).
- No divider, no wait states; SW1 drives CLK directly (R33 p1; R2 sheet 1; R30 p1).
- Monitor delays are consistent with 4 MHz: MSDELAY ("approx. 1 millisecond") is 3997 T, DELONE (≈1 s)
  is 4,159,925 T *(count)* (MON 1694–1707, 2345–2357).
- UM p9 lists the CPU as "Z84, cmos Z80 CPU, 4 or 6 MHz" (the part's rating); the 3.3 BOM lists an 8 MHz
  part. Every revision has a 4.000 MHz crystal.

## 4. Memory map

IC2 74HC138: A, B, C = A13, A14, A15; /E1 = /MREQ, /E2 = GND, E3 = +5V. Y0 = /CS0 "0000h to 1FFFh", Y1 = /CS1
"2000h to 3FFFh", Y2–Y7 not connected (R33 p1, verified on the rendered schematic). Same on R2 sheet 4, R30, R34.

| Range | Device | Notes | Source |
|---|---|---|---|
| 0000–1FFF | IC6 27C64 / AT28C64B | /CE = /CS0, /OE = /RD. No jumper for larger parts. | R33 p1 |
| 2000–3FFF | IC7 6264 | /CS1, CS2 = +5V, /WE = /WR, /OE = /RD | R33 p1 |
| 4000–FFFF | nothing | Fully decoded by A13–A15: **no mirrors** | R33 p1 |

- **Unmapped reads:** there are no pull-ups on the data bus; the only pull-ups are R15–R18 22K on /WAIT,
  /NMI, /BUSREQ, /INT (R33 p1). The value read is undefined (open question Q2).
- **Writes to ROM:** the 27C64 has no write path; the AT28C64B on 3.3 has /WE (wiring: Q3).
- **56K RAM mod:** a 128K SRAM selected whenever the ROM is not, A16 grounded: RAM at 2000–FFFF (RAM56 p1–3).
  Later option.

### Monitor 1.8 RAM use

| Region | Address | Source |
|---|---|---|
| User RAM | 2000–3800 (`RAMSRT`..`RAMEND`) | MON 46–54 |
| Initial monitor SP (`ISTACK`), growing down | 3C00 | MON 51, 337 |
| `BUFFER` | 3E00–3EFF | MON 50 |
| Monitor variables (`VARBLS`) | 3F00–3F62 | MON 49, 103–174 |

Notable variables (addresses from `SCM18-SC/SCM18-SC.lst`'s symbol table): `DISBUF` 3F31–3F36 (display
buffer, +0 = rightmost digit), `ONTIM` 3F37, `OFTIM` 3F38, `MODE` 3F39, `ADRESS` 3F3B, the RST and NMI vectors
`RST08`..`RST66` 3F51–3F5E, `DALLAS` 3F60.

**The brief's "user RAM 2000H–3BFFH, system pointer 3F00H" is monitor 1.4** (V14 lines 18–20: `RAMEND EQU
3BFFH`, `SYSTEM EQU 3F00H`, used as the initial SP). 1.5 moved the stack to 3E00h and 1.8 to 3C00h (MON 23, 51).
In 1.8, 3F00h is `VARBLS`, which system call 43 `VARRAM` returns (MON 570).

**Boot needs RAM at 3F60:** `RESET` writes 55h to `DALLAS` and loops until it reads back 55h ("wait for
smart socket", MON 322–333). That is the Dallas SmartWatch socket option; plain RAM satisfies it.

## 5. I/O map

IC3 74HC138: A, B, C = A0, A1, A2; /E1 = A6; /E2 = /IORQ; E3 = A7 (R2, 3.0, 3.4) or A7 AND /M1 (3.3)
(R33 p1, verified; UM p9). /RD and /WR are **not** inputs to the decoder or the latches.

- **Decoded lines: A7 = 1, A6 = 0, A2–A0.** A3–A5 and A8–A15 are ignored: each port appears 8 times in
  80h–BFh, at any upper byte (UM p9: "7 copies of each … Each is 8 addresses higher").
- **Reads strobe the latches too.** IC1 and IC4 (74HC273) take CLK straight from IO4/IO5 (R33 p2, verified),
  so an `IN` from 84h or 85h clocks whatever is on the (undriven) data bus into the latch.
- **Writes to 86h** enable IC8 against the CPU's own drivers (bus contention); nothing is stored.

| Port | Dir | Device | Bits | Source |
|---|---|---|---|---|
| 80h–83h (IO0–IO3) | — | CN1 only (strobes for add-ons) | CN1: 1 VCC, 2 /RESET, 3–6 IO0–IO3, 7–8 GND, 9–16 D0–D7 | R33 p1 |
| 84h (IO4) | W | IC1 74HC273 segment latch | Q0..Q7 = a, b, c, d, e, f, g, dp (through 100R). /CLR tied high: **reset does not clear it** | R33 p2; UM p8, p15 Table 3 |
| 85h (IO5) | W | IC4 74HC273 scan latch | Q0 = LD6 (rightmost) … Q5 = LD1 (leftmost); Q6 = serial TX (idle high); Q7 = speaker. /CLR = /RESET | R33 p2; UM p15; MON 744 |
| 86h (IO6) | R | IC8 74HC244 | D0–D4 = 74C923 A–E (key code); D5 = DA (1 = key down); D6 = 100K pull-up (the monitor reads it as an active-low "shift"); D7 = serial RX | R33 p2 (verified); UM p18 Table 9; MON 837–853 |
| 87h (IO7) | — | Not used on the board | Single-stepper add-on toggles on any write | UM p24; MON 81, 1978–1987 |

Segment font used by the monitor, 0–F: `3F 06 5B 4F 66 6D 7D 07 7F 6F 77 7C 39 5E 79 71` (MON 718–721).

## 6. Keypad

- **Encoder:** IC9 MM74C923, KBM C10 3.3 µF, OSC C11 100 nF, /OE tied low (R33 p2). 20 keys in a 5 × 4 matrix,
  plus RESET (S21) on /RESET.
- **Polled, never an interrupt.** DA goes only to IC8 (bit 5 of 86h); /NMI and /INT carry nothing but pull-ups
  (R33 p1–p2). The monitor "constantly looks" at the bit (UM p7); SCANKEY polls it (MON 837–853). Only the
  TEC-1F wires DA to NMI (MON 241–246).
- **Codes** (MON 94–97; UM p18–19; matrix R33 p2):

| Key | 0–F | Fn ("FN or GO") | AD | + | − |
|---|---|---|---|---|---|
| Code (bits 0–4 of 86h) | 00h–0Fh | 10h | 11h | 12h | 13h |

- **Physical layout** (photo `SouthernCrossSBC_PCB_R33/SC33Assembled.jpg`, which settles what R33 p2's matrix
  left open): four rows of five keys, `Fn 0 1 2 3` / `AD 4 5 6 7` / `+ 8 9 A B` / `− C D E F`, the function keys
  in the left column. On the assembled board Fn, + and − are red, AD green, the digits yellow; RESET is a
  separate red key left of the keypad's bottom row.
- **Display legends** (same photo): `ADDRESS` over LD1–LD4 and `DATA` over LD5–LD6, and on the filter above each
  digit the bits it shows: `A15-A12`, `A11-A8`, `A7-A4`, `A3-A0`, `D7-D4`, `D3-D0`. The HALT LED (LED2) is at the
  board's bottom left, next to the SLOW/FAST switch SW1.
- **Software-scanned mod** (SSKBD; MON 855–947): 74C923 removed. Rows driven from 85h bits 3..0, columns read on
  86h bits 0–4 with 100K pull-downs. It needs the `SCM18-SC-SS` build.

## 7. Display

- Six common-cathode digits. LD1–LD4 form the ADDRESS group, LD5–LD6 the DATA group. Segments are driven high
  through 100R; each cathode goes through a BC547 (BC337 on the 3.3 BOM) (R33 p2; UM p8).
- **Monitor multiplex, `SCAND`** (MON 735–766): for each digit, starting at LD1 (`C = 20h`, `DISBUF+5`):
  1. segments → 84h;
  2. `C OR 40h` → 85h (digit on);
  3. `ONTIM` DJNZ loops;
  4. `40h` → 85h (digit off);
  5. `OFTIM` DJNZ loops.

  At the end it clears 84h. The digit is switched off before the next segment value is written, so the
  monitor itself does not ghost.
- `ONTIM`/`OFTIM` are 08h/20h on the 74C923 build and 10h/08h on the software-scan build (MON 381–394). For
  the 74C923 build: digit period 632 T, of which 138 T are lit; one `SCAND` takes 3927 T; the idle loop
  (SCAND + SCANKEY) is ≈4089 T, so the display refreshes at about 978 Hz with ≈3.4 % duty per digit *(count)*.
- The manual teaches static latching (UM p15 Table 4: one pattern latched, then `HALT`). It also shows the
  multiplex becoming visible at SLOW speed (UM p21).

## 8. Interrupts

- No on-board INT or NMI source. No timer, no 555, no CTC (R33 p1). With no data-bus pull-ups, an IM 2 vector
  would be undefined.
- Monitor: `IM 1` (MON 338), `EI` after initialisation (MON 396). RST 38h jumps through `RST38` (default
  `SSTEP`, the breakpoint and single-step register display); NMI 66h jumps through `RST66` (default `RESET1`).
  RST 08–28 go through RAM vectors defaulting to `RESET1` (MON 186–250, 342–352).
- Interrupt sources come only from add-ons: the single stepper (INT; UM p24), SC-DEBUG (`SC-DEBUG/Readme.MD`),
  and the 6850's /IRQ through jumper J6.

## 9. Sound

- 85h bit 7 → R9 1K → T7 BC547 → magnetic transducer B1 from +5V through R11 100R. No filter (R33 p2).
- `TONE` toggles bit 7 with bit 6 held high and bits 0–5 = 0, so the display is dark while a tone plays
  (MON 1286–1309). Half-period = 62·A + 51 T *(count)*. The key beep is two tones of ≈876 Hz and ≈2176 Hz,
  together ≈92 ms *(count)* (MON 1331–1336). The board beeps twice at reset (MON 389–390; UM p10).

## 10. Serial and add-ons

- **Bit-banged serial:** TX on 85h bit 6 (idle high), RX on 86h bit 7. 8 data bits LSB first, 2 stop bits,
  no inversion in code (MON 1716–1795). Baud constants at MON 86–90: 300 = 0220h, 1200 = 0080h, 2400 = 003Fh,
  4800 = 001Bh (the default, MON 374), 9600 = 000Bh. At 4 MHz the 4800 constant gives ≈4866 baud *(count)*.
  `INTELH` (Fn 1, system call 32) loads Intel HEX through it; `SCBUG` is a serial monitor (Fn Fn).
- **SC-6850 serial board:** 6850 ACIA with its own 74HC138. Default slot 80h = control/status, 81h = data,
  7.3728 MHz ÷ 64 = 115200 baud, /IRQ to /INT through J6
  (`SC-6850_Serial/SC-Serial_R2/SC-Serial_V3_Schematic.pdf`; `SC-6850_Serial/Code/ACIA.asm` 31–34). The
  default slot collides with IO0/IO1.
- **SC-8x8 LED matrix:** two 74HC273 latches; X = row data and Y = column select, strapped to any of IO0–IO3.
  The monitor's `SKATE` and the games use X = 80h, Y = 82h (`SC-8x8_LED_Matrix/SC-8x8_R4/SC-8x8_R5_Manual.pdf`;
  MON 2455–2500; `SC-8x8_LED_Matrix/Games/*.asm`).
- **Relay board:** the monitor writes to IO1 (81h) (MON 2286–2330). No schematic in the repository.

## 11. Monitor ROM

| Build (`SouthernCrossSBC_Monitor/SCMonitorV18/`) | Switches (MON 38–41) | Size | SHA-1 |
|---|---|---|---|
| `SCM18-SC/SCM18-SC.bin` (stock board, 74C923) | `74C923` | 8192 | `4a625d5522c54b5445ca6b6765b990495073804e` |
| `SCM18-SC-SS/SC18-SC-SS.bin` (software keyboard) | — | 8192 | `0f4ae614beaf257505385726ef394d536dcd4d32` |

- **Ship `SCM18-SC.bin`.** 1.8 is current (`SouthernCrossSBC_Monitor/README.md`). 1.81 is a beta
  (`SCMonitorV181_Beta/`), and 1.4 has an older RAM layout.
- **Version history:** 1.2 (01/93) through 1.8 (03/2023) (MON 14–36). Calls 0–30 kept their numbers since 1.2
  (`Code/HEADER12.Z8T`).
- **System calls:** load C with the number, then `RST 30h`. The dispatcher indexes the table at 0100h,
  preserving AF, BC, DE, HL; calls 46–127 trap to `HALT` (MON 221–316). The 46 calls are listed in INC
  lines 121–166. Examples: 1 `VERS` (A = 18h), 2 `DISADD`, 3 `DISBYT`, 5 `SCAND`, 9 `SKEYIN`, 20 `TONE`,
  21 `BEEP`, 31 `SCANKEY`, 32 `INTELH`, 43 `VARRAM`. Because the call number is in C, not an inline byte, the
  disassembler needs no special case.
- **Keys at the prompt** (MON 401–562, 1539–1547):
  - hex digits edit the data or the address;
  - AD toggles between the two;
  - + and − step the address (with repeat);
  - Fn then a key: 0 GO, 1 Intel HEX load, 2/3 block start/end, 4 move, 5 checksum, 6 relative-branch
    calculator, 7 single step, 8/9/A tunes, B beep on/off, C game, D relays, E 8x8 kaleidoscope, F clock,
    Fn SCBUG.
- **GO** (`GOEXEC`, MON 1556–1560): `BEEP`, wait for key release, `JP (HL)` with HL = (`ADRESS`), IM 1,
  interrupts enabled. A plain `RET` from the program returns to the monitor. `C=0; RST 30h` restarts it.
  `RST 0` is a cold reset. There is no auto-run hook.
- **Cold boot** (MON 325–396):
  1. `DALLAS` wait;
  2. SP = 3C00h, IM 1, vectors;
  3. user-RAM checksum;
  4. `SERINI` at 4800;
  5. two beeps;
  6. `EI`;
  7. the prompt, showing address 2000 and the byte stored there (UM p5, p10).

## 12. Reference behaviour (regression candidates)

| Program | Where | What it does |
|---|---|---|
| `SCMTest.asm` | `SouthernCrossSBC_Monitor/SCMonitorV18/` | Hex counter on the address digits through system calls 4, 2, 5 |
| `MULTI.HEX` | `Code/` | Raw multiplexing demos writing 84h/85h directly (load 2100h–2300h) |
| `MOVE3.HEX` | `Code/` | One lit segment moved by the C and F keys; polls 86h bit 5 |
| `3DIGIT.HEX` | `Code/` | 3-digit decimal counter: + up, − down, AD clears |
| `CLOCK.HEX` | `Code/` | 24-hour clock calibrated for 4.000 MHz (empirically, so not an exact oracle) |
| Dodge, Snake, Breakout | `SC-8x8_LED_Matrix/Games/` | 7-segment display + 8x8 matrix at once (add-on milestone) |
| Videos | `SouthernCrossSBC_Monitor/SCBUG10/scbugdemo.mp4`, `SC-ALED/Ghost.mp4` | Real hardware: the display's look; the second is an add-on |

The `.HEX` demos are CP/M-padded (^Z and junk after `:00000001FF`), so a loader must stop at the EOF record.

## 13. Conflicts between sources

1. **DIN1/DIN2 on R2/3.0:** the R2 schematic puts DATA IN1 on IC8 pin 17 (D7). `SouthernCrossSBC_PCB_R3/Readme.md`
   item 6 says the labels were swapped. UM p28 agrees with the schematic. The monitor reads RX on bit 7
   (MON 1764). This does not affect 3.3.
2. **2400 baud constant:** 0030h in UM p28, 003Fh in MON 88. The ROM's value wins for emulation.
3. **UM p17 Table 8:** the mnemonics for segments g and f disagree with its own hex column and Table 3. The hex
   column is right.
4. **Revision numbering:** the 3.4 schematic sits in the `R32` folder, and 3.3 is dated after 3.4. `README.md`
   calls 3.3 current.

## 14. Open questions

| # | Question | Affects | How to settle |
|---|---|---|---|
| Q1 | Frequency range of the SLOW RC oscillator (P1 20K, C16 100 pF, 74HCU04) | the SLOW setting | Ask Craig Jones, or measure a board; meanwhile a documented assumption |
| Q2 | Value read from unmapped memory (4000–FFFF), from ports outside 80h–BFh, and the value an `IN` from 84h/85h latches | edge-case behaviour | Measure on a board; meanwhile assume FFh (the HT-1080Z's choice), documented |
| Q3 | AT28C64B /WE wiring on 3.3: can the CPU write the EEPROM in circuit? | ROM writes | Re-read R33 p1 at /WE; ask |
| Q4 | 74C923 debounce time (KBM 3.3 µF) and scan rate (OSC 100 nF); DA timing | keypad timing | The National datasheet (not in the repository) gives the formulas; measure |
| Q5 | Physical key layout confirmed against a photo of a built board | the keypad panel | `SC33Assembled.jpg`; ask |
| Q6 | Real ghosting and brightness of the monitor's own scan | the persistence model's constants | A video or photo of a board, or ask a board owner |
| Q7 | RX (86h bit 7) level with nothing on the header | serial idle | Measure; assume 1 (mark) |
| Q8 | The relay board's circuit | add-on milestone | Silicon Chip Dec 1993; ask |
| Q9 | Did 3.3 keep the HALT LED wired to /HALT only? | the HALT indicator | R33 p1 LED2/R14 |

## 15. Licence

MIT, "Copyright (c) 2021 Craig RS Jones" (`LICENSE`). It covers the schematics, the monitor source and the
binaries. Shipping `SCM18-SC.bin` is allowed if the copyright notice and the licence text go with it (in the
ROM readme and `THIRD_PARTY_NOTICES.md`; see the plan's §0). The monitor contains "music and sound code
from Talking Electronics TEC-1 monitor, MON-1, by John Hardy and Ken Stone" and a 16-bit multiply from Zaks
(MON 8–12). The repository publishes the whole file under its MIT licence. Whether John Hardy and Ken Stone's
part needs its own credit or permission is not settled by the sources; the plan keeps the credit the source
carries (decision D3) and lists it among the questions for Craig Jones.
