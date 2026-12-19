# TEC-1G on the WASM Core — Implementation Plan

**Status:** Accepted by the project author on 2026-12-19 (decisions D1-D16 as recommended); implemented on branch
`tec1g`, milestone by milestone. §13 records what was built.
**Input:** the research pack `dev/research/tec-1g/README.md`, cited here as **RP §n**. Every hardware number in
this plan comes from it, or is an open question (§7). The classic TEC-1's pack is cited as **T1-RP §n**, its plan as
`TEC1_PLAN.md`.

**Why this machine.** The TEC-1 (`dev/ai/tec-1.md`) is the book's first trainer: a keypad, six digits, a speaker
bit, NMI. The TEC-1G (Mark Jelic with John Hardy, Ken Stone, Craig Hart, Brian Chiha and Ian McLean; 2023-2025)
keeps that front end bit for bit (RP §14) and adds what a learner reaches for next in *Unraveling the Z80 CPU
Programming*: a 20x4 character LCD, a scanned QWERTY matrix, 32K of RAM with write protection, a shadowed ROM and a
banked expansion socket, a system latch whose bits are on an LED bar, bit-banged serial, and expansion buses. Every
one of those is plain TTL on documented ports, so a learner can step through the code and watch every port access
— which is what Klive's trainer layer, I/O log and debugger are built for.

**Shape of the result.** The 1G is a new machine, **`tec1g`**, on its own core, built from the trainer layer the
TEC-1 and the Southern Cross already share, plus the TEC-1's own parts that fit the 1G unchanged (the segment and
digit tables, the 74C923 wiring, the keypad layout and codes, MON-1B and its run recipe). New shared parts are written
so the next machine can take them: an HD44780 character LCD, a bit-banged serial line with a terminal, a character-LCD
and LED-bar element for the front-panel framework. The TEC-1's behaviour does not change (§4.4).

---

## 0. Ground rules

### 0.1 Provenance (decision D1)
- The emulator is **Klive's own code**, written from the research pack: the 1G schematic and documents, the
  monitors' own sources (MON3, DIAGs, MON-1B), the HD44780 datasheet, and the TEC-1 and Southern Cross code Klive
  already owns.
- No other TEC-1G emulator is read for design. If one is consulted, it is for interface facts only, recorded in
  Klive's words, as the TEC-1 plan treats MAME.
- The original TEC design is not open source (T1-RP §15); the 1G's own design files are GPL-3.0 (RP §15). Klive
  ships behaviour, not design files, so nothing from the KiCad sources is copied.
- The LCD's character glyphs are drawn by Klive from the HD44780 datasheet's character table (a published table
  of facts), not copied from another emulator's font file.

### 0.2 ROMs and licences (decision D2)
| ROM | Licence on the record | Plan |
|---|---|---|
| MON3 v1.6 (`MON3-1G_BC25-16.bin`) | Repository GPL-3.0; no per-file notice; source published (RP §11) | Ship unchanged as a separate file with the GPL text and a source pointer (repo + commit), **after Q1 and Q2** (§7). Until then, a user file. |
| DIAGs 1.1 (`DIAG-1G_CH24-11.bin`) | "Copyright (C) 2023, Craig Hart. Distributed under the GPLv3 license" | Ship, same pattern |
| MON-1B | GPL-3.0, John Hardy | **Already shipped** as `tec1-mon1b.rom`; the 1G's 16K image adds only zero padding and a marker (RP §11), so the 1G loads the same file as a 2K chip |
| MON-1, MON-1A, MON-2 | GPL-3.0 (T1-RP §15) | Already shipped for the TEC-1; offered on the 1G as 2K chips ("runs all previous MONitors", README L42) |
| BMON | Not stated in the 1G repo | Not shipped until `bchiha/BMon`'s licence is read (Q2); a user file meanwhile |
| JMON, utilities | "Private use only" (T1-RP §15) | Never shipped; a user file, as on the TEC-1 |
| The 32K/48K combined images | Built from the above | **Not shipped**: Klive composes the chip from the separate files (§3.4), as the TEC-1 builds its 2732 from MON-2 and MON-1B |

Klive stays MIT: the ROMs are data the emulator loads. The notices go in `src/public/roms/tec1g-roms-readme.txt`,
`src/public/roms/licences/GPL-3.0.txt` (exists) and `THIRD_PARTY_NOTICES.md`; the docs page credits the authors and
links the sources.

### 0.3 Rules carried over
`src/emu/z80/wasm/README.md` ("Adding a core") and `dev/ai/wasm-core-debug.md`: the `Z80_*` hooks before
`#include "z80.c"`, the include lines `check-wasm-cpu-contract.cjs` checks, static allocation, no per-instruction
call into JavaScript, the core decides *whether* to stop and TypeScript *what a stop means*, everything a debug run
writes that a fast frame does not is volatile. `dev/ai/front-panel-machines.md` for the panel. i18n through `t()`.
The provenance and "do not contact" rules of `dev/ai/tec-1.md` apply to the 1G's authors too: **ask the project
author before writing to Mark Jelic, Brian Chiha or Craig Hart.**

### 0.4 Read before working on this
`dev/research/tec-1g/README.md`; `dev/ai/tec-1.md`; `dev/plans/TEC1_PLAN.md` §3-§5 and §13; `dev/ai/front-panel-machines.md`;
`src/emu/machines/tec1/wasm/README.md`; `dev/ai/southern-cross.md`; `dev/ai/i18n-guide.md`;
`dev/ai/ui-theming-intent-and-lessons.md` (before the panel and the LCD); `dev/ai/rom-annotations/README.md` (D12).

---

## 1. Goals and non-goals

### Goals (version 1)
- The TEC-1G mainboard, schematic v1.22 (board "Production v1.21+"), as machine `tec1g`.
- **TEC-1 compatibility mode**: an old 2K/4K monitor chip in the socket, the NMI jumper on KB, MON-1B (and MON-1,
  1A, 2) running exactly as on Klive's TEC-1D apart from the documented differences (RP §14).
- The full memory system: shadow, protect, EXPAND, ROM chips from 2K to 64K with the Lo/Hi and SELECT switches, an
  empty or RAM-filled expansion socket.
- The 20x4 LCD (HD44780), MON3 booting cold and warm, the MON3 API reachable from a Klive project.
- The matrix keyboard, the joystick, the LED status bar, the HALT LED, the disco LEDs.
- Serial: a terminal panel and file sending over the bit-banged line, MON3's Intel HEX load end to end.
- DIAGs passing every test that needs no extra hardware; it is the machine's main integration test.
- Exact Z80 timing at 4 MHz and at the slow clock; every port access visible in the I/O log; banks and protection
  visible in the debugger.

### Non-goals for version 1 (milestone g and later plans)
The TEC-Deck cards (GLCD, PATA, TMS9918, SoundTalker, memory card), the GPIO modules (RTC, SD, printer), the RGB 8x8
expander, the cartridge, paged memory on FF-D3..D6, the Z80-bus cards. Version 1 defines the card interface (§3.9)
so these plug in without core surgery.

---

## 2. The machine as a delta from the TEC-1

### 2.1 Block diagram (RP §3-§10)

```
   X1 4 MHz ──┐                                                          /INT ◄── expansion only (R6 pull-up)
   4049 RC ───┤SW2 FAST/SLOW                                              /NMI ◄── JP1: KB (/KDA) | HALT | open
              ▼ CLK
  ┌──────────────────────────────────────── Z80 ─────────────────────────────────────────────┐
  │ A0-A15   D0-D7 (RN1 10k pull-ups)   /MREQ /IORQ /RD /WR /M1 /HALT                       │
  └──┬───────────┬───────────────────────────────┬─────────────────────────────────────────┘
     │ memory    │                               │ I/O
  U3 '138 (A14,A15) → /MS2 /MS4 /MS6 /MS8        U10 '138: A0-A2, A3-A6 = 0 (diodes), A7 ignored → 00-07 (+80-87)
  U4 '688 (A11-A15 = 0 and /SHADOW) ─┐           U12 '138: A0-A2, A3-A7 = 1 (U11A)              → F8-FF
  U5/U6 → ROM_CS, RAM_CS ◄───────────┘
  U14: /WR blocked in bank 1 when PROTECT          00 IN  74C923 code, Fn ───── hex keypad (20 keys + Fn)
                                                   01 OUT U16 digits, b6 TX+disco, b7 speaker ── 6 digits, Q3, Q8
  U7  ROM 2K-64K   C000-FFFF (+ 0000-07FF shadow)  02 OUT U17 segments ─────────── digits + 2 RGB "disco" LEDs
      SW3 Lo/Hi → A14 (A11 on 24-pin), SW4 → A15  03 IN  U18 CONFIG K/P/E, EXPAND, CART, G.IN, /KDA, RX
  U8  RAM 32K      0000-7FFF (bank 1 protectable) 04/84 LCD (RS = A7, R/W = RD) ───────── 20x4 HD44780
  U9  empty / 8K-32K RAM or ROM 8000-BFFF         05,06,F8-FD  selects to the connectors only
      A14 ← EXPAND                                 FE IN  U19 columns; rows A8-A15 ────── QWERTY matrix, joystick
                                                   FF OUT U13 system latch → MMU, CAPS, LED bar
  RESET → U5D → clears U13, U16, U17
```

### 2.2 Memory map (RP §4)

| Address | After RESET (latch 00h) | Controlled by | Source |
|---|---|---|---|
| 0000-07FF | ROM window offset 0000-07FF (shadow on); writes lost | latch bit 0 /SHADOW = 1 → RAM | RP §4.1-4.2 |
| 0800-3FFF | RAM | — | RP §4.2 |
| 4000-7FFF | RAM | latch bit 1 PROTECT = 1 → writes ignored | RP §4.1 |
| 8000-BFFF | U9: empty (reads FFh) by default; a 32K chip shows the half EXPAND picks | latch bit 2 EXPAND | RP §4.4 |
| C000-FFFF | ROM window: the 16K of the U7 chip SW3/SW4 select; a 2K/4K chip repeats | SW3, SW4, ROM SIZE jumpers | RP §4.3 |

The TEC-1D's map (ROM 0000-07FF, RAM 0800-0FFF, nothing at 1000-17FF without the expansion RAM) is a subset of the
1G's at reset, which is why old monitors run (MM L17).

