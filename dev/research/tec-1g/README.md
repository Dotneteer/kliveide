# TEC-1G research pack

The hardware and software facts behind `dev/plans/TEC1G_PLAN.md`. Every number below has a source. **UNCONFIRMED**
marks what no source settles (collected in §16). **DERIVED** marks what Klive worked out from a cited source (a
reading of the schematic, a T-state count of a cited listing); a test pins each of those once a core exists.

Compiled 2026-12-19. Scope: the TEC-1G mainboard (schematic v1.22, board revision "Production v1.21+"), its ROMs
(MON3, DIAGs, BMON, MON-1B), its keyboards and the expansion cards in the same repository. The classic TEC-1 is
`dev/research/tec-1/README.md` (cited here as **T1-RP §n**); this pack records the 1G as a delta from it.

## 1. Sources

All TEC-1G files are cited from **one commit** of Mark Jelic's repository,
`github.com/MarkJelic/TEC-1G` at `f67f3ca5e5ca769a2f0dbad156c9da68532234ab` (2026-12-10). The `tec1group/TEC-1G`
mirror was at `1b2b51e125d3f200bbfd643aaeecce5ec3b0cac6` on the same day. Milestone 0 compared them (§16 Q15): the
mirror's head is an ancestor of Mark Jelic's, 80 commits behind, and the two trees are identical under `ROMs/`,
`Schematics/` and `Docs/`, so every citation here holds for both.

| Short | What | Where |
|---|---|---|
| **SCH** | `TEC-1G_Schematic_v1-22.pdf`, one A2 sheet, KiCad 8.0.9, "Rev 1.22", 2025-03-15, "Board revision: Production v1.21+". Cited by **part reference** (U10, JP1, RN1) and the sheet's own notes; read from a 220-260 dpi render | repo root |
| **MM** | `Documentation/memmap.md`, by line | |
| **IOP** | `Documentation/ioports.md`, by line | |
| **FD** | `Documentation/Functional Description.md`, by line | |
| **CON** | `Documentation/connectors.md`, by line | |
| **JS** | `Documentation/Assembly/Jumpers+Switches.md`, by line | |
| **RR** | `ROMs/readme.md`, by line | |
| **README**, **ER** | repo `README.md`, `Errata.md`, by line | |
| **M3** | MON3 v1.6 source `ROMs/MON3/source/mon3.z80` by line; `snd:`, `rtc:`, `gl:`, `pata:`, `dis:` for `sound.z80`, `rtc.z80`, `glcd_library.z80`, `pata_fat32.z80`, `disassembler.z80` | |
| **API**, **RN** | `ROMs/MON3/api.md`, `ROMs/MON3/release_notes.md`, by line | |
| **LCS** | `Documentation/LCD_Cheat_Sheet.pdf` v1.1 (Brian Chiha), by page: p1-p2 the instruction set and example code, p3 the HD44780 "Character Table" as an embedded raster (918 x 1098 pixels) | |
| **G** | *MON3 User Guide* v1.6 (`ROMs/MON3/MON3_User_Guide_v1.6.pdf`, 92 pages), cited as G p*n* (PDF page) | |
| **DR**, **DS**, **DM**, **DI**, **DSV** | DIAGs: `ROMs/DIAGs/readme.md`, `source/Diags_Shadow.asm`, `Diags_Main.asm`, `Diags_includes.asm`, `Diags_Strings_Variables.asm`, by line | |
| **KB** | `Keyboards/Tactile/Z80-Matrix_Tactile-Keyboard_Schematic.pdf` (Rev 1.1) and `Keyboards/Mechanical/TEC-1G_Matrix-Mechanical-Keyboard_Schematic-v10.pdf` (Rev 1.0) | |
| **T1-RP** | Klive's TEC-1 research pack, `dev/research/tec-1/README.md` | this repo |

Working notes with every line citation of the MON3 and DIAGs readings were made during the research; the facts that
matter are copied below with their citations, so nothing here depends on those notes.

**Documentation errors found** (the schematic and the ROM code win where they disagree):
- MM L9 gives Bank 0 as "$0000 to $03FF"; it is 0000-3FFF (MM L88-95, SCH U3).
- MM L53 says EXPAND selects the half "that appears in bank 3"; the section and IOP L100-101 are about bank 2.
- MM L70 says "$1000 bytes (2K0) ... $0800 to $0FFF"; that range is 800h bytes.
- IOP L44-45 says CART reads 0 when a cartridge is fitted; the schematic pulls CART **down** (R27 10k to GND, SCH
  U18 inputs) and both MON3 (M3 310-313) and DIAGs (DS 355-373) treat **1** as present. Klive follows the code.
- FD L183 says the matrix is scanned "by use of ... OUT (C),A"; MON3 and DIAGs scan with `IN A,(C)` (M3 2191-2229).
- MM L64 calls the ROM Lo/Hi switch SW6; SCH v1.22 has SW3 ("ROM") and SW4 ("SELECT") on the ROM's A14 and A15.

## 2. The machine in one paragraph

A Z80 at 4.000 MHz from a crystal oscillator module or at the TEC-1's RC speed (SW2); a 28-pin ROM socket (2K to 64K
chips, jumpered) whose 16K window sits at C000-FFFF and whose first 2K is also "shadowed" to 0000-07FF after RESET;
32K of RAM at 0000-7FFF with bank 1 (4000-7FFF) write-protectable; an expansion socket at 8000-BFFF with a
software-selected 16K half; the TEC-1's 74C923 hex keypad, six multiplexed digits and speaker on the TEC-1's ports
00-02; a system latch at FFh and a system input port at 03h; an HD44780 20x4 LCD at 04h/84h; a scanned 64-key matrix
keyboard and joystick at FEh; bit-banged serial through an FTDI module on port bits; an eight-LED status bar; two RGB
"disco" LEDs; and expansion connectors (Z80 bus, TEC-Deck, TEC Expander, GPIO). The title block says "Modelled on the
TEC-1 rev.D with DAT add-on" (SCH).

## 3. Clock

| Fact | Source |
|---|---|
| SW2 selects the CPU clock: **FAST** = X1, a 4 MHz oscillator module (pin 8 through R33 0R); **SLOW** = the TEC-1 RC oscillator on U1 (4049) | SCH SW2, X1, U1; FD L49-51 |
| The RC parts are the TEC-1's: C4 100 pF, R2 2k2, VR1 20k "SPEED", R3 10k | SCH U1 area; T1-RP §3 (TE10 p67: 100 pF, 2K2, 20K pot, 10K) |
| **DERIVED:** the same circuit, so the TEC-1's range applies: 250 kHz to 2 MHz (TE10 p63). DIAGs' readme: the slow clock is "around 500KHz (with some uncertainty)" | T1-RP §3; DR L169-171 |
| MON3 is written for 4.0 MHz: the serial rate, the scan rate, the notes; "FTDI will not work with the TEC-1 slow clock" | FD L53, L177; snd:4, snd:86-87 |
| The 4 MHz is not divided (the module feeds /CLK directly) | SCH X1-SW2-U2 pin 6 |
| JS L19-20: "You CANNOT have both the SPEED switch and the Max4544 chip installed" — an alternative clock selector that SCH v1.22 does not show | JS L19-20; **UNCONFIRMED** (Q5) |
| No wait-state source on the board: /WAIT is pulled up (R8 10k) and goes only to the expansion connectors | SCH U2, R8, J3 pin 18 |

