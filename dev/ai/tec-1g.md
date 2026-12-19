# TEC-1G - decisions, rules, as-built notes and open questions

The plan is `dev/plans/TEC1G_PLAN.md` (milestones 0 and a-f implemented 2026-12-19; its §13 records each milestone as
built). The research pack is `dev/research/tec-1g/README.md` (RP): every hardware number Klive uses is cited there,
from the 1G repository at commit f67f3ca5 (the schematic v1.22, the MON3 and DIAGs sources, the manuals). The core's
model is `src/emu/machines/tec1g/wasm/README.md`; the front-panel framework is `dev/ai/front-panel-machines.md`; the
machine shares the trainer layer with the TEC-1 and the Southern Cross (`dev/ai/tec-1.md`). Read those before changing
the machine. **Do not add a hardware fact without a citation in RP.**

## The machine

The TEC-1G (Mark Jelic and the TEC-1 group, 2020s): the TEC-1's descendant with a Z80 at 4 MHz (FAST) or on the
TEC-1's RC speed control (SLOW), 32K of RAM (U8) plus an expansion socket (U9, 8000h-BFFFh), a ROM socket (U7, 2K to
64K, a 16K quarter in the C000h-FFFFh window picked by SW3/SW4), a system latch (port FFh: /SHADOW, PROTECT, EXPAND,
CAPS), the TEC-1's two display latches and 74C923 hex keypad, a 20x4 HD44780 LCD (ports 04h/84h), a matrix keyboard
(port FEh, rows on A8-A15), a joystick on the matrix's A11 row, the disco LEDs and the STATUS LED bar, and a
bit-banged FTDI serial line (TX port 01h bit 6, RX port 03h bit 7). JP1 sends the keypad, HALT or nothing to NMI.

Machine id `tec1g`, one model `tec1g`, assembler model `TEC1G` (`SpectrumModelTypes` 13, default origin 4000h).

## ROMs and monitors

| Choice (`MC_TEC1G_ROM`) | Chip | Notes |
|---|---|---|
| `mon3diags` (default, D10) | 32K: MON3 low, DIAGs high | MON3 is **the user's file** (`MC_TEC1G_MON3_FILE`, **Machine › Load MON3 ROM...**); without it the chip holds DIAGs alone and the Ports panel says so (`emu.tec1g.noMon3`) |
| `mon3diagsmon1b` | 64K: MON3, DIAGs, MON-1B, blank | the repository's 48K image, padded |
| `diags` | 16K | DIAGs 1.1 (Craig Hart, GPL-3.0), shipped (`tec1g-diags.rom`) |
| `mon1b`, `mon1`, `mon1a`, `mon2`, `mon1b2` | 2K/4K | the TEC-1's shipped monitors; they need JP1 on Keypad |
| `file` | 2K-64K | the user's chip (`MC_TEC1G_ROM_FILE`) |

MON3 v1.6 (Brian Chiha) stays a user file until Q2 is answered (the origin and licence of its disassembler). The
chips are composed by `composeTec1gChip` (`Tec1gRoms.ts`). Run's recipe for MON3 (`src/common/tec1g/monitors.ts`):
wait at the main loop C229h, write CEL (0886h), press AD, GO. MON3's data entry opens in data mode: a second AD
selects the address. GO is still held when a program starts: a program that waits for a key waits for its release
first (the project template does).

## Decisions (D1-D16, as the plan recommended; the author accepted them)

- **D1 provenance.** Klive's own code from RP. No other 1G emulator read for design. The LCD's glyphs come from the
  kit's own HD44780 A00 table (LCD_Cheat_Sheet.pdf p3, `dev/scripts/hd44780-font-from-table.cjs`).
- **D2 ROMs** as above; the TEC-1's images are reused, not copied. BMON and JMON stay user files.
- **D3 ids**, **D4** a separate core on the trainer layer, not a fifth TEC-1 model.
- **D5 clock**: FAST 4 MHz by default; SLOW is the TEC-1's RC settings (500 kHz preselected, Q5); **Machine › Clock**,
  `clock:<Hz>`, switched at the next frame boundary. Serial and LCD timing follow the clock: slow-clock serial is
  garbage, as on the board.
