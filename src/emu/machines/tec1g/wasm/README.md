# TEC-1G WASM Core

One C core runs the TEC-1G (`dev/plans/TEC1G_PLAN.md`, decision D4: machine `tec1g`, one model). It builds to
`dist/tec1g.wasm` (`dev/scripts/build-tec1g-wasm.cjs`, size gate `check-tec1g-wasm-size.cjs`) and is loaded by
`Tec1gWasmV2Loader.ts`; the TypeScript side is `../Tec1gWasmV2Machine.ts`, on the trainers' shared base
`../../trainer/TrainerWasmMachine.ts`. The core includes the shared Z80 (`src/emu/z80/wasm/z80.c`) through its `Z80_*`
hooks. Every C name is prefixed `tec1g`.

The hardware facts come from the research pack `dev/research/tec-1g/README.md` (RP §n), which cites the schematic,
MON3's source and the board's documents for each. The code is Klive's own (plan D1).

## Layout

- `tec1g/tec1g.c`: the translation unit: state, the `Z80_*` hook wiring, the NMI acknowledge and JP1, the frame loop,
  RESET and power-on, the exports, the shared debug loop, condition evaluator, history recorder (a 6-byte context),
  access profile and I/O log.
- `tec1g/tec1g-board.c`: the board's settings: the ROM chip's size and U9 (power-on, `tec1gSetBoard`), SW3/SW4
  (applied at RESET, `tec1gSetRomSwitches`), JP1, CONFIG, G.INPUT, the cartridge and the joystick (at once,
  `tec1gSetConfig`).
- `tec1g/tec1g-memory.c`: a 128K store (the chip at 00000h, 64K; the RAM at 10000h, 32K; U9 at 18000h, 32K) seen
  through 2K page tables rebuilt on every system-latch write: the shadow, PROTECT, EXPAND and the ROM window at C000h
  (RP §4).
- `tec1g/tec1g-ports.c`: U10 and U12's decode (`tec1gDecodePort`, the device numbers of `common/tec1g/portMap.ts`),
  ports 00h-03h and FFh, open-bus reads, and the calls to the LCD, matrix, serial and card hooks.
- `tec1g/tec1g-keypad.c`: the shared 74C923 (`../../common/wasm/trainer/mm74c923.c`); DA raises NMI only with JP1 on
  the keypad.
- `tec1g/tec1g-display.c`: the TEC-1's latch wiring (`../../common/wasm/trainer/tec1-family.h`) and 64 lights:
  digits 0-47, the disco LEDs 48-53, the bar 54-61, HALT 62, the speaker 63.
- `tec1g/tec1g-audio.c`: the speaker on port 01h bit 7.
- `tec1g/tec1g-matrix.c`: the matrix keyboard (8 row bytes; `IN` from FEh ANDs the rows whose line is low in A8-A15)
  and the joystick's column bits on row A11 while one is plugged in. Power-on lets go of every key.
- `tec1g/tec1g-serial.c`: the FTDI link on the shared bit-banged line (`../../common/wasm/trainer/bitbang-serial.c`):
  TX is digit-latch bit 6, decoded in T-states at the terminal's baud (a slow clock garbles, as on the board); RX is
  port 03h bit 7, generated 8-N-2 from the host's queue when the CPU reads it. Each byte is an I/O log event row
  (`Z80_IO_LOG_EVENT_SERIAL`, G4). `tec1gMonoTacts` is the free-running T-state clock the LCD and the line share.
  RESET clears the latch, so TX goes low (`bbsTxForce`). A loopback plug (`tec1gSerialSetLoopback`) makes RX follow TX,
  for DIAGs. Only the CPU's `IN` reads RX through the line; every other reader peeks (`tec1gPeekSystemInput`).
- `tec1g/tec1g-cards.c`: the expansion cards (plan §3.9, D16), compiled in and fitted by `tec1gSetCards` (a bit per
  card): the ports the board leaves to the connectors reach each fitted card; RESET reaches every card's latch.
  `cards/card-test.c` is the harness's register at F8h; `cards/card-rtc.c` is the GPIO RTC, a DS1302 on FCh driven
  edge by edge as the datasheet says (RP §13.1), its seconds counted from `tec1gMonoTacts`, its time and RAM kept
  through RESET. `tec1gRtcPoke` (journaled) and `tec1gRtcPeek` (pure) are the host's access. `cards/card-sd.c` is
  the GPIO SD card on FDh: the shared SPI-mode card (`../../zxSpectrum/wasm/common/zx-spectrum-sd.c`) behind a shim
  that turns SCK's edges into bytes; a sector request stops `tec1gExecuteFrame` and the debug loop
  (`tec1gCardsHostWaiting`) until the host answers (`tec1gSetSdReadResponse`, `tec1gSetSdWriteResponse`, journaled).
- `tec1g/tec1g-lcd.c`: the 20x4 LCD: the shared HD44780 (`../../common/wasm/hd44780.c`) on 04h/84h, and the exports
  the host reads the visible cells, CGRAM and flags through (`getCharacterLcdState`).

## Things to know

- **The device numbers are not the port numbers.** The system latch is port FFh, which is also the I/O log's "no
  device"; its device is 17 (`ioLog.ts`, G3). `test/tec1g-hw/decode.test.ts` pins the core's decoder to the map.
- **A7 is RS** for the LCD (04h/84h) and the GLCD (07h/87h), and ignored for the other U10 ports, which answer at
  80h-86h too; port breakpoints and the I/O log use the per-port masks.
- **The LCD keeps its own T-state clock** (`tec1gLcdClock`), advanced with every CPU step: the busy deadline must
  not hang on `cpu.tacts`, which the host may set. The board's RESET does not reach the LCD; only power-on resets
  it. A write while busy is executed and counted (`LcdGetWritesWhileBusy`); reads are never blocked (DIAGs needs
  20h from 84h one NOP after its init, RP §7.2).
- SW3 and SW4 take effect at RESET, as on the board (D9): the core keeps a pending pair and the applied pair.