## 4. Memory

### 4.1 Decoding (SCH "Memory Management Unit", FD L77-101)

| Part | What it does | Source |
|---|---|---|
| U3 74HCT138 | A14, A15 (with /MREQ) select one 16K bank: **/MS2** bank 0 (0000-3FFF), **/MS4** bank 1 (4000-7FFF), **/MS6** bank 2 (8000-BFFF), **/MS8** bank 3 (C000-FFFF) | SCH U3; CON L71-78 |
| U4 74HCT688 | Low (P=R) when A11-A15 are all 0 **and** /SHADOW is 0: "the CPU is addressing the lowest 2K range" | SCH U4 and its note; FD L85-87 |
| U5, U6 | **ROM select** "IF any address in the lower 2K is requested (with Shadow ON) OR ... within the top 16K"; **RAM select** "OTHERWISE ... if the address falls within the lower half (32K)" | SCH sheet note above U5-U7 |
| U14 | /WR to the RAM is blocked when PROTECT is 1 and bank 1 is addressed | SCH U14; FD L99-101 |
| Bank 2 | Not part of the MMU: U9 is selected by /MS6 "at all times" | FD L93, L113; SCH U9 |

**DERIVED** from the note above: while shadow is on, an access to 0000-07FF selects the ROM and **not** the RAM, so a
write there is lost (the ROM's /OE is /RD) and the RAM under it keeps its contents. FD L95 promises a truth table
("<Insert MMU truth table here>") that is missing: Q3.

### 4.2 The map

| CPU address | Content | Source |
|---|---|---|
| 0000-07FF | **Shadow on** (latch bit 0 = 0, the reset state): ROM chip offset 0000-07FF of the selected 16K window (the same bytes as C000-C7FF). **Shadow off**: RAM | MM L35-39; IOP L94-96; SCH U4 |
| 0800-3FFF | RAM (U8, 62256, low 16K) | MM L88-95; SCH U8 |
| 4000-7FFF | RAM (U8, high 16K), read-only while PROTECT = 1 | MM L41-48; IOP L97-99 |
| 8000-BFFF | U9: empty, or a RAM or ROM of 8K-32K; a 32K chip's A14 is the latch's EXPAND bit | MM L50-59; FD L113-115; IOP L100-101 |
| C000-FFFF | U7: the ROM's selected 16K window | MM L61-66; FD L105-107 |

- **Empty space reads FFh**: the data bus has 10k pull-ups to +5V (SCH RN1 on D0-D7). An empty U9 therefore reads FFh;
  DIAGs requires that "an empty bank 2 must not hold written patterns" (DR L140-153). **DERIVED.**
- **No mirroring** above the 1G's decoders: all of A11-A15 are decoded (SCH U3, U4).
- U8 is one 32K chip on A0-A14 (SCH U8), so banks 0 and 1 are contiguous RAM.
- DIAGs' RAM sizer expects 32768 bytes (0000-7FFF) on a stock board, 49152 with a 32K RAM in U9, 16K with PROTECT,
  14K (0800-3FFF) with PROTECT and SHADOW, 30K with SHADOW only (DR L111, L140-153).

### 4.3 The ROM socket (U7) and its switches

| Fact | Source |
|---|---|
| U7 is a 28-pin socket wired as a 27C512 (64K); the sheet calls it "16K ROM" | SCH U7 |
| "ROM SIZE" jumpers JP3, JP4, JP5: positions 1-2 for a 24-pin 2716/2732 placed "in the upper end of the 28 pin socket", 2-3 for 28-pin chips | SCH note above U7; RR L22-25; JS L7-9 |
| SW3 ("ROM", the Lo/Hi switch) drives ROM A14 through JP4 (28-pin) and A11 through JP5 (24-pin, a 2732's halves, "just like on the TEC-1"); SW4 ("SELECT") drives ROM A15 | SCH SW3, SW4, JP4, JP5; MM L64; FD L107; JS L8 ("Use the A14 and A15 switches/jumpers to switch between the monitors") |
| ROM A0-A10 and A12 come straight from the CPU; A11 and A13 through JP5/JP3 | SCH U7 |
| **DERIVED:** a 2K or 4K chip repeats through the 16K window (only A0-A10 reach it), and a 16K-64K chip shows one 16K quarter chosen by SW3/SW4. The exact jumper nets for 8K chips are **UNCONFIRMED** (Q4) | SCH U7, JP3-JP5 |
| The switches are wired to address lines: flipping one changes the ROM under a running CPU (TE14 asks for RESET to be held on the TEC-1) | SCH SW3, SW4; T1-RP §2 |
| "If burning your own ROM, place older monitors at the start of the ROM ... so that they will be SHADOWed to 0000h" | FD L109 |

### 4.4 The expansion socket (U9)

"EXP SIZE" jumpers JP6-JP8 and SW5A/SW5B ("27C256") wire U9 for a 24-pin 6116/2K chip or a 28-pin 8K-32K chip; A14 of
a 28-pin chip comes from **EXPAND** (SCH U9, JP6-JP8, SW5; JS L11-13). "If the device in U9 is 16k or less in size,
or U9 is empty, EXPAND has no effect" (MM L59; FD L115). The default kit leaves U9 empty (MM L23-27); a cartridge
"will place its onboard ROM in Bank 2" (MM L57, a future feature).

## 5. I/O map

### 5.1 The decoders (SCH "I/O Decoders")

| Decoder | Inputs | Ports | Source |
|---|---|---|---|
| **U10** 74HCT138 | A0-A2 select; E1 = /IORQ; E3 = /M1 (no select during interrupt acknowledge); E2 = a diode OR of **A3-A6** (D3-D6, pulled down by R12): enabled only when A3-A6 are all 0. **A7 and A8-A15 are not inputs** | 00-07, mirrored at **80-87** | SCH U10, D3-D6, R12; FD L73; IOP L9, L72 |
| **U12** 74HCT138 | A0-A2 select; E1 = /IORQ; E3 = /M1; E2 = U11A (74HCT30, an 8-input NAND) of **A3-A7** (its other inputs tied high): enabled when A3-A7 are all 1. A8-A15 not decoded | F8-FF | SCH U12, U11A; FD L75 |

So ports 08-7F and 88-F7 select nothing and read FFh (RN1). Neither decoder takes /RD or /WR: **an `IN` from a latch
port clocks the latch, and an `OUT` to an input port enables its buffer against the CPU's own drive** (DERIVED from
SCH U10, U12, U13, U16-U19; the TEC-1 has the same property, T1-RP §5, Klive's TEC-1 Q5).

### 5.2 Ports

| Port | Dir | Device | Bits | Source |
|---|---|---|---|---|
| **00h** (80h) | IN | KEYB: U15 74C923 outputs (/XOE = select) | 0-4 the code of the last key (kept after release); 5 **Fn/Shift**, 0 while held (key "Fn" through D7 onto D5); 6, 7 not connected, read 1 (RN1) | IOP L11-16; FD L121; SCH U15, D7, RN1 |
| **01h** (81h) | OUT | DIGITS: U16 74HCT273 | 0-5 digit select, bit 5 leftmost, bit 0 rightmost; 6 **serial TX** to the FTDI and the disco LEDs' common (Q3); 7 **speaker** (Q8) | IOP L18-21; SCH U16, Q3, Q8 |
| **02h** (82h) | OUT | SEGS: U17 74HCT273 | 0 a, 1 f, 2 g, 3 b, 4 dp, 5 c, 6 e, 7 d (the TEC-1's table) | IOP L23-33; T1-RP §5 |
| **03h** (83h) | IN | SIMP: U18 74HCT373, transparent (LE and /OE from the select) | 0 CONFIG "K" (matrix keyboard), 1 CONFIG "P" (protect), 2 CONFIG "E" (expand), 3 EXPAND (latch bit 2 read back), 4 CART (1 = present, pulled down), 5 G.INPUT (pulled down), 6 **/KDA** (0 = key pressed), 7 **serial RX** from the FTDI | IOP L35-50; SCH U18, DIP1, R26-R30, J5; M3 1103-1104 |
| **04h** | IN/OUT | LCD instruction (RS = A7 = 0); IN reads busy flag (bit 7) and address counter | | IOP L52-54; CON L116-118; SCH LCD1 |
| **84h** | IN/OUT | LCD data (RS = 1); IN reads DDRAM/CGRAM | | IOP L56-57; M3 2418-2433 |
| **05h** (85h) | OUT | TEC Expander select "8x8 Port 05h" (no device on the board) | | IOP L59-62; CON L19 |
| **06h** (86h) | OUT | TEC Expander select "8x8 Port 06h" | | IOP L64-67; CON L20 |
| **07h** / **87h** | OUT | GLCD (TEC-Deck card), RS = A7 | | IOP L69-70; CON L54-63; M3 24-25 |
| F8h-FDh | — | Select lines to the connectors only (IObus, TEC Expander, GPIO); FCh is the RTC's and FDh the SD card's by convention | | CON L52-65, L133-140; IOP L77-81 |
| **FEh** | IN | MATRIX: U19 74HCT245 buffers the keyboard columns KD0-KD7; A8-A15 drive the rows through Q9-Q16 | 0 = key down; idle FFh (RN2/RN3) | IOP L83-86; FD L183-185; SCH U19, Q9-Q16 |
| **FFh** | OUT | SYSTEM LATCH: U13 74HCT273, **cleared by RESET** | 0 **/SHADOW** (0 = shadow on), 1 **PROTECT**, 2 **EXPAND**, 3-6 FF-D3..D6 (to the MEMbus connector only), 7 **CAPS** (the keyboard's LED) | IOP L88-109; FD L153-161; SCH U13; CON L80-83 |

Facts about the table:
- RESET reaches U13, U16 and U17 through the buffered U5D: "This ensures the displays start up blank, and also blank
  when RESET is pressed" (FD L59-61, L139). **This differs from the TEC-1**, whose 8212 latches RESET does not clear
  (T1-RP §5, TE10 p66).
- Port 03h bit 3 is the latch's EXPAND, read back (IOP L42-43; SCH U18 D3); bits 0 and 1 of the latch are not readable.
- The LED bar BAR1 shows all eight latch outputs, plus the speaker (SPK) and HALT LEDs when a 10-segment bar is fitted
  (SCH BAR1; JS L25). Bit 0 is lit after RESET because the LED shows the /SHADOW net (IOP L92).
- **DERIVED quirks** (§5.1): `IN A,(FFh)` loads FFh from the pull-ups into the system latch (shadow off, protect on,
  EXPAND high, CAPS on); `IN A,(01h)`/`(02h)` load FFh into the display latches; `OUT (03h),A` and `OUT (FEh),A` meet
  a driven bus. MON-1B's bundled sequencer writes ports 03h and 04h (its ".asm" `PORTSLOW 03h`, `PORTFAST 04h`), the
  1G's input port and LCD (Q6).

### 5.3 Connectors that matter to software

TEC Expander J3: +5V, /RESET, selects 05h, 06h, F8h, F9h, D0-D7, /WR, /WAIT, CLK, **/INT** (CON L13-36). IObus J6:
selects F8h-FDh, CART, GIMP, GLCD-07 (CON L51-65). MEMbus J7: /MS2-/MS8, /ROM_CS, /RAM_CS, /SHADOW, PROTECT, EXPAND,
FF-D3..D6 (CON L67-84). Z80 bus J1/J2: the CPU pins, with pin 28 repurposed as an inverted /RD for the GLCD (CON
L6-10). GPIO J10 v1.3 adds the FTDI TX/RX (GPIO `readme.md` L14-18).

## 6. Keypad, matrix keyboard and joystick

### 6.1 Hex keypad

| Fact | Source |
|---|---|
| "This part of the 1G is unchanged from the TEC-1": U15 74C923, 20 keys, OSC 100 nF (C6), KBM 1 µF (C7) — the TEC-1's debounce parts | FD L117-121; SCH U15, C6, C7; T1-RP §6 |
| Layout (4 rows x 5 columns): AD 3 7 B F / GO 2 6 A E / − 1 5 9 D / + 0 4 8 C; Fn (the TEC-1's Shift) apart | SCH hex keypad |
| MON3's codes: 00-0Fh hex, 10h +, 11h −, 12h GO, 13h AD (the TEC-1's) | M3 67-71 |
| DA goes through a 4049 inverter (U1 I3/O3) to **/KDA**, read at port 03h bit 6 (0 = pressed) — the DAT board's polling interface; "the famous JMON resistor is not required" | SCH U1, U18; FD L119; IOP L48-49 |
| **NMI jumper JP1** (/NMI, pulled up by R7 10k): pins 2-3 "KB" connect /KDA, so every key raises NMI as on the TEC-1; pins 1-2 connect **/HALT** ("used for Breakpoints on Halt"); open = no NMI. "If using MON1/2 then it needs to be installed on pins 2-3 (KB)"; it "can be left open if using JMON/BMON/MON3" | SCH JP1 and its note; JS L15-16; G p30 |
| Fn held at RESET forces MON3's cold start; MON3 reads the key code with bit 5 flipped so bit 5 = Fn | M3 341-343, 1115-1117 |
| The pad's switches can be Gateron low-profile keys with LEDs (JP5 backlight) — cosmetic | FD L123-125 |

### 6.2 Matrix keyboard (J4)

| Fact | Source |
|---|---|
| Rows are A8-A15, each through a BC557 (Q9-Q16); columns are the data bits through U19; "a keypress is read as a 0 in any bit" | FD L183-185; SCH Q9-Q16, U19, RN2, RN3 |
| Software puts the row mask in B and reads `IN A,(C)` with C = FEh; MON3 drives one row low at a time (FEh, FDh ... 7Fh) and computes key code = 8 x row + bit | M3 2191-2229 |
| The layout (row = address line, column = data bit), identical in MON3's table and both keyboard schematics: | G p38; KB |

| Row (B) | D0 | D1 | D2 | D3 | D4 | D5 | D6 | D7 |
|---|---|---|---|---|---|---|---|---|
| A8 (FEh) | Shift | Ctrl | Fn | Up | Down | Left | Right | Caps |
| A9 (FDh) | Del | Tab | Enter | — | Esc | Space | ' | , |
| A10 (FBh) | − | . | / | 0 | 1 | 2 | 3 | 4 |
| A11 (F7h) | 5 | 6 | 7 | 8 | 9 | — | ; | — |
| A12 (EFh) | = | — | — | — | A | B | C | D |
| A13 (DFh) | E | F | G | H | I | J | K | L |
| A14 (BFh) | M | N | O | P | Q | R | S | T |
| A15 (7Fh) | U | V | W | X | Y | Z | — | \ |

- MON3 maps Esc → AD, Enter → GO, Left → −, Right → +, 0-9 and A-F to the hex keys (M3 1130-1181). CONFIG switch "K"
  (port 03h bit 0) makes MON3 read the matrix and ignore the hex pad (M3 1099-1101; G p17).
- Caps toggles latch bit 7, which lights the keyboard's Caps LED (M3 2985-2994; SCH J4 "CAPS").
- DIAGs' ASCII table swaps `/` and `\` against MON3 and the schematics (DIAGs `matrix_library.asm` L272, L278): a
  DIAGs quirk, not a hardware fact.
- The J4 connector also carries RESET for a keyboard reset key (FD L187; SCH J4).

### 6.3 Joystick

- The mainboard's J9 (DE-9, "the ATARI joystick standard, supporting two fire buttons") and the tactile keyboard's two
  joystick sockets put the directions and buttons on the **column** lines and the stick's common on a **row**: the
  left stick on **A11**, the right on A12 (KB; CON L91-102). **DERIVED** for J9: its common runs to the KA11 row
  (SCH J9). Pins 1-4 up, down, left, right → D0-D3; pin 6 (fire A) → D4 (KB).
- MON3 reads it with B = F7h (only A11 low) and `CPL` (M3 2242-2249). The stick therefore shares row A11 with the
  keys 5-9 and `;`: holding a direction reads as a key, which the hardware does not separate (DERIVED; MON3's comment
  does not address it).
- The fire-bit names disagree: API L238-246 calls 40h "Fire 1" and 10h "Fire 2"; the schematics and DIAGs (DM
  L1584-1596) put the Atari fire (pin 6) on D4 = 10h. Klive follows the wiring.

## 7. Displays

### 7.1 Seven segments and the disco LEDs

- "Largely unchanged from the TEC-1": U17 segments, U16 digits, a transistor per digit (Q1, Q2, Q4-Q7), no segment
  resistors (FD L127-135; SCH). The segment and digit bit tables are the TEC-1's (§5.2), so Klive's TEC-1 tables apply.
- MON3's scan: per digit `out (02h)`, `out (01h)`, `ld b,40h / djnz $`, then digits off; **912 T per digit, about
  859 T lit**, six digits leftmost first, about 5.5k T a pass (M3 980-1002, DERIVED count). The main loop alternates
  the scan with the key poll (M3 461-467), so the duty a frame sees is lower than 859/5.5k: measure it (as the TEC-1's
  `IND_DUTY_REF` was measured).
- **Disco LEDs** L4 and L5 are two RGB LEDs on the segment lines, switched by Q3 like a seventh digit: L4 red = a, green
  = f, blue = g; L5 red = dp, green = c, blue = e (SCH "Disco LEDs"). DIAGs selects them with port 01h = 40h and
  drives red/green/blue with 11h/22h/44h (DM L1128, L1302-1336). **DERIVED:** Q3's base is port 01h bit 6 — the serial
  TX bit — which is why MON3 copies TX bits to port 02h "to disco leds" (M3 1273-1304) and sets 44h "Disco Blue"
  (M3 2544-2549).
- MON3's display scan writes 0 to port 01h bit 6, so the TX line sits low whenever MON3 is idle (M3 980-1002, 1260-1266).

### 7.2 The 20x4 LCD

| Fact | Source |
|---|---|
| "Support for any HD44780 chipset based LCD"; the 1G expects a 20x4 (FD L143 says "40x4", contradicted by CON L111, MM, MON3 and the sheet's "LCD 20 Characters x 4 Lines") | FD L141-151; CON L110-111; SCH LCD1 |
| Pinout: RS = A7, R/W = /RD inverted (a 4049 gate), E from U6C on the 04h select, D0-D7 8-bit | CON L113-128; FD L147; SCH LCD1, U6C |
| MON3 initialises with **38h, 01h, 06h, 0Ch**, a fixed delay of about 26.6 ms before each (no busy check), on every reset | M3 1051-1061, 3526-3530 |
| After that MON3 polls the **busy flag** (port 04h bit 7) before every byte | M3 193-201, 1083-1089 |
| Commands used: 01h clear, 02h home, 0Ch, set-DDRAM 80h+; row starts **80h, C0h, 94h, D4h** (DDRAM 00h, 40h, 14h, 54h) | M3 73-77, 751-754; rtc:679 |
| MON3 **reads DDRAM back** through port 84h (40 bytes a row) to save and restore the screen around a breakpoint | M3 2418-2455 |
| MON3 defines no CGRAM characters but prints the ROM-font codes A5h, F4h and 7Eh; DIAGs loads 8 CGRAM characters | M3 76, 3617-3620; DM L440-571 |
| DIAGs reads port 84h **immediately** after the last init byte (one NOP) and needs **20h** (a space after the clear); otherwise it halts at checkpoint 1 | DS L167-175 |
| Which character ROM (HD44780 A00 Japanese or A02 European) the kit's LCD has | **Evidence for A00** (Q8): the kit's own cheat sheet prints the A00 table (LCS p3: ¥ at 5Ch, → at 7Eh, katakana at A1h-DFh), as does G p89; no photo of a kit module's part number yet |
| Klive's A00 glyphs | Read dot by dot from LCS p3 (`dev/scripts/hd44780-font-from-table.cjs`, which also checks the shipped table); E0h-FFh are 5 x 10 there, a 5 x 8 module shows their top eight rows |
| The busy flag is bit 7 of port 04h; bits 0-6 are the address counter | LCS p1 |

### 7.3 LEDs

HALT LED L2 on /HALT; speaker LED; the STATUS bar (§5.2); power LED (SCH; FD L67, L137).

## 8. Interrupts

- **NMI**: from JP1 only — the keypad's /KDA, /HALT, or nothing (§6.1). Edge-triggered on the Z80.
- **INT**: pulled up (R6 10k); driven only from the expansion connectors (TEC Expander pin 20, the Z80 bus) — nothing on
  the mainboard drives it (SCH U2, R6; CON L36).
- MON3 contains **no `EI`, `DI`, `IM` or `HALT`**: it leaves the CPU in its reset state and polls the keypad. 0038h and
  0066h jump through RAM vectors at 0892h (default RETI) and 0894h (default RETN) (M3 210-215, 244-249, 286-292;
  G p29-30: "Mon3 ignores interrupts", "Mon3 ignores the NMI line").
- DIAGs sets `IM 1`, `EI` with a RETI stub, and its burn-in patches 0066h to restart on a hex key (NMI) (DS L36-40,
  L97-99, L333-343; DM L902-981).
- MON-1B and MON-2 need the keypad NMI (JS L15-16; T1-RP §8).

## 9. Sound

Port 01h bit 7 → R16 → Q8 → the 8 Ω speaker with a volume trimmer, a speaker LED, and the "SILENCE!" jumper JP2
("Groundwalker", which also mixes the SoundTalker card) (SCH Q8, SP1, JP2; JS L23-24; SoundTalker readme L3-11). The
same bit as the TEC-1 (T1-RP §9). MON3's beep is 64 half-cycles of 868 T (about 2.3 kHz at 4 MHz); its notes are
software loops "modified to work at 4Mhz" (M3 901-919; snd:4, snd:85-115; DERIVED counts).

## 10. Serial (FTDI)

| Fact | Source |
|---|---|
| No UART: software drives **TX = port 01h bit 6** and reads **RX = port 03h bit 7**, through 2k2 resistors (R15, R31) to the FTDI module (J5) | IOP L20, L50; SCH J5, R15, R31; FD L171-177 |
| Idle 1, start 0, data not inverted, LSB first, 8-N-**2**; RX does not check the stop bit | M3 1269-1339 |
| One bit takes 25n + 158 T (DERIVED): n = 1Bh gives **833 T = 4802 baud at 4 MHz** (the default); 0Bh 9238, 05h 14134, 3Fh 2308, 80h 1191 baud. The start bit is 2 T longer (`LD B,8` and `RRC C`, 15 T, where the loop has a taken `DJNZ`, 13 T); both measured on the core for n = 05h, 1Bh, 80h | M3 54-59, 1273-1339; `test/tec1g-hw/serial.test.ts` |
| The baud is fixed to the clock: "FTDI speed is limited to 4800bps ... relies on a 4.0MHz CPU clock" (MON3 v1.6 offers up to 14400) | FD L177; M3 3284-3296 |
| The default is 4800, or the value saved in the RTC's RAM when an RTC is fitted | M3 386-395, 2668-2670 |
| **Intel HEX load** (menu, Fn-4, API 24): clears PROTECT for the load, waits for ':', checks each record's checksum, writes each byte and reads it back, ends on any record type other than 00, shows PASS or ERROR; it does **not** start the program | M3 1365-1447, 2174-2179 |
| Also: send/receive binary, send assembly and hex dumps, a serial banner "TEC-1G Connected" at cold start | M3 407-408, 1451-1485, 3637-3644 |
| The FTDI module must be jumpered to 5 V | ER L13-16 |
| DIAGs' loopback test needs TX wired to RX (port 03h bit 7 must follow port 01h bit 6) | DM L2360-2388; DR L189-191 |

## 11. Monitors and ROM images

| Image | Size | SHA-1 | Author, licence | What |
|---|---|---|---|---|
| `ROMs/MON3/MON3-1G_BC25-16.bin` | 16K | `90a32688474edcaf939c47aa2be8f33ac867b357` | Brian Chiha; repo GPL-3.0 | MON3 v1.6 (2025.16), assembled at C000h |
| `ROMs/DIAGs/DIAG-1G_CH24-11.bin` | 16K | `4f685d3e39433073568eab5107f8c7aa9ea733dc` | Craig Hart; "Distributed under the GPLv3 license" (DS L4) | DIAGs 1.1 |
| `ROMs/BMON/BMON-1G_BC23-13.bin` | 16K | `d193925c6f310edfe7ea1244758dd432aedacc2e` | Brian Chiha; licence not stated in this repo | BMON + XROM (Tiny BASIC, MINT, games) |
| `ROMs/MON1/MON-1B_JH83-16.bin` | 16K | `26d18cf64ce97b1b23a33e4def26ffe4751215b9` | John Hardy, GPL-3.0 | MON-1B padded with 00h, `MON1.B`/`JH83.16` at 3FF0h |
| `ROMs/TEC-1G_ROM-32-16.bin` | 32K | `478098975310961cc384b39869e8b20f2912e8e7` | | MON3 (low 16K) + DIAGs (high 16K) |
| `ROMs/TEC-1G_ROM-64-16.bin` | **48K** | `9754eda03e9173635bab079e8da472db85744806` | | MON3 + DIAGs + MON-1B; the readme's blank last 16K is omitted (RR L13-15) |

- **The first 2K of the 1G's MON-1B is byte-identical to Klive's `src/public/roms/tec1-mon1b.rom`** (checked with
  `cmp`, 2026-12-19). The combined images differ from the single images only in the 16-byte signature at 3FF0h
  (`.` → `-`).
- Older MON3 releases (BC23-10 to BC24-15) and DIAGs 1.0 are in `releases/` folders.
- **MON3**: assembled at C000h, first instruction `jp C100h`, executed at 0000h through the shadow after RESET. It sets
  SP = 0880h, waits about 102 ms, writes 05h, 06h = 0 and FDh = 05h, jumps to 8000h if CART is set (no signature
  check, before the latch is written), then writes the latch with **shadow off** and copies C000-C0FF to RAM
  0000-00FF (the RST and NMI vectors) (M3 169-171, 299-333). Warm or cold: the 16 bytes at 0800h against the
  signature at FFF0h (M3 353-358). Its variables are 0880-089F, its stack 0800-087F, scratch at 0900h, the GLCD
  buffer 0A00-0E19, drive buffers 0100-07FF (M3 86-163; G p12).
- **MON3 API**: `LD C,n` + `RST 10h`, parameters in A, B, DE, HL, IX corrupted; 63 functions (0-62) in v1.6, of which
  `api.md` lists 0-57; RST 18h is the GLCD API (A = function); RST 08h key wait, 20h scan, 28h LCD busy, 30h
  breakpoint (M3 170-280, 3424-3488; API L5-97).
- **Starting a program**: the edit address defaults to **4000h**; GO jumps there with `softBoot` pushed, so a program
  ends with `RET`; when the CONFIG "P" switch is on, GO sets PROTECT and the return to MON3 clears it (M3 521-532,
  439-442; MM L46). MON3 starts in its LCD menu; AD goes to data entry (M3 3506; RN L55).
- **Source**: MON3's v1.6 source is in `ROMs/MON3/source/` (committed by Brian Chiha with the binary, 2025-07-23;
  zips of v1.3-1.5 sources in `source/releases/`). Every literal-data line of the source (253) is in the BC25-16
  binary, 200 in BC24-15; the vectors, preInit and the routines at the API table's addresses match byte for byte. One
  known difference: the release text at FFF8h is "BC25.16" in the binary and "2025.16" in the source (M3 3704-3710).
  The source names the assembler ASM80 (`source/Readme.md` L3). **Milestone 0 rebuilt it** (Q1, settled 2026-12-19)
  with Klive's own Z80 assembler, after five mechanical syntax rewrites for ASM80's dialect (the includes inlined,
  `"c"` as a character literal, single-quoted `.db` strings, the label `DN` renamed, the string `.equ REL_TXT`
  substituted) and one for a Klive assembler bug of the time (`-SHADOW-1` had to be written `0-SHADOW-1`: Klive
  evaluated a leading unary minus over the rest of the expression; fixed since, so the source's own form now builds). With gaps filled with 00h, the 16K image equals
  `MON3-1G_BC25-16.bin` except **two bytes, FFF8h-FFF9h**: "20" in the build, "BC" in the binary, the release text
  of Q10. The source is the binary's corresponding source.
- **No licence or copyright line in any MON3 source file**; the repository's `LICENSE` is GPL-3.0. Its headers credit
  Brian Chiha, Craig Hart, Mark Jelic, Ian McLean, James Elphick; the sound routine is "Based on Mon1 routine by J.
  Hardy" (snd:4); `disassembler.z80` is "jims disassembler source code" with a pointer to a
  `disassembler_listing.pdf` that is not in the repository (dis:1-6). Whose "jim" is not stated (Q2).
- **DIAGs**: TASM source (`-80 -b -fFF`); the source's signature strings differ from the binary's, the rest was not
  re-assembled (DR L236-238; DSV L276-281). It runs from the shadow at 0000h, writes the latch to 00h, beeps, shows
  checkpoints 0-9 on the rightmost digit (static), halts on a held key (F) or Fn (E), needs an LCD (1) and RAM at
  0800h and 7FFFh (4), then tests the shadow (a CRC-16 of RAM 0000-00FF must be 5B2Fh after an FFh fill) and bank 1
  protection and opens a 26-item menu (DS L31-390; DM L12-295; DR L50-109).
- **BMON**: "Run the first monitor that Brian Chiha adapted for the TEC-1"; source in `github.com/bchiha/BMon`
  (RR L6; `ROMs/BMON/readme.md` L23). Its own licence was not read (Q2).
- **How a 1G user picks a monitor**: the U7 chip and the SW3/SW4 switches (§4.3). With the 32K image, one SW3
  position gives MON3, the other DIAGs (RR L13-15, L27; which position is "Hi" is not stated). An old TEC-1 2K/4K
  chip runs from the shadow with the ROM SIZE jumpers up (RR L19-29).

## 12. Reference programs (regression candidates)

Software in `Software/` loads mostly at 4000h; only Tiny BASIC states a licence ("COPYLEFT"). The candidates, best
first (small, deterministic, observable):

| Program | What it pins | Source |
|---|---|---|
| DIAGs boot to its menu | shadow, protect, LCD busy and read-back, CRC of ROM against RAM, checkpoints | DS, DM L12-295 |
| DIAGs RAM test with SHADOW/PROTECT/EXPAND combinations | the MMU (§4.2's expected sizes) | DR L140-153 |
| DIAGs Calculate Pi | 100 known digits on the LCD; pure CPU and LCD | DR L173-178 |
| DIAGs FTDI loopback | port 01h bit 6 → 03h bit 7 with a virtual jumper | DM L2360-2388 |
| DIAGs LED bar, lamp test, speaker | port traces; a 12 s tune at 4 MHz | DM L577-753; DR L169 |
| `Software/Music/Banger.bin` | 38 bytes, position-independent, no RAM, `OUT (01h)` only: a cycle-exact speaker trace | `Music/Banger.z80` L1-4 |
| MON3 `_playTune` with `Software/Music/TUNE_n.bin` | the API and the note timing | `sound.z80` L7-40 |
| `Software/Education/FastForw` (175 bytes at 1000h) | "work on all MONS": runs under MON-1B as well as MON3 | `FastForw.z80` L3, L7 |
| `Software/Games/LCDRun` | the LCD through 04h/84h directly | `LCDRun.z80` L39-40 |
| `Software/Games/GOL` | the 8x8 expander on 05h/06h | `GOL.z80`, `GOL.md` L16 |
| `Software/Apps/TinyBasic` | the serial line, end to end (4800 baud) | `TinyBasic.z80` L127-140 |

Their licences are not stated, so tests fetch them or type the needed bytes with a citation, as the TEC-1's
magazine tests do; nothing is committed without a licence that allows it.

## 13. Expansion

| Card | What | Ports | MON3 support | Source |
|---|---|---|---|---|
| Graphical LCD (TEC-Deck) | QC12864B, ST7920 128x64 | 07h instruction, 87h data (RS = A7); write-only, delay-timed | yes (RST 18h API; terminal) | `TEC-Deck/Graphical_LCD/readme.md` L13-44; gl:1-68 |
| PATA (TEC-Deck) | IDE drive, FAT32 | 20h-28h | yes (v1.6 file manager, Fn-F) | `pata_fat32.z80` L2-32; RN L10 |
| TMS9918 video (TEC-Deck v1.2) | TMS9918A, 16K VRAM, NTSC | B0h-BFh: BEh data, BFh command (ColecoVision-compatible); interrupt wiring not stated | no ("being developed") | `TEC-Deck/TMS9918_Video/README.md` L3-9; schematic v1-2 text |
| TMS9918 (Z80 bus) | J.B. Langston-style card, untested | ColecoVision range | no | `Z80Bus/TMS9918_Video-Card/KiCAD/README.md` L5-7 |
| SoundTalker (TEC-Deck) | SN76489 + SP0256A-AL2 | derived from the 07h select and a jumper; **ports not stated** | no | SoundTalker readme L3-11 |
| Memory card (TEC-Deck) | 128K SRAM, 32K FRAM, EPROM programmer, ColecoVision cartridge | not stated | no | `TEC-Deck/Memory_Card/Readme.md` L3-6 |
| RGB 8x8 (TEC Expander) | 8x8 RGB LEDs, software-scanned | 05h row, 06h red, F8h green, F9h blue (the port names of 05h/06h disagree between IOP and the RGB readme) | names only; API 62 `RGBScan` | `Expander/8x8/readme.md` L17-21; M3 22-27, 3399-3421 |
| Legacy adapter | old TEC-1 expansion boards (speech board) | the TEC-1's | — | `Expander/Legacy/Readme.md` |
| GPIO RTC | DS1302 + 31 bytes of battery RAM | FCh, bit-banged: bit 4 CE, 6 CLK, 7 data out, data in on bit 0; reads FFh when absent | yes (detected at cold start; API 46) | rtc:41-68, 504-575, 1071; GPIO/RTC readme L17-25 |
| GPIO SD / 8-bit I/O | micro-SD over bit-banged SPI, or 8 in/8 out | FDh (jumper FBh/FCh/FDh): bit 0 MOSI, 1 CLK, 2 /CS, 7 MISO; idle 05h | yes (detected at cold start with CMD0) | pata:1341-1581; GPIO/SD-Card readme L13-25 |
| GPIO printer | parallel printer + 8-bit I/O | not stated | no | GPIO/Printer readme L10-12 |
| Z80 bus X4 | 4-slot backplane | passive | — | `Z80Bus/X4/Readme.md` |

The latch bits FF-D3..D6 are "most likely going to be used for Paged Memory expansion, allowing for up to 512k" (IOP
L102-105). The cartridge port is a future feature (MM L57).

### 13.1 The GPIO RTC card (emulated, milestone (g))

Sources: the board's schematic `GPIO/RTC/TEC-1G_GPIO_RTC_Schematic_v1-3.pdf` (SCH), the DS1302 datasheet
`GPIO/RTC/DS1302_RTC_Timekeeper.pdf` (DS, cited by section), MON3 `rtc.z80` (rtc) and `mon3.z80` (M3), DIAGs
`Diags_RTC.asm` (DR).

- **Board.** OUT FCh clocks a 74HCT174 latch, cleared by ~RSET: D4 drives CE, D5 /WE, D6 SCLK, D7 the data to the
  chip (SCH). With /WE low a 74HCT125 drives the chip's I/O line from D7; IN FCh enables a second 74HCT125 that puts
  the I/O line on D0 (SCH). D1-D7 are not driven on a read and float high on the bus pull-ups (§4.2), so the port
  reads FEh or FFh.
- **Command byte.** Bit 7 must be 1 (0 disables the transfer), bit 6 selects RAM (1) or clock (0), bits 1-5 the
  address, bit 0 read (1) or write (0); LSB first (DS "Command byte").
- **Transfer.** CE high starts one; input bits are taken on SCLK's rising edges; on a read, data goes out LSB first,
  the first bit on the first falling edge after the command's eighth bit; the chip stops driving I/O on rising edges.
  Extra SCLK cycles after a single-byte write are ignored; after a single-byte read, the byte is retransmitted
  (DS "CE and clock control", "Data input", "Data output").
- **Burst.** Address 31 (clock BEh/BFh, RAM FEh/FFh) transfers registers from address 0 on; a clock burst write must
  send all eight registers or nothing is written (DS "Burst mode").
- **Registers** (DS Table 3): seconds 80h/81h (bit 7 CH: 1 stops the oscillator), minutes 82h, hours 84h (bit 7 12/24,
  bit 5 AM/PM in 12-hour mode), date 86h, month 88h, day of week 8Ah (1-7), year 8Ch, control 8Eh (bit 7 WP, bits 0-6
  read 0), trickle charger 90h (5Ch at power-on). Values are BCD. RAM: 31 bytes, C0h-FCh (read address +1).
- **Write protect** blocks writes to every register but the control register (DS "Write-protect bit"). The power-on
  state of CH and WP is not defined (DS "Clock halt flag", "Write-protect bit").
- **Timing.** The time registers are read from a copy taken when CE rises, and writes reach the clock when CE falls;
  writing the seconds resets the countdown chain (DS "Clock/calendar"). Leap years are compensated up to 2100 (DS
  "Features").
- **Pulldowns.** CE, SCLK and I/O have 40 kΩ pulldowns, so an undriven I/O reads 0 (DS "Pin description").
- **MON3.** Writes with CE 10h and the data on bit 7, then |40h to raise SCLK; reads with /WE high (30h), each bit
  70h then 30h and `IN` bit 0 (rtc L41-68). Detection (`checkDS1302Present`) writes 8E00h and 9000h, then needs
  seconds < 5Ah and day < 08h (rtc L504-575); the cold start sets MCB bit 6 when it finds one (M3 L376-385). PRAM
  bytes 0-15 are MON3's, byte 30 their checksum (two's complement of the sum); a mismatch resets the PRAM and the
  clock to 01:00 AM, Monday 1 January 2000 in 12-hour mode (rtc L74-100, L1022-1050). Year 00 is 2000 and day 1
  Monday (GPIO/RTC readme L17-25).
- **DIAGs** shows the year register added to **2023**, not 2000 (DR L155-163), and names day 1 Monday
  (`Diags_Strings_Variables.asm` L136).
- **Not stated anywhere:** what the clock registers at addresses 9-30 read. Klive reads 00h (derived; listed in §16).

### 13.2 The GPIO SD card (emulated, milestone (g))

Sources: the board's schematic `GPIO/SD-Card/TEC-1G_GPIO_SD-Card_Schematic_v1-4.pdf` (SDS), its readme (SDR), MON3
`pata_fat32.z80` (pata) and `mon3.z80` (M3), the SD Physical Layer Simplified Specification
`GPIO/SD-Card/SD_Specifications.pdf` (SDP).

- **Board.** OUT to the selected port loads a 74HCT273 (~WR OR ~PORT), cleared by ~RSET: Q0 MOSI, Q1 SCK, Q2 SEL (the
  card's CS), Q3-Q7 general outputs on J4 (SDS). IN enables a 74HCT245 (A to B, ~RD OR ~PORT): A7 is the card's MISO,
  A6 the breakout's CD pin, A0-A5 the general inputs on J3 (SDS). J2 selects the port: FBh, FCh or FDh; MON3 needs FDh
  (SDR "How Does It Work"; M3 L28 `SDIO .equ 0FDH`). No pull-ups are drawn on J3, CD or MISO.
- **MON3's SPI** (pata L1526-1590): the idle state is 05h (MOSI high, SCK low, CS high); each bit sets CS low and MOSI,
  raises SCK, samples MISO (on a read, while SCK is high), lowers SCK; MSB first; CS goes back high after every byte.
  A read sends FFh.
- **MON3's card commands** (pata L1341-1525, L1610-1617): 80 clocks with CS high, CMD0 (95h CRC) up to 10 tries,
  expecting 01h; CMD8 (1AAh, 87h CRC) and four more bytes; CMD55 + ACMD41 (HCS) until 00h; CMD58 and the OCR, which
  must have bit 31 set (bit 30 = SDHC); CMD16 (512) only for a standard-capacity card. Sector reads are CMD17, writes
  CMD24 with the FEh token, 512 bytes, two dummy CRC bytes, the data response (05h accepted) and busy bytes (00h). The
  sector number goes into the argument as it is (pata L166-200, L262-290), which is right only for block-addressed
  (SDHC) cards. The responses follow SDP's SPI mode (R1, R3, R7, the data tokens).
- **MON3's use.** The cold start sends CMD0 and sets MCB bit 7 on 01h (M3 L396-401). Main Menu › Drive Access ›
  Catalog (`loadFromDisk`, M3 L3298-3306) initialises the card, reads the MBR at sector 0 (55AAh, partition 1's start
  at 1C6h), the BPB (512 bytes per sector), lists the root directory's archive-only short names, and loads a `.HEX`
  file as Intel HEX, any other file as binary at an address asked for (pata L79-94, L376-460, L500-740). The readme's
  Fn-F (`ROMs/MON3/readme.md` L55) works from the data view, not from the menu.
- **Not stated:** what the general inputs and CD read with nothing connected (HCT inputs left open). Klive reads them
  as 1 (§16 Q17).

## 14. What the TEC-1G shares with Klive's TEC-1

| Area | TEC-1 (Klive) | TEC-1G | Same? |
|---|---|---|---|
| Ports 00-02 bits, segment table, digit order | T1-RP §5 | §5.2 | **same** |
| 74C923, its debounce parts, the 20-key layout and codes | T1-RP §6 | §6.1 | **same** |
| DA → NMI | always | only with JP1 on "KB" | jumper |
| DA as a readable bit | D6 through the JMON resistor (1D) | port 03h bit 6, inverted, its own port | different |
| Port 00h bits 6, 7 | open bus, FFh (Q1) | pull-ups, 1 | same value, now cited |
| Decode | A0-A2 (07h) or A0-A3 (0Fh), A8-A15 ignored | 00-07 with A3-A6 = 0, A7 ignored; F8-FF; A8-A15 ignored | different |
| Latches at RESET | kept (8212 CLR tied) | cleared (U5D) | **different** |
| Memory | 2K ROM at 0000, RAM 0800, 16K mirror on early boards | 16K ROM window at C000 + 2K shadow at 0000 after RESET, 32K RAM, banks | different; the reset-time map matches a TEC-1D for 0000-0FFF |
| MON SELECT | 2732 A11, applied at RESET | SW3 on A11 (24-pin) or A14, SW4 on A15 | same idea, more positions |
| Clock | crystal 1.79 MHz or RC 250 kHz-2 MHz | 4.000 MHz or the same RC | different crystal |
| Speaker | port 01h bit 7 | same | **same** |
| HALT LED | none | L2 | new |
| MON-1B image | `tec1-mon1b.rom` | first 2K identical | **same bytes** |

## 15. Licences

| Item | What the source says | Status for Klive |
|---|---|---|
| Repository (hardware, docs, ROMs) | `LICENSE`: GPL-3.0; README L36: "fully free and open source"; FD L14 "Source code, schematics, gerbers etc. will all be made available" | GPL images can ship as separate files with the licence and a source pointer (the TEC-1's D2 pattern) |
| MON3 | No per-file notice; covered by the repository's GPL-3.0; source published (§11). Contains "jims disassembler" of unstated origin | Shippable once Q1 and Q2 are settled (§16) |
| DIAGs | "Copyright (C) 2023, Craig Hart. Distributed under the GPLv3 license"; `pi.asm` GPLv3 from GmEsoft | Shippable |
| MON-1B | GPL-3.0, John Hardy (T1-RP §15) | Already shipped by Klive |
| BMON | Not stated in this repo; source repo `bchiha/BMon` not read | Not shipped until read (Q2) |
| JMON | "Private use only" (T1-RP §15) | Never shipped; a user file, as on the TEC-1 |
| Software/ programs | Mostly not stated | Not committed (§12) |
| The original TEC design | "Colin Mitchell has not open sourced the TEC design" (T1-RP §15); the 1G was "produced with the blessing of Colin Mitchell" (README L38) | Klive ships behaviour, no design files |

## 16. Open questions

| # | Question | Now | Settle by |
|---|---|---|---|
| Q1 | Does MON3's source rebuild `MON3-1G_BC25-16.bin` byte for byte (apart from the FFF8h text)? | **Settled (2026-12-19): yes**, all but FFF8h-FFF9h (§11) | — |
| Q2 | Who wrote "jims disassembler" in MON3 (Jim Robertson, JMON's author, whose 1989 notice allows private use only?), and under what licence; BMON's licence | Not stated | Ask Brian Chiha / Craig Hart; read `bchiha/BMon` |
| Q3 | The MMU truth table (FD L95): writes to 0000-07FF under shadow; reads of the RAM under the shadow | Derived from the sheet note: ROM selected, RAM untouched | Ask Mark Jelic; DIAGs never depends on it |
| Q4 | The ROM SIZE jumper nets for 8K/16K chips, and which SW3 position is "Hi" | Derived for 2K/4K and 32K/64K | The mainboard KiCad sources are not in the repository: ask Mark Jelic |
| Q5 | The slow clock's frequency at a pot position; the "Max4544" clock selector (JS L19-20) | The TEC-1's discrete settings | Measure a board; ask |
| Q6 | `OUT` to 03h or FEh (bus conflict) and `IN` from FFh, 01h, 02h (latch loaded with FFh) | Derived (§5.2) | Measure: two-line programs |
| Q7 | The disco LEDs' transistor Q3: confirm its base is port 01h bit 6 | Derived from DIAGs and the sheet | Read the KiCad net |
| Q8 | The kit LCD's character ROM (A00 or A02), its timing (busy time per command) and the cursor's blink period | A00 (LCS p3, G p89; §7.2); the HD44780 datasheet's 37 µs and 1.52 ms at 270 kHz; blink drawn steady, its period uncited. A02 is not offered: no source for its table | Ask; a photo of the kit LCD |
| Q9 | The joystick sharing row A11 with keys 5-9 and `;` | Derived: both read | Measure |
| Q10 | MON3's warm-boot signature: a source build writes "2025.16" at FFF8h, the binary "BC25.16" | Ship the binary; the two bytes are the only difference (Q1) | Ask Brian Chiha which is the release |
| Q11 | The SoundTalker's and memory card's ports; the TMS9918 card's interrupt line | Not stated | Their schematics (later milestone) |
| Q12 | The 74C923 debounce with 1 µF and the DA timing | The TEC-1's 10 ms assumption (Klive TEC-1 Q6) | As for the TEC-1 |
| Q13 | 8x8 port names (05h X or Y?) | Follow MON3's `RGBScan` and the RGB readme | — |
| Q14 | The cartridge's behaviour beyond "jp 8000h" | Future hardware | Later |
| Q15 | The `tec1group/TEC-1G` mirror's head differs from Mark Jelic's | **Settled (2026-12-19)**: an ancestor, 80 commits behind; `ROMs/`, `Schematics/`, `Docs/` identical (§1) | — |
| Q16 | What the DS1302's clock addresses 9-30 read (no register there, DS Table 3) | Klive reads 00h (derived, §13.1) | Read address 9 on a board |
| Q17 | What the GPIO SD card's general inputs (A0-A5) and the breakout's CD pin (A6) read with nothing connected; whether CD goes low with a card in | Klive reads 1 (derived, §13.2) | Read FDh on a board, with and without a card |