### 2.3 I/O map (RP §5)

| Port | Mirrors | Dir | Device | New on the 1G? |
|---|---|---|---|---|
| 00h | 80h | IN | keypad code b0-4, Fn b5 (0 = held), b6-7 read 1 | TEC-1 |
| 01h | 81h | OUT | digits b0-5 (b5 leftmost), b6 serial TX + disco LEDs, b7 speaker | b6 new |
| 02h | 82h | OUT | segments (TEC-1 table) | TEC-1 |
| 03h | 83h | IN | b0 K, b1 P, b2 E (CONFIG), b3 EXPAND, b4 CART (1 = fitted), b5 G.INPUT, b6 /KDA, b7 RX | new |
| 04h / 84h | — (A7 is RS) | IN/OUT | LCD instruction+status / data | new (the DAT board's ports) |
| 05h, 06h | 85h, 86h | OUT | TEC Expander selects (8x8) — nothing on the board | — |
| 07h / 87h | — | OUT | GLCD card (later) | — |
| F8h-FDh | — | — | connector selects (cards, later) | new |
| FEh | — (A8-A15 are the rows) | IN | matrix columns, 0 = down | new |
| FFh | — | OUT | system latch: b0 /SHADOW, b1 PROTECT, b2 EXPAND, b3-6 FF-D3..D6, b7 CAPS; 00h at RESET | new |

Ports 08-7F and 88-F7 select nothing; every unselected read is FFh (RN1). A8-A15 are never decoded.

### 2.4 Keypad, keyboard, displays, interrupts, sound, serial (RP §6-§10)
- Hex keypad: the TEC-1's 74C923 and layout; DA inverted to /KDA at port 03h bit 6; NMI only through JP1.
- Matrix: 8 rows on A8-A15, 8 columns, 64 positions (57 keys); the joystick on the A11 row's columns.
- Displays: six digits as on the TEC-1 plus the disco LEDs as a seventh "digit" on bit 6; an HD44780 20x4 LCD;
  the status bar (the latch's eight bits); HALT, speaker and power LEDs.
- Interrupts: NMI from /KDA, /HALT or nothing; INT from expansion only. MON3 uses neither; DIAGs enables IM 1.
- Sound: port 01h bit 7, the TEC-1's speaker.
- Serial: TX port 01h bit 6, RX port 03h bit 7, 8-N-2, software-timed (4800 baud at 4 MHz).

---

## 3. The design problems

### 3.1 Clock and frame (decisions D5, D6)
The frame is the TEC-1's (`TEC1_PLAN.md` D4): about 20 ms of machine time, a whole number of T-states, so
`(clock + 25) / 50`: 80,000 T at 4 MHz. **SW2** is a machine setting, **Machine › Clock**: *Fast (4 MHz crystal)*,
the default, or *Slow (RC)* with the TEC-1's discrete RC settings 250 kHz, 500 kHz, 1 MHz, 2 MHz (RP §3: the same
parts; 500 kHz preselected for Slow because DIAGs' readme says "around 500KHz"; both labelled as settings, Q5). A
switch takes effect at the next frame boundary, as on the TEC-1. No wait states. Serial and MON3's timing then
follow the clock exactly as on the board — slow-clock serial is garbage, as FD L177 says, and a test pins that.

### 3.2 Memory with page tables rebuilt on a latch write (decision D7)
The core keeps the TEC-1's idea — read and write page tables of store offsets — but at **2K pages over 64K** (32
entries) and rebuilt by `tec1gRebuildPages()` whenever the system latch, the switches, RESET or a configuration
change alters the map. A latch write is rare (MON3 writes it at boot, at GO and on Fn-E), so a rebuild per write
costs nothing against per-access switches.

- Store: ROM chip area 64K (the largest U7), RAM 32K (U8), U9 32K — **128K** in a fixed static array. Each region
  starts at a fixed store offset, so the state image and the history context stay simple.
- Read pages: 0000-07FF → ROM window or RAM by /SHADOW; C000-FFFF → the ROM chip's selected 16K (a 2K/4K chip by
  `offset & (size - 1)`); 8000-BFFF → U9's half or "none" (FFh).
- Write pages: ROM → none; bank 1 → none while PROTECT; 0000-07FF under shadow → none (RP §4.1, Q3).
- The IDE's `PokeMemory` writes what the CPU would *read*, as on the TEC-1, so a breakpoint can patch the shadowed
  ROM view; the memory view states which chip a byte is in (§6).

### 3.3 The port decoder (decision D8)
A function, not a mask: `tec1gDecodePort(addr)` returns a **device** (an enum: KEYS, DIGITS, SEGS, SIMP, LCD_I,
LCD_D, EXP05, EXP06, GLCD, F8...FD, MATRIX, SYSLATCH) or none, from A0-A7 as U10 and U12 do (RP §5.1). Neither
decoder takes /RD or /WR, and Klive models the consequences the TEC-1 already models (Klive TEC-1 Q5): an `IN` from
01h/02h/FFh clocks the open bus (FFh) into that latch; an `OUT` to 03h/FEh is lost (the buffer and the CPU both
drive). The `IN (FFh)` case is unusual enough for a learner to hit — it turns the shadow off and protection on — so
it is pinned by a test and named in the docs (Q6).

### 3.4 ROM chips, switches and monitors (decisions D2, D9, D10)
The socket holds a **chip image** of 2K, 4K, 8K, 16K, 32K or 64K, chosen in **Machine › ROM** (`MC_TEC1G_ROM`):

| Choice | Chip | Built from |
|---|---|---|
| **MON3 + DIAGs (32K)**, the default | 27C256 | MON3 v1.6 low 16K, DIAGs 1.1 high 16K (the layout of `TEC-1G_ROM-32-16.bin`, RP §11) |
| MON3 + DIAGs + MON-1B (64K) | 27C512 | the 48K image's layout, last 16K FFh |
| MON-1B, MON-1, MON-1A, MON-2 (2K) | 2716 | the TEC-1's shipped files |
| MON-2 / MON-1B (4K) | 2732 | the TEC-1's `tec1-mon1b2.rom` |
| Load ROM chip image... | user file, 2K-64K | JMON, BMON, a user's burn |

**SW3 (Lo/Hi)** and **SW4 (SELECT)** are machine settings (`MC_TEC1G_ROM_A14`, `MC_TEC1G_ROM_A15`) that, like the
TEC-1's MON SELECT, take effect **at the next RESET** — the board's switches are wired to address lines and act at
once, but flipping one under a running CPU only crashes it; Klive's choice is stated in the docs and the I/O panel
shows the pending value. A 2732 uses SW3 as its A11 (RP §4.3). Which SW3 position is "Hi" is Q4; Klive names them
by the half they select ("MON3" / "DIAGs").

**The NMI jumper JP1** is a setting (`MC_TEC1G_NMI`: *Keypad*, *HALT*, *None*). Picking a 2K TEC-1 monitor in the
menu offers to set it to *Keypad* (the monitors need it, JS L15-16); MON3 and DIAGs ask for *None*. The jumper is
shown on the panel's status line, so a learner whose MON-1B "ignores the keys" sees why.

### 3.5 The LCD (decision D11)
A new shared C module, **`src/emu/machines/common/wasm/hd44780.c`** (prefix macros like `indicators.c`):
- DDRAM 80 bytes, CGRAM 64 bytes, the address counter, increment/decrement and shift (entry mode), display/cursor/
  blink, cursor and display shift, function set (8-bit only in version 1; 4-bit mode modelled because user programs
  may send 28h), clear and home.
- **The busy flag in T-states**: each command sets a busy deadline from the datasheet's execution times (37 µs, clear
  and home 1.52 ms, at the nominal 270 kHz oscillator) converted at the current CPU clock. Reads during busy return
  BF = 1 with the address counter, as the chip does. Data reads (port 84h) return DDRAM/CGRAM and advance the
  counter. DIAGs' read of 84h one NOP after the display-on command (RP §7.2) must return 20h: **the chip's data read
  is not blocked while busy** — the datasheet says only that instructions must not be *sent* while busy, and Klive
  models an early write as executed (the safe reading) and counts it in the I/O panel as "written while busy", so a
  learner sees the mistake. Q8 records the timing assumption.
- The character ROM: A00 (the common kit part) by default, A02 selectable (Q8). MON3's A5h, F4h and 7Eh glyphs differ
  between them.
- Output: the module keeps a 20x4 cell view (the visible DDRAM window per the shift) and the CGRAM, which the host
  reads through an export; no pixels in the core.

The view is a new front-panel element, **`characterLcd`** (one of the kinds `front-panel-machines.md` names), drawn
by the SVG view and by the rasterizer from one geometry (5x8 cells, the green-yellow or blue backlight as a
theme-invariant device colour), so screenshots, `klive run --screenshot` and the harness see what the panel shows.

### 3.6 The keypad, NMI and the matrix keyboard (decisions D12, D13)
- The hex keypad reuses the shared `mm74c923.c` with the TEC-1's debounce (`TEC1_KEY_DEBOUNCE_MS`, the same C7 1 µF,
  RP §6.1). `KPD_ON_DA_CHANGED(da)` sets port 03h bit 6 and, **only when JP1 is on Keypad**, raises NMI on the rising
  DA edge, exactly as `tec1-keypad.c` does. JP1 on HALT raises NMI when the CPU enters HALT (the shared Z80's halt
  state, checked per instruction); a test proves the edge (a HALT inside the NMI handler does not retrigger until the
  line is released, as the /HALT level stays low).
- The matrix: 8 row bytes in the core; `IN` from FEh returns the AND of the rows whose address line is low in A8-A15
  (all rows low → all keys), 0 = down. The joystick ANDs its column bits into row A11 (RP §6.3) — shared with keys
  5-9 and `;` as on the board.
- **One PC keyboard, two key matrices, no conflicts:** the CONFIG switch K (port 03h bit 0) is the arbiter, as it is
  for MON3. With K off (the default), PC keys go to the hex pad through the TEC-1's mapping (`Tec1KeyMappings.ts`:
  0-9, A-F, Enter → GO, Tab → AD, +/−, Shift → Fn, F12 → RESET). With K on, PC keys go to the matrix by position
  (letters, digits, punctuation, Shift, Ctrl, Caps, arrows, Esc, Enter, Tab, Backspace → Del; Alt → Fn), and the
  hex pad stays clickable on the panel. F12 is RESET in both. The joystick is off by default (it aliases row A11);
  **Machine › Joystick** maps the numeric keypad (8 4 6 2, 0 fire) to it, never the arrows, which are matrix keys.