- **D6** a frame of about 20 ms, a whole number of T-states. **D7** 2K page tables over 64K; writes under the shadow
  are lost (Q3). **D8** a device-returning port decoder (A0-A7); the open-bus quirks are modelled (Q6).
- **D9** SW3/SW4 (**Machine › ROM Switches**) take effect at the next RESET, the Ports panel shows both the current
  and the pending positions; JP1 (**Machine › NMI Jumper**) at once.
- **D10 default**: the MON3 + DIAGs chip, SW3 on MON3, JP1 open, CONFIG all off, U9 empty, FAST.
- **D11 LCD**: the shared `common/wasm/hd44780.c`, busy flag in T-states from the datasheet, A00 font. Q8 (A00 or
  A02, and the times) is open; no menu offers A02, as nothing shows the kit uses it.
- **D12 keyboards**: the hex pad as the TEC-1's; the matrix with **CONFIG K as the arbiter** of the PC keyboard
  (`routePcKey`: joystick if plugged in and the key has one, else the matrix if K is on, else the hex pad; a release
  goes where its press went); the joystick on the numeric keypad, off by default. **ROM annotations** for MON3 and
  DIAGs are written from scratch under rule D4 at level 1 (`dev/ai/rom-annotations/tec1g-authoring-guide.md`):
  importing from the GPL sources would make the sidecars GPL. DIAGs' sidecar ships (`src/public/roms/tec1g-diags.rom.dis`); MON3's is
  staged in `dev/ai/rom-annotations/staged/` until the tooling can index a sidecar whose ROM is not shipped.
- **D13 Run** through the monitor; Inject without starting; Intel HEX export. **D15 placement**
  (`src/common/tec1g/codePlacement.ts`, shared by Run, Export and the `.hex` import): under MON3 4000h-7FFFh and
  1000h-3FFFh; 0000h-0FFFh and C000h-FFFFh refused; 8000h-BFFFh only with U9 RAM. The TEC-1 monitors: their rules.
- **D14 serial**: `common/wasm/trainer/bitbang-serial.c` (TX decoded at each bit's centre in T-states, RX generated
  8-N-2 from a schedule), the machine-neutral Serial Terminal document, serial event rows in the I/O log. The baud has
  one home, **Machine › Serial** (`MC_TEC1G_SERIAL_BAUD`); the terminal shows it. **Machine › Serial › Loopback Plug**
  wires TX to RX for DIAGs' loopback test.
- **D16 cards**: compiled in, selected by the configuration, one hook set; milestone (g).

## Rules and traps

- **TX is the digit latch's bit 6**, so after RESET the line is **low** (a break) until software raises it
  (`bbsTxForce(0)` in the latch reset). A sender must raise the line before its first start bit; MON3 does. A
  decoder that assumed an idle line at reset missed DIAGs' first loopback edge.
- **Nothing a debugger reads may move the serial schedule**: reading RX through the line (`bbsRxLevel`) starts a
  queued byte. The Ports panel, the history context and the IDE's port read (`tec1gReadPort`) use
  `tec1gPeekSystemInput`; the journal replay suite catches a new one.
- **The history context** (16 bytes): the two latches, port 00h, the system latch, port 03h, the LCD's address
  counter, U9's content and the ROM's quarter in use, so `tec1gPartitionFor` names the same partition the live
  machine's `getPartition` does (the shared history suite proves it).
- **One free-running T-state clock** (`tec1gMonoTacts`) times the LCD and the serial line: the host may set
  `cpu.tacts`.
- **The LCD's DDRAM rows**: 80h, C0h, 94h, D4h; 27h is the last cell of the third displayed row.
- **The Show the Display Latches** setting is the TEC-1's (`SETTING_EMU_TEC1_LATCH_VIEW`), shared: the latches are
  the same.