- A virtual keyboard component (`Tec1gKeyboard.tsx` in `src/renderer/appEmu/Keyboard/`, on `keyboard-common.tsx`)
  shows the matrix layout of RP §6.2 in the keyboard split; it is shown when K is on.

### 3.7 Serial (decision D14)
A new shared C module, **`src/emu/machines/common/wasm/trainer/bitbang-serial.c`**:
- **TX decoder**: watches the TX bit's edges in T-states; on a falling edge from idle it samples the line at the
  centre of each bit for the configured baud, at the **current CPU clock**, and queues a byte (and a framing-error
  flag if a stop bit is 0). Because the sampling uses the real T-states, MON3's 4802 baud decodes as 4800 and a
  slow-clock transfer garbles, exactly as on the board.
- **RX generator**: the host queues bytes; the core drives the RX bit from a precomputed schedule of T-state edges
  (start, 8 data LSB first, 2 stop bits) at the configured baud, idle 1. No per-instruction JavaScript call: the
  edges are read in `Z80_READ_PORT` for port 03h against the current T-state.
- The baud rate is a terminal setting (default 4800; 1200-14400 offered as MON3 offers, RP §10).
- The IDE side: a **Serial Terminal** document (text in/out, local echo off, CR/LF options), **Send File...** (raw or
  Intel HEX, paced at the line rate) and **Send Program as Intel HEX** for the current project's output — the path a
  1G owner uses with MON3's Fn-4. Decoded bytes also appear as event rows in the I/O log (a new event kind,
  `SERIAL_TX`/`SERIAL_RX`, beside the TEC-1's NMI kind), so the learner sees the bit writes *and* the byte they made.
- The Southern Cross has the same kind of line, unmodelled (TX 85h bit 6, RX 86h bit 7, `sc.c` `SC_SERIAL_RX_IDLE`);
  the module is written so its core can include it later. That is not in this plan.