- **Cards (D16)** are C files under `wasm/tec1g/cards/`, included by `tec1g-cards.c` and gated by `tec1gCardsFitted`
  (`tec1gSetCards`, set at power-on from the configuration); the TypeScript table is
  `src/emu/machines/tec1g/cards/tec1gCards.ts` (menu, config key, port-map entries). A port no onboard device answers
  reaches the fitted cards in turn. **A card's read must change nothing**: the IDE's port read reaches it too. A card
  with time keeps it from `tec1gMonoTacts`, never from the host's clock, so replays match.
- **The GPIO RTC** (DS1302 on FCh, RP §13.1) is set from the host's time at power-on (`RtcPoke`, journaled) with WP
  set; its 31 bytes of RAM are carried to the next machine instance in the app session (`rtcBatteryRam`), so MON3's
  PRAM checksum holds across a configuration change; a fresh RAM fails it and MON3 resets the clock to 2000-01-01.
  DIAGs adds 2023 to the year register, MON3 2000: Klive follows MON3.
- **The GPIO SD card** (FDh, RP §13.2) is the shared SPI-mode card (`zx-spectrum-sd.c`, the Next's and the DivMMC's)
  behind a bit-to-byte shim (`cards/card-sd.c`); a byte of all ones is a read unless the card takes a data block. A
  sector stops the frame and the in-core debug loop (`tec1gCardsHostWaiting`, `Z80_DEBUG_LOOP_STOP`); the machine's
  frame command (`cards/tec1gSdCard.ts`) is answered by the controller from the image in **Machine › Cards**
  (`MEDIA_TEC1G_SD_CARD`, card `SD_CARD_TEC1G` = 3). **The card's size must be known before MON3's cold start**: it is
  read at power-on (`configureCore`) and asked again at every `hardReset` (a `tec1g-sd-info` frame command; nothing
  runs until it is answered). The harness answers from an in-memory image (`sdImage`, `memorySdImage`, `serveSd`).
  The trainer layer's `hostRequestPending()` is the hook (a no-op for the TEC-1 and the Southern Cross).
- **Under MON3, wait for the key loop** (`bootToPrompt`) before pressing keys: a key pressed while it still starts
  up is lost.
- **Cross-core suites run the 1G with MON-1B on keypad NMI** (shipped), so CI needs no MON3. Tests that need MON3 skip
  without `.local/tec1g/mon3.rom` or `TEC1G_MON3`.

## Testing

- The harness `test/harness/tec1g/` (`createTec1gSession`, `lcdText`, `litText`, `keysIn`, `serialSend`,
  `serialDrain`, `serialText`, `panelPng`); hardware tests in `test/tec1g-hw/`. **`diags.test.ts` is the integration
  test**: DIAGs boots through checkpoints 0, 2, 3, 5, 6, 7, 9 and every self-test, sizes the RAM for SHADOW, PROTECT and
  U9 as its readme says, passes the loopback with the plug and fails without, computes 100 digits of pi, and runs the
  hex pad test. It needs no MON3. `cards.test.ts` proves the card hooks with the test card (F8h) and drives the
  DS1302 bit by bit as MON3 does; it also runs DIAGs' GPIO RTC Test and, with MON3, its cold-start detection.
  `sd-card.test.ts` drives the SD card with MON3's own SPI routine (init, CMD24, CMD17) and, with MON3, loads a HEX
  file from a FAT32 image made by Klive's formatter through Drive Access › Catalog, also under the debugger.
- `dev/scripts/tec1g-ide-check.cjs` checks the running IDE.

## Open questions

Q2 (MON3's licence: ship it?), Q3 (writes under the shadow), Q4 (8K/16K chips' jumper nets), Q5 (the slow clock),
Q6 (the open-bus latch loads), Q7 (the disco LEDs' base), Q8 (the LCD's ROM and times), Q9 (the joystick aliasing),
Q11 (card ports), Q12 (the debounce), Q16 (the DS1302's unused clock addresses), Q17 (the SD card's open inputs). One message to Mark Jelic (copying Brian Chiha for Q2) and one post to the
TEC-1 group would settle most of them. **Ask the project author before sending anything.**