### 3.8 Running the learner's code (decision D15)
- **`.model TEC1G`**, `SpectrumModelType` 13, default origin **4000h** (MON3's edit address, MM L80).
- **Placement** (`src/common/tec1g/codePlacement.ts` on the shared `src/common/trainer/codePlacement.ts`), per monitor:
  MON3: 4000-7FFF user, 1000-3FFF user (data), 0800-0FFF refused (MON3's stack and variables), 0000-07FF refused
  (vectors copy; 0100-07FF are MON3's drive buffers, RP §11), 8000-BFFF only with RAM in U9, C000-FFFF refused.
  TEC-1 monitors: the TEC-1's MON-1/MON-2 rules (`src/common/tec1/codePlacement.ts`) plus 1000-7FFF as plain RAM.
- **Run** through the monitor, as the TEC-1 does (its D9): MON3's recipe reaches its key poll, injects the code,
  writes the edit address (CEL, 0886h, M3 96) and presses **GO** — after **AD** when MON3 is in its menu (MCB bit 3,
  M3 3506). So the program starts with `softBoot` pushed and PROTECT applied when CONFIG P is on, and `RET` returns
  to MON3, exactly as a learner's GO does. TEC-1 monitors use their existing recipes from `src/common/tec1/monitors.ts`.
  The recipe's addresses are read from the MON3 source and proved on the core (milestone c).
- **Inject** loads code without starting it. **Debug** is Run with a breakpoint at the entry.
- **Export** writes Intel HEX (as the TEC-1's), the format MON3 loads over serial; the `.hex` import uses the same
  placement.

### 3.9 Expansion cards (decision D16)
Cards are **compiled into the core and switched on by configuration**, as the TEC-1's expansion RAM is: a WASM core
cannot load another module at run time, and the state file must stay one image.
- C: each card is a file `src/emu/machines/tec1g/wasm/tec1g/cards/<card>.c` with fixed hooks, called from the core's
  I/O and frame paths only when its bit in `tec1gCardsFitted` is set: `reset`, `ioRead(port, *value) → claimed`,
  `ioWrite(port, value)`, `advance(tacts)` (optional), `intLine()` (optional, ORed into /INT), and for MEMbus cards
  `memRead/memWrite` on bank 2. Ports reach a card only through the selects the board decodes (F8h-FDh, 05h/06h,
  07h/87h) or, for Z80-bus cards (PATA at 20h-28h, TMS9918 at B0h-BFh), through a "bus card" path the decoder falls
  through to when no onboard device answers.
- TypeScript: a card descriptor `{ id, i18n name, ports, configKey, panel?, ioPortMapEntries, stateSize }` in
  `src/emu/machines/tec1g/cards/`, so the menu, the I/O port map and the docs list cards from one table.
- Version 1 ships the interface with **no card** and a test card in the harness (a register at F8h) that proves the
  hooks.

---

## 4. Building on the TEC-1: what is shared, what moves, what the TEC-1 assumed

### 4.1 Reused as it is
| Part | Where | Used by the 1G for |
|---|---|---|
| Light model | `src/emu/machines/common/wasm/indicators.c` | 48 digit lights, 6 disco lights, 8 bar lights, HALT, speaker |
| Latches → lights | `common/wasm/trainer/latch-display.c` | the six digits; the disco LEDs through its `LDS_EXTRA_LIGHTS` callback (the Southern Cross's HALT LED pattern) |
| 74C923 | `common/wasm/trainer/mm74c923.c` | the hex keypad, with the 1G's `KPD_ON_DA_CHANGED` |
| Speaker | `common/wasm/trainer/speaker-audio.c` | port 01h bit 7 |
| I/O log | `src/emu/z80/wasm/z80-io-log.c` | every port access, NMI rows, serial rows (§3.7) |
| TS base | `src/emu/machines/trainer/TrainerWasmMachine.ts`, `trainerWasmLoader.ts` | frame loop, debug loop, registers, state, audio, I/O log, raster |
| Placement engine | `src/common/trainer/codePlacement.ts` | the 1G's rules |
| Harness base | `test/harness/trainer/trainerSession.ts` | `createTec1gSession` |
| TEC-1 bit tables | `src/emu/machines/tec1/wasm/tec1/tec1-display.c` (`LDS_SEGMENT_BITS`, `LDS_DIGIT_BITS`) | identical on the 1G (RP §14) |
| Key codes, PC mapping | `src/emu/machines/tec1/Tec1KeyCode.ts`, `Tec1KeyMappings.ts` | the hex pad (imported directly from their owner files) |
| Monitors and recipes | `src/common/tec1/monitors.ts`, `src/public/roms/tec1-*.rom` | the TEC-1 monitors as 2K/4K chips |

### 4.2 Moved or generalised (each with what guards it)
| Change | From → to | Guard |
|---|---|---|
| **G1** The TEC-1 board facts the 1G shares: the two bit tables and the debounce constant | `tec1-display.c`, `tec1-keypad.c` → a header `common/wasm/trainer/tec1-family.h`, included by both cores | `test/tec1-hw/` (display-model, keypad, nmi, timing) unchanged; the TEC-1 wasm layout fingerprint unchanged (a header move changes no statics) |
| **G2** The keypad's panel elements (4x5 grid, legends, codes) | `tec1FrontPanel.ts` → a function `tecKeypadElements()` in the same file, used by the 1G panel | `test/frontPanel/geometry.test.ts`, `raster.test.ts` (TEC-1 panels byte-identical rasters) |
| **G3** `IoPortMap` from one `mask` to a per-port decode: each `IoPortInfo` gets `mask`/`match` (or the map gets a `decode(port)` function), and device numbers become an independent enum so `IO_LOG_NO_DEVICE` (FFh) no longer collides with port FFh | `src/common/ioLog/ioLog.ts`; the TEC-1 and Southern Cross maps rewritten to the new shape with the same results | `test/ioLog/ioLog.test.ts` (port 09h is DIGITS under 07h, PORT9 under 0Fh — kept), `test/sc-hw/io-log`, `test/southernCross/port-comments`, `test/tec1-hw/nmi` |
| **G4** A serial event kind in the I/O log | `z80-io-log.c` flags (`Z80_IO_LOG_EVENT_SERIAL`) and `ioLog.ts` | the TEC-1 and Southern Cross never emit it; their I/O log tests unchanged |
| **G5** Front-panel element kinds `characterLcd`, `ledBar` (and `toggleSwitch` for the panel's switch states, display only) | `frontPanelTypes.ts`, `frontPanelGeometry.ts`, `FrontPanelView.tsx`, `frontPanelRaster.ts` | existing panels' geometry and raster tests unchanged; new kinds get their own geometry tests |
| **G6** `TrainerWasmMachine` hooks for a banked trainer: `getSelectedRomPage`, `getMemoryPartition`, `getCurrentPartitions`, `getRomPartitionImages` overridable (today stubs), and `setKeyStatus` routing a third key class (matrix) | `TrainerWasmMachine.ts` | every `tec1-hw` and `sc-hw` test, `debug-loop-equivalence`, `journal-replay-determinism`, `machine-state-determinism`, `export-contract` |
| **G7** `test/vitest.setup.ts`'s core-export regex learns `tec1g` (today `tec1[A-Z]` would not match `tec1gX`) | test setup | the unit tier's "cores are e2e-only" check |

No shared change alters what the TEC-1 or the Southern Cross does. Each lands with the milestone that needs it,
before any 1G code that uses it, and the commit that lands it runs both machines' suites.

### 4.3 Why a separate core, not a fifth TEC-1 model (decision D4)
Klive's TEC-1 core was built for 2K/8K boards and is pinned by tests and by saved state files. The survey of the
code found what the 1G would break in it:
1. The store is 16K with an 8K ROM area (`tec1.c` `TEC1_STORE_SIZE`, `TEC1_ROM_AREA_SIZE`); the 1G needs 128K. Growing
   it changes the TEC-1's state layout fingerprint and invalidates every saved TEC-1 state.
2. Page tables are rebuilt only at reset (`tec1RebuildPages` from `tec1ResetMachine`/`tec1ResetLine`); the 1G remaps on
   a port write.
3. `tec1MapAddress` is a `switch (a >> 11)` with `& 0x3fff` and `& 0x07ff`: a 2K/8K map, not a 16K-bank one.
4. The decoder is one AND mask (`tec1DecodePort`); A0-A2 + A3-A6 with A7 ignored, plus F8-FF, is not a mask.
5. Models are ordered numbers (`tec1ApplyBoard`: `model <= TEC1B`, `>= TEC1D`; `tec1SetBoard` clamps above 3).
6. DA always raises NMI (`tec1-keypad.c`); the 1G has a jumper.
7. RESET keeps the latches (TE10 p66, pinned by `keypad.test.ts` "RESET restarts the CPU, keeping both latches ..."
   and `display-model.test.ts` "leaves both latches as they were on RESET"); the 1G clears them.
8. 4 MHz is offered only to `tec1f` (`tec1-menus.ts` `tec1ClockChoices`); the ROM socket union has no 16K/32K/64K
   (`monitors.ts`, `isTec1RomSize` accepts 2K/4K only).
9. 48 lights, no LCD, no bar; the history context has three bytes; the profile layout folds addresses to 3FFFh and
   returns nothing from 4000h up (`src/common/profile/layouts/tec1.ts`).

Each of these would become a 1G condition inside a finished machine's fast paths. The house pattern (D12 of the TEC-1
plan, the shared WD1793) is a core per machine on shared modules. The 1G's core is the size of the TEC-1's plus the
LCD, the matrix and the serial module.

*Alternative, not recommended:* a fifth model `tec1g` in `tec1.c`. It saves the registration work (§5.4) but costs
items 1-9 above inside the TEC-1, a state-layout break for TEC-1 users, and a TEC-1 suite that no longer proves the
1983 board alone.

### 4.4 The TEC-1 does not change
Nothing in `src/emu/machines/tec1/` changes behaviour. G1 and G2 move code without changing it; G3-G6 change shared
types and keep every TEC-1 and Southern Cross expectation. The guard for each is named in §4.2; the whole of
`test/tec1-hw/`, `test/sc-hw/`, the cross-core suites (CPU contract, state determinism, `wasm-layout`, journal replay,
export contract, history, debug-recording, debug-loop equivalence), `test/frontPanel/`, `test/ioLog/`,
`test/main/tec1-menus.test.ts` and `test/machines/tec1-rom-images.test.ts` pass **with no golden or expectation
changed** at every milestone. If one must change, the milestone stops and the reason goes to the project author.

---

## 5. Architecture and file layout

Machine id **`tec1g`** (D3), one model **`tec1g`** (board v1.21+, schematic 1.22). Display name "TEC-1G". C export
prefix `tec1g`. Assembler model **`TEC1G`** (`SpectrumModelType` 13).

### 5.1 C core: `src/emu/machines/tec1g/wasm/tec1g/`
| File | Role |
|---|---|
| `tec1g.c` | The translation unit: the `Z80_*` hooks, `z80.c`, the trainer modules, `hd44780.c`, `bitbang-serial.c`, the I/O log, the debug loop, history, profile; frame loop, resets, exports |
| `tec1g-board.c` | The configuration as data: ROM chip size, SW3, SW4, JP1, CONFIG K/P/E, G.INPUT, U9 content (none, RAM 32K, ROM), clock, cards fitted, joystick; applied at power-on or RESET as §3.4 says |
| `tec1g-memory.c` | The store and the 2K page tables; `tec1gRebuildPages()` on latch, switch and reset |
| `tec1g-ports.c` | `tec1gDecodePort`, the latches (cleared on RESET), the system input assembly, the matrix read, the open bus, the card fall-through |
| `tec1g-keypad.c` | `mm74c923.c` with the TEC-1 debounce (from `tec1-family.h`); DA → /KDA, and NMI per JP1 |
| `tec1g-display.c` | `latch-display.c` with the TEC-1 tables; disco, bar, HALT and speaker lights |
| `tec1g-lcd.c` | `hd44780.c` wired to 04h/84h, A7 as RS |
| `tec1g-serial.c` | `bitbang-serial.c` on port 01h bit 6 / 03h bit 7 |
| `tec1g-audio.c` | `speaker-audio.c` on port 01h bit 7 |
| `cards/` | §3.9 (empty in version 1 but for the harness's test card) |
| `README.md` | The hardware model with each fact's RP section, the measured constants |

Shared C: `src/emu/machines/common/wasm/hd44780.c` (new), `common/wasm/trainer/bitbang-serial.c` (new),
`common/wasm/trainer/tec1-family.h` (G1).

### 5.2 Build
`dev/scripts/build-tec1g-wasm.cjs` (+ `.d.cts`) with its volatile-symbol list and export allow-list,
`dev/scripts/check-tec1g-wasm-size.cjs` (ceiling set from the first build plus 20 %, recorded), an entry in
`check-wasm-cpu-contract.cjs`, `package.json` scripts (`build:tec1g-wasm`, `check:tec1g-wasm-size`, `build:all-wasm`)
and the `extraResources` entry (`wasm/tec1g`, the source folder's name).

### 5.3 TypeScript: `src/emu/machines/tec1g/`
`Tec1gWasmV2Machine.ts` (on `TrainerWasmMachine`), `wasm/Tec1gWasmV2Loader.ts`, `Tec1gMachineFactory.ts`,
`tec1gMachineInfo.ts` (clocks, the model), `Tec1gRoms.ts` (images, CRCs, licences; chip compositions of §3.4),
`Tec1gKeyCode.ts` (the matrix codes; the hex pad's are `Tec1KeyCode`), `Tec1gKeyMappings.ts` (the matrix mapping),
`tec1gFrontPanel.ts`, `cards/`. `src/common/tec1g/`: `portMap.ts`, `monitors.ts` (MON3 and DIAGs recipes; the TEC-1
monitors by reference), `codePlacement.ts`, `lcdFont.ts` (A00/A02 glyphs, shared by the view and the rasterizer).

### 5.4 Registration (the TEC-1's list, `TEC1_PLAN.md` §5.4, for the new id)
`constants.ts` (`MI_TEC1G`, `MC_TEC1G_CLOCK`, `MC_TEC1G_SLOW_CLOCK`, `MC_TEC1G_ROM`, `MC_TEC1G_ROM_FILE`,
`MC_TEC1G_ROM_A14`, `MC_TEC1G_ROM_A15`, `MC_TEC1G_NMI`, `MC_TEC1G_CONFIG`, `MC_TEC1G_U9`, `MC_TEC1G_LCD_ROM`,
`MC_TEC1G_JOYSTICK`), `machine-registry.ts` (`experimental` until milestone f), `machine-renderer-registry.ts`,
`hardware-specs.ts`, `frontPanelRegistry.ts`, `audioChannelTables.ts`, `reverse/exportContract.ts`, the history
context (`src/common/history/contexts/tec1gContext.ts`: latches, system latch, port 03h, LCD address counter), the
profile layout (`src/common/profile/layouts/tec1g.ts`: 64K, ROM chip offsets), `bankSpace.ts`, the state menus,
headless and CLI (`headlessMachines.ts`, `HeadlessMachineFactory.ts`, `wasmArtifacts.ts`, `src/cli/run/inputs.ts`),
`src/main/machine-menus/tec1g-menus.ts`, `IO_LOG_MACHINES`, `KeyboardPanel.tsx`, the assembler
(`SpectrumModelTypes.ts`, `VALID_MODELS`, `compile-code.ts`, `z80-completion-data.ts`, `UnitTestRunner.ts`),
`NewProjectModel.ts` and a template `src/public/project-templates/tec1g/default/` (an LCD "hello" through the MON3
API and a seven-segment one), `ExportCodeModel.ts`, `open-file.ts`, `image-defs.ts`, i18n keys in
`src/common/i18n/locales/en/`.

### 5.5 The front panel (`tec1gFrontPanel.ts`)
The 1G's face, as the board lays it out: the 20x4 LCD on top; the six digits and the two disco LEDs; the hex keypad
(G2) with Fn and RESET; the status bar (eight latch bits, labelled with the board's print: SHADOW, PROTECT, EXPAND,
FF-D3..D6, CAPS) beside the HALT and speaker LEDs; a one-line read-only strip of the switch states (FAST/SLOW, ROM
Lo/Hi, SELECT, JP1, CONFIG K P E). Texts are the board's print, verbatim. **The layout is approved as a mockup
first**, as the Southern Cross's was (the TEC-1's was not, `dev/ai/tec-1.md`).

### 5.6 ROM files and notices
`src/public/roms/tec1g-mon3.rom` (16K), `tec1g-diags.rom` (16K), with CRC32/SHA-1 pinned by
`test/machines/tec1g-rom-images.test.ts`; `src/public/roms/tec1g-roms-readme.txt` (per image: source URL and commit,
hashes, author, licence, where the source is, the one-line note that the 32K/64K chips are composed by Klive);
`THIRD_PARTY_NOTICES.md` sections. The TEC-1 images are reused, not copied.

---

## 6. Debugger and UI integration
- **Breakpoints, stepping, history, reverse debugging**: the shared debug loop. Breakpoints in the ROM area are
  bound to the ROM chip's 16K page (`getSelectedRomPage` = the SW3/SW4 quarter), so a breakpoint in MON3 does not fire
  in DIAGs.
- **Memory view and banks**: partitions for the ROM chip (16K pages), RAM (two 16K banks), U9 (two 16K halves); the
  view shows, per 16K slot, what the CPU sees now: "ROM page 0 (MON3)", "RAM bank 1 — protected", "U9 half 1",
  "shadow: ROM 0000-07FF". The memory panel's legend names MON3's variables and stack (from `monitors.ts`).
- **The TEC-1G Ports side panel** (`Tec1gIoPanel.tsx`, on a `getTec1gIoState` call like the TEC-1's): the digit and
  segment latches; the system latch with each bit named and its effect ("Shadow ON: 0000-07FF is ROM"); the system
  input bits with their sources (CONFIG switches, CART, G.INPUT, /KDA, RX); the LCD (address counter, busy until,
  entry mode, display/cursor flags, "writes while busy" count); the serial line (TX/RX level, bytes decoded, framing
  errors, baud); NMI source and count; clock.
- **The I/O log** shows every access with the device names of §2.3 and the bit names; NMI rows; serial byte rows
  (§3.7). **Port breakpoints** use the per-port decode (G3), so a breakpoint on 01h catches 81h but not 09h.
- **The disassembly** names the ports (`OUT (0FFh),A` → SYSLATCH) through the port map, and the MON3 API calls
  (`LD C,n` before `RST 10h`) through ROM annotations (D12).
- **The LCD** is on the panel; a paused machine shows the LCD as it is (no persistence to model).
- **The serial terminal** is a document; the settings and the send commands are in its toolbar and in
  **Machine › Serial**.
- **Menus** (`tec1g-menus.ts`): Clock; ROM (chips, Load ROM chip image...); ROM switches (Lo/Hi, SELECT; pending until
  RESET); NMI jumper; CONFIG switches; G.INPUT; Expansion socket; LCD character ROM; Joystick; Serial; Show the
  Display Latches; I/O Log.

---

## 7. Open questions (RP §16) and how each is settled

| # | Question | Until settled | Settle by |
|---|---|---|---|
| Q1 | MON3's source rebuilds the binary? | **Settled in milestone 0: yes, but for FFF8h-FFF9h** (RP §11) | — |
| Q2 | The origin and licence of MON3's "jims disassembler"; BMON's licence | MON3 shipped as a **user file** if Q2 is unresolved; BMON not shipped | Ask Brian Chiha (or Mark Jelic) one question: "is MON3's disassembler from Jim Robertson's JMON-era code, and is it released under the GPL with MON3?"; read `bchiha/BMon`'s LICENSE |
| Q3 | Writes under the shadow; the MMU truth table | Derived: lost | Ask Mark Jelic; a two-line program on a board |
| Q4 | ROM SIZE jumper nets for 8K/16K chips; which SW3 position is "Hi" | Derived for 2K/4K/32K/64K; 8K/16K offered after Q4 | The mainboard's KiCad sources are not in the repository at f67f3ca5 (only the TMS9918 card's are): ask Mark Jelic |
| Q5 | Slow clock frequency; the Max4544 selector | Discrete settings, 500 kHz preselected | Measure; ask |
| Q6 | `IN (FFh)`/`(01h)`/`(02h)` load FFh into the latch; `OUT (03h)`/`(FEh)` | Modelled as derived | A board owner runs two-line programs (the TEC-1 group) |
| Q7 | Disco LEDs' Q3 base on port 01h bit 6 | Derived from DIAGs and the sheet | KiCad net; a board |
| Q8 | The kit LCD's character ROM (A00/A02) and its execution times | A00; datasheet times at 270 kHz | Ask for the part number; a photo |
| Q9 | Joystick on the A11 row aliasing keys | Modelled as wired | A board |
| Q10 | MON3's FFF8h text between source and binary | Ship the binary | Q1 |
| Q11 | Card ports not documented (SoundTalker, memory card, TMS9918 INT) | Cards not in version 1 | Their schematics, in milestone g |
| Q12 | The 74C923 debounce | The TEC-1's 10 ms assumption | As the TEC-1's Q6 |
| Q15 | The `tec1group` mirror's head differs | **Settled in milestone 0**: an ancestor, same ROMs and documents (RP §1) | — |

Q2, Q3, Q4, Q8 fit one message to Mark Jelic (copy Brian Chiha for Q2); Q5, Q6, Q7, Q9 fit one post to the TEC-1
Facebook group asking an owner to run a short test program. **Ask the project author before sending anything**
(§0.3).

---

## 8. Test strategy

**Harness** `test/harness/tec1g/` on `test/harness/trainer/`: `createTec1gSession({ rom, romA14, romA15, nmi,
config, u9, clock, lcdRom })`, `bootToMon3` (runs to MON3's key poll, cold or warm), `bootToDiagsMenu`, `bootToPrompt`
for the TEC-1 monitors (reusing the TEC-1 harness's `keysIn` and `litText` through the shared font), `lcdText()` (the
20x4 as four strings), `lcdState()`, `matrixDown/Up`, `serialSend(bytes)`, `serialReceived()`, `systemLatch`,
`ledBar()`, plus the trainer session's `ioLog`, `indicators`, `speakerEdges`. Hardware tests in `test/tec1g-hw/`,
listed in `build/e2e-tests.ts`.

| File | What it pins |
|---|---|
| `skeleton.test.ts` | Hand-assembled probes ending in `JR $`: the map at RESET (ROM at 0000 and C000, RAM 0800-7FFF, FFh at 8000 with U9 empty); shadow off; PROTECT (bank 1 writes ignored, bank 0 not); EXPAND with a 32K RAM in U9; ROM chips 2K-64K with SW3/SW4 at RESET; every port and its mirror (00-07 = 80-87; 08h, 88h, F7h select nothing; A8-A15 ignored); port 03h's bits for each switch; the latches cleared by RESET; `IN (FFh)` loading FFh (Q6) |
| `decode.test.ts` (unit, no core) | `tec1gDecodePort` for all 256 low bytes against the table of RP §5 |
| `compat.test.ts` | **Milestone a**: MON-1B (and MON-1, 1A, 2) as 2K chips with JP1 on Keypad boots to its key loop; `displayText() == "0800 00"`; keys enter and GO a program; the TEC-1 magazine programs of `test/tec1-hw/magazine.test.ts` run unchanged (the same byte arrays, imported); with JP1 on None, MON-1B sees no keys |
| `nmi.test.ts` | JP1 Keypad: one NMI per key, 11 T acceptance; JP1 HALT: NMI on entering HALT; JP1 None: none; port 03h bit 6 follows DA inverted |
| `lcd.test.ts` | The HD44780 model: every command, entry modes and shifts, CGRAM, DDRAM read-back and the counter, the busy flag's duration in T-states at 4 MHz and at the slow clock, the four rows at 80h/C0h/94h/D4h, a write while busy counted; DIAGs' read of 84h right after init returns 20h |
| `mon3.test.ts` | **Milestone c**: cold boot (the banner on the LCD, the shadow off, 0000-00FF copied from C000), warm boot after RESET (signature at 0800h kept), Fn held forces cold, the keypad polled (no NMI), GO at 4000h with `RET` returning, PROTECT applied at GO with CONFIG P and cleared after, an API call (`LD C,13 / RST 10h`, string to LCD), CART set → jumps to 8000h |
| `matrix.test.ts` | Each of the 57 keys at its row/bit; several rows low at once; the joystick on A11; CONFIG K makes MON3 read the matrix; Caps toggles latch bit 7 |
| `serial.test.ts` | TX decode of MON3's banner "TEC-1G Connected" at 4800; RX of an Intel HEX file into MON3's loader (PASS, bytes in RAM, PROTECT restored); a bad checksum gives ERROR; the slow clock garbles the banner; each baud MON3 offers |
| `timing.test.ts` | Frames per clock; MON3's scan (912 T per digit, measured against RP §7.1); the beep's half-period; `Banger.bin`'s cycle-exact speaker edges (bytes typed from the listing with a citation, as the TEC-1's magazine tests do); LCD busy times scale with the clock; the serial bit time 25n + 158 T |
| `display-model.test.ts` | MON3's and MON-1B's scans steady at full brightness (the measured `IND_DUTY_REF`, the lower of the two); disco LEDs from DIAGs' 11h/22h/44h; the bar shows the latch; HALT LED |
| `diags.test.ts` | **Milestone f, the integration test**: boot to the menu with checkpoints 0-9 in order, "Pass" for the shadow and write-protect tests; the RAM test's sizes for each SHADOW/PROTECT/EXPAND/U9 combination (RP §4.2); Calculate Pi's 100 digits; the FTDI loopback with a virtual TX→RX jumper (Pass) and without (Fail); the LED bar walk; the lamp test; the speaker tune's edges and duration at 4 MHz; the keypad, matrix and joystick tests driven by the harness; burn-in's non-interactive set looping twice |
| `inject.test.ts` | Run/Debug/Inject under MON3 and under MON-1B; placement refusals and warnings; `.model TEC1G` origin 4000h |
| `cards.test.ts` | The harness's test card at F8h: claimed reads, writes, reset, a raised /INT taken by IM 1 |
| `rom-sources.test.ts`, `test/machines/tec1g-rom-images.test.ts` | Every bundled image's CRC32 and SHA-1; the composed 32K chip equals the repository's `TEC-1G_ROM-32-16.bin` except its two signature bytes (RP §11) |

Unit tests (no core): the port map, `codePlacement`, the MON3 recipe, `Tec1gKeyMappings` (no PC key maps to both
matrices at once), `tec1g-menus`, the assembler model, `lcdFont` (every A00 glyph 5x8, the three glyphs MON3 uses),
the front-panel geometry (automatic for the new panel and kinds).

**Timing at both clocks**: `timing.test.ts`, `lcd.test.ts` and `serial.test.ts` run at 4 MHz and at each slow setting;
T-state counts must not change with the clock, only the frame length, the LCD's busy T-states and the baud.

**The TEC-1 guard**: §4.4, at every milestone.

The new core joins the cross-core suites (CPU contract, state determinism, `wasm-layout`, journal replay, export
contract, history, `debug-recording-cores`, `debug-loop-equivalence`, hardware specs, machine select, NewProject,
`klive-run-e2e`). The fast tier keeps one case per area; DIAGs' full RAM matrix and burn-in loop go to
`E2E_SLOW_TESTS` if they pass 20 s (`npm run test:timings`). Pictures (the panel with the LCD) are pinned by hashes
only after a check by eye. A `doc-shots` recipe photographs MON3's menu and DIAGs' menu.

---

## 9. Milestones and exit criteria

Each milestone ends with its focused tests, the §4.4 guard, `npm run build:check`, `npm run lint:renderer` (from b)
and `npm run check:wasm-cpu-contract`. Plan steps carry no changeset; the commit that completes milestone (f)
carries one feature changeset for the machine (AGENTS.md "Changesets"); milestone (g)'s cards carry their own.

| Milestone | Content | Exit criteria | Effort |
|---|---|---|---|
| **0. Decisions, sources, ROMs** | D1-D16 accepted. Q1 (rebuild MON3, diff), Q15 (compare the mirror); the questions of §7 sent if the project author agrees. Re-read every RP citation against its file. Import MON3 and DIAGs (or record them as user files if Q2 is open), the readme, the CRC test. | `tec1g-rom-images` test; RP updated with Q1's result | 1.5-2 days |
| **(a) TEC-1 compatibility** | G1, G2, G7. The core's skeleton: `tec1g.c`, board, memory (the RESET map only: shadow on, ROM window, RAM), ports 00-02 and 03h's /KDA bit, the latches cleared on RESET, keypad with JP1, speaker, the HALT LED; build scripts, loader, factory, registration (`experimental`), harness; a first panel (digits, keypad, Fn, RESET, HALT) after the mockup | `compat` (MON-1B, MON-1, 1A, 2), `nmi`, `decode`, the speaker part of `timing`; **every TEC-1 and Southern Cross test unchanged**; the IDE steps MON-1B | 4-5 days |
| **(b) Memory system** | The system latch and the page rebuild; shadow, PROTECT, EXPAND; U9 (empty, 32K RAM, ROM file); ROM chips 2K-64K with SW3/SW4; the system input port and CONFIG/G.INPUT/CART settings; the port quirks; G3 (per-port decode) and the 1G port map; banks in the memory view | `skeleton` (all); `ioLog` tests unchanged; port breakpoints catch mirrors | 3 days |
| **(c) LCD and MON3** | `hd44780.c`, `tec1g-lcd.c`; G5's `characterLcd` (view, raster, geometry, A00/A02 fonts); MON3 + DIAGs chip as the default; MON3's run recipe and placement; `.model TEC1G`, the project template; the panel's final layout | `lcd`, `mon3`, `inject` (MON3 part); MON3's menu readable on the panel and in `klive run --screenshot` | 5-6 days |
| **(d) Matrix keyboard, joystick, LED bar, disco LEDs** | The matrix and joystick in the core; G6's key routing; `Tec1gKeyboard.tsx`; the PC mapping arbitrated by CONFIG K; G5's `ledBar`; disco and bar lights; `IND_DUTY_REF` measured for MON3 and MON-1B | `matrix`, `display-model`; a person types in MON3's menus from the PC keyboard; geometry tests | 3-4 days |
| **(e) Serial** | `bitbang-serial.c`, `tec1g-serial.c`; G4's serial event rows; the Serial Terminal document, Send File, Send Program as Intel HEX; Machine › Serial | `serial`; TinyBasic (fetched, not committed) answers over the terminal in a manual check; MON3's Intel HEX load from the IDE | 4-5 days |
| **(f) DIAGs and the IDE** | Whatever DIAGs finds; the TEC-1G Ports panel, the I/O log names, the disassembly's port names and API comments, history context, profile layout, state files, CLI and headless, i18n, ROM annotations (D12), the docs guide page and the assembler reference, a doc-shots recipe, `AGENTS.md` section, `dev/ai/tec-1g.md`, the front-panel guide's lessons; drop `experimental` | `diags` (every non-interactive test passes; interactive ones driven), all §8 tests, cross-core suites; `npm run doc:build && npm run doc:check`; a book example runs on the TEC-1 and the TEC-1G from one project; `npm run test:slow` before closing | 4-5 days |
| **(g) Cards, later** | §3.9's interface first (the test card lands in (f)); then, each its own plan section: GPIO RTC (DS1302, bit-banged; MON3 detects it and keeps its settings in its RAM), GPIO SD (bit-banged SPI, an image file), RGB 8x8 (an `ledMatrix` element), GLCD (ST7920), PATA (an image), TMS9918 (reusing a VDP if Klive has one by then), SoundTalker, the cartridge | Per card: its MON3 or DIAGs test passes | 1-4 days each |

Total for 0-f: about **25-30 days**. The order follows the request: (a) proves the extension idea before anything
new is built; (c) is the largest because the LCD is new shared code and MON3 is the machine's personality.

**Which cards first, in (g):** the RTC and SD card, because MON3 already drives both (it detects them at every cold
boot, saves its settings in the RTC, and v1.6's file manager loads programs from SD) and they are bit-banged on one
port each — small, and they make the emulated 1G behave like a fully kitted one. Then the RGB 8x8 (games in
`Software/`), the GLCD (MON3's terminal), PATA, TMS9918, SoundTalker.

---

## 10. Changes to shared code (all deliberate)
1. **G1** `common/wasm/trainer/tec1-family.h`: the TEC-1's bit tables and debounce constant, included by both cores.
2. **G2** `tecKeypadElements()` in `tec1FrontPanel.ts`.
3. **G3** `IoPortMap`: per-port decode and an independent device enum (TEC-1 and Southern Cross maps rewritten, same
   results).
4. **G4** The I/O log's serial event kind.
5. **G5** Front-panel kinds `characterLcd`, `ledBar`, `toggleSwitch` (display).
6. **G6** `TrainerWasmMachine`: overridable banking hooks; a third key class.
7. **G7** `test/vitest.setup.ts`'s regex.
8. New shared modules: `common/wasm/hd44780.c` (any HD44780 machine: the TEC-1's DAT board later, T1-RP §5) and
   `common/wasm/trainer/bitbang-serial.c` (the Southern Cross's serial later); the Serial Terminal document is
   machine-neutral (a machine exposes "send bytes" and "received bytes").
9. Nothing changes for machines without a front panel, and nothing changes in the TEC-1's or the Southern Cross's
   behaviour (§4.4).

---

## 11. Decisions to accept

| # | Decision | Recommendation |
|---|---|---|
| D1 | Provenance | Klive's own code from the research pack; no other 1G emulator read for design; glyphs from the HD44780 datasheet table |
| D2 | ROMs | Ship MON3 v1.6 and DIAGs 1.1 as separate GPL files after Q1/Q2 (MON3 a user file until then); reuse the TEC-1's MON-1/1A/1B/2; compose the 32K/64K chips; BMON and JMON as user files |
| D3 | Ids | Machine `tec1g`, one model `tec1g`; `.model TEC1G` = 13; C prefix `tec1g` |
| D4 | Sharing | A separate core on the trainer layer and the TEC-1's shared parts (§4.3); not a fifth TEC-1 model |
| D5 | Clock | Fast 4 MHz default; Slow = the TEC-1's RC settings, 500 kHz preselected; switched at the frame boundary |
| D6 | Frame | About 20 ms, a whole number of T-states (the TEC-1's) |
| D7 | Memory | 2K page tables over 64K, rebuilt on latch/switch/RESET; 128K store; writes under the shadow lost (Q3) |
| D8 | Decode | A device-returning decoder from A0-A7; the open-bus latch quirks modelled and pinned (Q6) |
| D9 | ROM switches | SW3/SW4 and JP1 as settings; the ROM switches take effect at RESET |
| D10 | Default configuration | **MON3 + DIAGs 32K chip, SW3 on MON3, JP1 None, CONFIG all off, U9 empty, Fast** — the kit as the MON3 guide and RR describe it. *Alternative:* MON3 with CONFIG P on (protection while running user code), if the book wants it from the first program |
| D11 | LCD | Shared `hd44780.c`, busy flag in T-states from the datasheet, data reads not blocked while busy, A00 font default; a `characterLcd` panel element |
| D12 | Keyboards; ROM annotations | Hex pad as the TEC-1's with NMI per JP1; matrix with CONFIG K as the arbiter of the PC keyboard; joystick on the numeric keypad, off by default. MON3 and DIAGs annotations: **imported from their GPL sources would make the sidecars GPL** — so, as the TEC-1's D10 was decided, annotate from scratch under rule D4 at level 1 (API entry points, vectors, variables) in (f), deeper later; the project author decides |
| D13 | Run | Through the monitor (MON3: CEL + AD/GO; TEC-1 monitors: their recipes); Inject without starting; Intel HEX export |
| D14 | Serial | Shared bit-bang decoder/generator in T-states; a machine-neutral Serial Terminal document; serial event rows in the I/O log |
| D15 | Placement | MON3: 4000-7FFF and 1000-3FFF; 0000-0FFF and C000-FFFF refused; 8000-BFFF only with U9 RAM. TEC-1 monitors: their rules plus 1000-7FFF |
| D16 | Cards | Compiled-in, configuration-selected, one hook set; none in version 1 but a test card; RTC and SD first in (g) |

---

## 12. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| **MON3's disassembler is "jims"** (dis:1) — if it is Jim Robertson's JMON-era code, its 1989 "private use only" notice (T1-RP §15) may conflict with MON3's GPL release | Shipping MON3 could carry code Klive treats as unshippable on the TEC-1 | Q2 asked before MON3 is bundled; MON3 is a user file until then; everything else (DIAGs, the TEC-1 monitors) ships regardless |
| MON3's source does not rebuild the binary | The GPL "corresponding source" is unproved | Q1 in milestone 0; if it differs beyond FFF8h, ship the version whose source rebuilds, or ask Brian Chiha for the matching tag |
| Documents contradict the code (CART polarity, joystick bits, port names, MM's typos; RP §1) | A wrong number in code | Code and schematic win, each contradiction recorded in the RP; tests pin the chosen reading |
| The LCD's timing and font are assumed (Q8) | A program that relies on undocumented busy timing behaves differently | Datasheet values in one named table; "written while busy" counted and shown; the A02 font one menu away |
| The derived port quirks (Q6) are wrong | A learner's mistake behaves differently from a board | Each is one named branch with a test; ask an owner (§7) |
| The slow clock is uncalibrated (Q5) | Slow-clock timing means nothing absolute | Settings, labelled; Fast is the default and is a crystal |
| Milestone (a)'s extractions (G1, G2) or G3/G6 regress the TEC-1 or Southern Cross | A finished machine breaks | §4.4: no expectation changes; each shared change lands before the code that uses it, with both suites run |
| The panel is crowded (LCD, digits, keypad, bar, switches) | Hard to read at small sizes | Mockup approved first (§5.5); the latch view and the LCD scale with the emulator area |
| Serial in T-states needs the RX schedule to survive state saves and reverse debugging | Replays diverge | The schedule is core state, written only by the host between frames (journaled as an input, like a key) |
| Test fixtures (Software/) have no licence | Cannot commit them | Fetch in tests when allowed, or type the needed bytes with a citation, as the TEC-1's magazine tests do |
| Effort grows with the cards | Version 1 slips | Cards are (g), after the machine is complete; the interface lands in (f) with a test card only |

---

## 13. As built

### Milestone 0 (2026-12-19)
- **Q1 settled**: Klive's own assembler rebuilt MON3 v1.6 from `ROMs/MON3/source/` (after ASM80 syntax rewrites,
  RP §11); the image equals the binary but for FFF8h-FFF9h, the release text (Q10). The rebuild found a **Klive
  assembler bug**: a leading unary minus applied to the rest of the expression (`-X-1` assembled as `-(X-1)`). Fixed on
  this branch ("Fix the assembler's unary operator precedence"): the unary operators now bind tighter than every binary
  operator, as the Expressions reference says.
- **Q15 settled**: the `tec1group` mirror is an ancestor of Mark Jelic's head with identical ROMs and documents.
- **Q2 stays open**, so MON3 is the user's file (D2): `MC_TEC1G_MON3_FILE`. The tests take a pinned, SHA-1-checked
  copy fetched into `.local/tec1g/mon3.rom` by `npm run tec1g-roms:fetch` (also a CI step) or the file `TEC1G_MON3`
  names; a MON3 test without one is skipped.
- **D10 with D2**: the default chip is MON3 + DIAGs. Without a MON3 file, Klive builds the chip with DIAGs only (16K, so
  the window shows DIAGs at every SW3 position) and says so in the I/O panel, so a new machine starts to a working
  menu instead of an error.
- DIAGs 1.1 ships as `src/public/roms/tec1g-diags.rom` with `tec1g-roms-readme.txt` and a `THIRD_PARTY_NOTICES.md`
  section. The chip compositions are `src/emu/machines/tec1g/Tec1gRoms.ts`; `test/machines/tec1g-rom-images.test.ts` pins
  them.

### Milestone (a) (2026-12-19)
- **Shared code (§4.2):** G1 `common/wasm/trainer/tec1-family.h` (the segment and digit wiring and the debounce; the
  rebuilt `tec1.wasm` is byte-identical); G2 `tecKeypadElements()` in `tec1FrontPanel.ts` (the TEC-1's panels are
  unchanged, `test/frontPanel` guards them); G3 per-port masks (`IoPortInfo.mask`, `ioMaskOf`, `defaultIoMaskOf`;
  `DebugSupport.defaultIoMask` may be a function of the address, and the IDE, `runToStop` and the trainers' harness pass
  it); G7 the vitest setup's core regex. The trainers' placement engine takes several ROM ranges
  (`TrainerPlacementRules.rom`, `romRangesOf`): the 1G under a TEC-1 monitor has the shadow and the window.
- **The core** (`wasm/tec1g/`) already has more than (a) asked: the whole memory system of (b) (system latch, page
  tables, shadow, PROTECT, EXPAND, U9, chips 2K-64K with SW3/SW4) and every port's decode, so (b) is mostly tests and
  the IDE's banks. LCD, matrix, serial and cards are stubs marked "Milestone (a)" in `tec1g.c`. 184,652 bytes; the
  size ceiling is 222,000 (+20 %) until the LCD lands.
- **TypeScript:** `Tec1gWasmV2Machine` on `TrainerWasmMachine` composes the chip (`Tec1gRoms.ts`) and falls back to
  DIAGs alone without MON3 (`mon3Missing`); SW3/SW4 apply at RESET, JP1, CONFIG, G.INPUT and the joystick at once
  (`executeCustomCommand`). Fn is the TEC-1B's Shift code (`Tec1gKeyCode`). `common/tec1g/monitors.ts` picks the
  monitor from the chip and the switches as the core reset with them; Run uses the TEC-1's recipes for the TEC-1
  monitors and refuses DIAGs; MON3's recipe is (c)'s. `common/tec1g/codePlacement.ts` holds D15's rules.
- **Registration:** machine registry (`experimental`), renderer registry, front panel, hardware sheet, history
  context (6 bytes), profile layout (store offsets), export contract, headless factory, WASM artifacts, the keyboard
  panel's exclusion. Menus, state files, `.hex` import, `.model TEC1G` and the I/O panel come with their milestones.
- **Tests** (`test/tec1g-hw/`, fast e2e tier): `compat` (MON-1, 1A, 1B, 2 and both halves of the 2732 with JP1 on the
  keypad; the shadow; DIAGs fallback; MON3/DIAGs by SW3), `nmi` (JP1's three settings, the NMI log row), `decode`
  (the core's decoder equals the port map for all 256 ports and any upper byte), `timing` (frames, MON-1B's beep, the
  OUT write's tact, the clock switch), `inject` (Run under MON-1B and MON-2, refusals); `test/tec1g/codePlacement`.
  The I/O log's ring fills within a few frames of a monitor's scan, so the NMI row is read in its frame.
- **Registry suites:** the machine-select, New Project, menu, CLI and CPU-contract tests now name the TEC-1G as the one
  experimental machine; (f) puts them back to "none". The project template (`project-templates/tec1g/default`) is a
  placeholder that every machine must have: plain Z80 at 4000h polling port 03h; (c) gives it `.model TEC1G`.
- **Panel:** every one of the core's 64 lights is placed (the geometry test demands it): the disco LEDs as three
  plain LEDs each, which needed a blue LED colour (`frontPanelColours.ts`, `--indicator-led-blue-*`), the bar as
  eight amber LEDs, HALT and the speaker.
- **Left for later:** the IDE check of stepping MON-1B in the running app moves to (f)'s IDE check script, which
  covers every milestone's UI at once; the panel is a first layout, the final one comes with the LCD in (c).

### Milestone (b) (2026-12-19)
- The core's memory system and decoder landed in (a); (b) pins them: `test/tec1g-hw/skeleton.test.ts` (the map at
  RESET, the shadow, PROTECT, EXPAND with a RAM in U9 read back at 03h bit 3, a ROM in U9, chips of 2K-64K with every
  SW3/SW4 position and the switches applied at RESET, the port mirrors with a high byte, 03h's bits, `IN` from
  01h/02h/FFh loading FFh, `OUT` to 03h/FEh lost, RESET clearing the three latches).
- **Partitions** (`tec1gPartitions.ts`, §6): the chip's quarters R0-R3 as -1..-4 (ROM is negative, as
  `BreakpointInfo.partition` asks), the RAM banks 0-1, U9's halves U0-U1 (2-3); slot 0 is named by its RAM part. A
  breakpoint bound to R0 does not fire while the window shows R1. The profile layout and the history context use the
  same numbers; the context cannot tell the ROM quarter (SW3/SW4 are not in it), so it names none.
- **G6** needed no change to `TrainerWasmMachine`: its banking methods were already overridable stubs. The third key
  class is (d)'s.
- A U9 ROM image must be an EPROM's size (2K-32K): the core masks U9 offsets with it.
- `test/tec1g-hw/banks.test.ts`: partitions, the R0/R1 breakpoint, port breakpoints catching 81h for 01h but not
  09h, and 04h not stopping on 84h (RS), the system latch logged as device 17.

### Milestone (c) (2026-12-19)
- **`hd44780.c`** (shared, `common/wasm/`): DDRAM 80, CGRAM 64, the AC with two-line wrap (27h→40h, 67h→00h), entry
  mode, display/cursor/blink, cursor and display shift, function set with 4-bit mode (two nibbles, high first, for
  writes and reads), clear and home. Busy in T-states at the clock times the multiplier (37 µs; 1.52 ms for clear and
  home). Early writes are executed and counted; reads are never blocked. `tec1g-lcd.c` wires it to 04h/84h; the LCD
  keeps its own T-state clock (`cpu.tacts` may be set by the host) and only power-on resets it.
- **The A00 font** (`src/common/frontPanel/hd44780Font.ts`) was read dot by dot from the kit's own cheat sheet
  (RP source LCS p3, which also answers Q8's ROM question for A00) by `dev/scripts/hd44780-font-from-table.cjs`,
  which checks the shipped table against the raster (`HD44780_TABLE=<ppm>` runs the check as a test). **A02 is not
  offered**: no cited table; Q8 keeps it open. The blink cursor is drawn steady (its period is uncited).
- **G5 `characterLcd`**: type, geometry (`characterLcdGeometry`, `characterLcdCellRows`), the view (one path of lit
  dots per cell, rewritten only on change), the rasterizer, and `getCharacterLcdState()` on the machine
  (`IAnyMachine`, `TrainerWasmMachine` default `undefined`); the LCD colours are a theme-invariant `lcd` row in
  `frontPanelColours.ts` (`--device-lcd-*`). Panels without an LCD draw byte for byte as before.
- **MON3's Run recipe**: key loop `mainLoop` C229h (it calls `scanKeys` C5D1h; found in the binary by its code), CEL
  0886h as a word, keys AD GO, which start the program from MON3's menu and from data entry alike. GO pushes
  `softBoot`, so a program starts with SP 087Eh and `RET` returns to MON3. GO is still held when the program starts:
  the template waits for its release (MON3's own comment at M3 525).
- **`.model TEC1G`** = `SpectrumModelType` 13, default origin 4000h (MON3's USER_ADDR); completion, `compile-code`,
  the pragma reference, and Run's placement check in `KliveCompilerCommands` (the export is (f)'s). The template
  greets on the LCD and shows C0FFEE.
- The core is 191,380 bytes, under the 222,000 ceiling, which stays.
- Tests: `test/tec1g-hw/lcd.test.ts` (11: MON3's init, busy times, DIAGs' 20h read, early writes, the row starts,
  the wrap, DDRAM read-back, CGRAM, 4-bit mode, RESET vs power-on, the panel pixels), `mon3.test.ts` (7, skipped
  without MON3: splash, key loop, AD, Run at 1000h/4000h/8000h in U9 RAM, Run from data entry),
  `project-templates.test.ts` (3), `test/frontPanel/characterLcd.test.ts` (10). Harness: `lcdText()`, `lcdState()`,
  `lcdStatus`, `panelPng()`.

### Milestone (d) (2026-12-19)
- **The matrix and the joystick** (`tec1g-matrix.c`): 8 row bytes; `IN` from FEh ANDs every row whose line is low in
  A8-A15 (all low reads every key); the joystick's bits (up D0, down D1, left D2, right D3, fire D4) join row A11 only
  while one is plugged in. Key state is machine state; power-on lets go of everything. `SetMatrixKey` and
  `SetJoystickBits` are journaled host input.
- **Key classes** (G6): matrix keys 40h + row * 8 + column (`M_<legend>`, `TEC1G_MATRIX_LAYOUT`), joystick keys 80h +
  bit (`J_<direction>`), and **PC keys** 100h + index (`PC_<code>`, `TEC1G_PC_KEYS`). G6 needed no change to
  `TrainerWasmMachine`: its `setSwitchStatus` hook takes every key above the encoder's. A PC key goes to the joystick
  (numeric keypad 8 4 6 2 0, when one is plugged in), else to the matrix key in its place with CONFIG K on, else to the
  hex pad with the TEC-1's mapping; its release reaches the key it pressed even if K changed meanwhile.
  `IAnyMachine.shownKeyOf` lets the panel and the keyboard split show the key a PC key pressed.
- **`Tec1gKeyboard.tsx`**: the matrix as RP §6.2's table (rows A8-A15, columns D0-D7) in the panel's device
  colours; `machineHasKeyboard` shows the split for the 1G only while CONFIG K is on.
- **G5 `ledBar`** (type, `ledBarRects`, view, raster): the STATUS bar, bit 7 leftmost.
- **`IND_DUTY_REF` stays 0.10**, measured on the core from the I/O log's digit-latch writes over a frame at 4 MHz: MON3
  15.05-15.20 % per digit (menu and data entry), MON-1B 11.09 %.
- Tests: `test/tec1g-hw/matrix.test.ts` (11, MON3 typed from the PC keyboard with K on: Esc is AD, Enter is GO;
  MON3 opens data entry in data mode, a second AD selects the address), `display-model.test.ts` (7: both monitors at
  full brightness, the disco LEDs from DIAGs' 11h/22h/44h, the bar with /SHADOW inverted, HALT); the geometry tests
  count bar lights and the 1G's keyboard rule.

### Milestone (e) (2026-12-19)
- **`common/wasm/trainer/bitbang-serial.c`** (D14, shared): a TX decoder that samples the line at each bit's centre in
  real T-states at the terminal's baud (16.16 fixed point, so 833.3 T stays exact), and an RX generator that sends the
  host's queue 8-N-2 and computes the line's level from the schedule when the CPU reads it (no per-instruction work).
  Line and queues are machine state.
- **`tec1g-serial.c`**: TX is digit-latch bit 6, RX port 03h bit 7. One free-running T-state clock (`tec1gMonoTacts`)
  now serves the LCD and the line. MON3's banner decodes at 4800 baud; MON3's Intel HEX Load (Fn-4, GO) takes a file
  from the terminal, shows PASS and puts the latch back; a bad checksum stops the load; each baud MON3 offers decodes;
  the slow clock garbles. The start bit is 2 T longer than the data bits, recorded in RP §10.
- **G4**: `Z80_IO_LOG_EVENT_SERIAL` (bit 2, a read for RX) and `..._SERIAL_ERROR` (bit 3) in `z80-io-log.c`; `ioLog.ts`
  decodes them as `event: "serial"`; the I/O Log shows them as TX/RX rows with the character. The TEC-1 and the
  Southern Cross emit none, and their I/O log tests are unchanged.
- **The Serial Terminal document** (machine-neutral: `IAnyMachine.serialReceive/serialSend/serialPending/serialClear`,
  `EmuApi` the same, `SERIAL_MACHINES`): received text (CR LF, BS, framing errors as U+FFFD), a line input with the
  line ending (CR by default, MON3's) and local echo (off), Send File (raw bytes) and **Send Program**
  (`serial-send-program`: compile, Intel HEX with the new `writeIntelHex`, queue). **Decision**: the baud has one home,
  **Machine › Serial** (saved with the machine's configuration, `MC_TEC1G_SERIAL_BAUD`); the terminal shows it. The
  1G's menu file (`tec1g-menus.ts`) starts here with Serial and the I/O Log; (f) adds the rest.
- Not done here: the running-app check of the terminal needs MON3 in the app, which (f)'s ROM menu loads, so it goes
  into (f)'s IDE check script. TinyBasic over the terminal (a manual check with a fetched image) is (f)'s too, once
  the author says the download is fine.
- Tests: `test/tec1g-hw/serial.test.ts` (11), `test/serial/serialText.test.ts` (4), the I/O log's serial rows and
  the Intel HEX writer's round trip.

### Milestone (f) (2026-12-19)
- **DIAGs as the integration test** (`test/tec1g-hw/diags.test.ts`, shipped ROM, no MON3): checkpoints 0, 2, 3, 5,
  6, 7, 9 in order and every self-test; the RAM sizer's 32768 / 16384 / 14336 / 30720 / 49152 bytes for stock,
  PROTECT, PROTECT+SHADOW, SHADOW and a U9 RAM, as its readme says; the FTDI loopback passes with the plug and fails
  without; pi to 100 decimals; the hex pad test's scan code and Fn+AD exit. DIAGs found two bugs: TX was idle-high
  after RESET (the digit latch's bit 6 is cleared, so the line is low: `bbsTxForce(0)`), and nothing could wire TX to
  RX (**Machine › Serial › Loopback Plug**, `MC_TEC1G_SERIAL_LOOPBACK`, journaled).
- **Side effects of reading RX**: the history context, the Ports panel and the IDE's port read (`tec1gReadPort`)
  read port 03h through the line, which starts the host's next queued byte; all three now peek. The journal replay
  suite found the last one.
- **The IDE**: the machine menu (ROM chip, MON3 and chip files with a size check, SW3/SW4, U9, the clock, JP1, CONFIG,
  G.INPUT, the cartridge, the joystick, Serial, the latch view shared with the TEC-1, the I/O log); the **TEC-1G
  Ports** side panel (`getTec1gIoState`); export, `.hex` import, state files; the history context carries U9 and the
  ROM quarter so the partition names match the live machine's. `experimental` dropped.
- **Debugging a monitor-started program** (shared, all three trainers): the Run flow pressed GO and switched to debug
  mode after the keys, so a short program finished before its first breakpoint. The flows now run to the program's
  entry (`ReachExecPoint` at `"entry"`) and Debug starts it paused there. Found by the IDE check; the TEC-1 and the
  Southern Cross are unreleased, so this is part of their features, not a fix of its own.
- **Cross-core suites** run the 1G (MON-1B on keypad NMI, so CI needs no MON3): debug recording, debug-loop
  equivalence, export contract, journal replay, hardware specs, profile layouts, history.
- **ROM annotations (D12)**: DIAGs' sidecar ships (`tec1g-diags.rom.dis`, kind `tec1g-monitor`, origin C000h, level
  0: entry points, the menu's handlers, tables, data); MON3's is written (157 labels, all 63 API calls) but staged in
  `dev/ai/rom-annotations/staged/`, because the sidecar tooling reads the ROM beside each shipped sidecar and MON3 is
  not shipped. Shipping it needs the index to take a page CRC from the sidecar (`tec1g-authoring-guide.md`).
- **Docs**: `guides/machines/tec-1g`, `reference/z80-assembler/tec-1g`, the machine-types entry; the doc-shots recipe
  `tec1g` (staging only: the guide has no pictures, as the TEC-1's); `dev/ai/tec-1g.md`; the AGENTS.md section;
  `dev/scripts/tec1g-ide-check.cjs` (debugging from source, the Serial Terminal, MON3's banner when MON3 is there).
- Not done here: TinyBasic over the terminal (needs a download the author has not approved); a book example run on
  both machines from one project (the book's examples are not in this repository).

### Milestone (g), the card interface and the GPIO RTC (2026-12-19)
- **The interface (§3.9)**: `tec1g-cards.c` includes each card's file from `cards/` and calls its hooks while its bit
  in `tec1gCardsFitted` is set (`tec1gSetCards`, at power-on from the configuration): `read` (claims a port), `write`,
  RESET, and a frame-end hook. The IDE's port read reaches the cards too, so card reads have no side effects. The
  TypeScript table (`src/emu/machines/tec1g/cards/tec1gCards.ts`) gives the menu (**Machine › Cards**), the config key
  and the port map's entries. The test card (a register at F8h, read back inverted) proves the hooks.
- **The GPIO RTC** (`cards/card-rtc.c`, `MC_TEC1G_CARD_RTC`): the DS1302 on FCh, from its datasheet and the card's
  schematic (RP §13.1): command bytes, single and burst transfers, write protect, CH, 12/24 hours, leap years, the
  read copy at CE rise and the time write at CE fall. It is set from the host's clock at power-on (journaled); its RAM
  survives RESET and is carried to the next instance in the app session. Proved by `test/tec1g-hw/cards.test.ts`: the
  bit-level protocol, MON3's detection and PRAM checksum at the cold start, DIAGs' GPIO RTC Test, and the journal
  replay suite driving FCh. `stateSize` in the descriptor is not needed: the card state lives in the core's image.

### Milestone (g), the GPIO SD card (2026-12-19)
- **The card** (`cards/card-sd.c`, `MC_TEC1G_CARD_SD`): the shared SPI-mode SD card of the Next and the DivMMC,
  behind a shim that turns MON3's bit-banged SPI on FDh into bytes (RP §13.2). Its sectors come from a host image
  (**Machine › Cards › Select SD Card Image…**, `MEDIA_TEC1G_SD_CARD`, card 3 of the main process's sector API), as
  frame commands the controller answers; written sectors go to the reverse-debugging undo log as the DivMMC's do.
- **The trainer layer** gained one hook, `hostRequestPending()` (no-op by default): the debug loop's `enter` and
  `afterStep` end the loop while a device waits for the host. The TEC-1 and Southern Cross suites pass unchanged.
- **The card's size is asked for before the CPU runs** (at power-on and every hard reset), because MON3 probes the
  card at its cold start; the DivMMC's lazy size read would have made an empty slot look like a card.
- Proved by `test/tec1g-hw/sd-card.test.ts`: MON3's SPI routine against the card (init, CMD8, ACMD41, OCR, a CMD24
  write and a CMD17 read through the host), MON3's cold-start detection with and without an image, and MON3's
  Catalog loading an Intel HEX file from a FAT32 image Klive's own formatter made, under the debugger too.
  `dev/scripts/tec1g-ide-check.cjs` proves the app's path (the controller's frame command, the main process's card 3,
  the image file): with MON3, the cold start finds the card in a blank image and Catalog reaches "MBR Illegal",
  which only a sector 0 read from the file reaches. Media come from the session's settings, not the project file.
- Not done: the later cards of §3.9's list (RGB 8x8, GLCD, PATA, TMS9918, SoundTalker, the memory card, the
  cartridge), each its own plan section as §3.9 says.

(Later milestones are added below.)
