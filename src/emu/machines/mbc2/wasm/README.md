# The Z80-MBC2 WASM core

One C translation unit, `mbc2/mbc2.c`, with the shared Z80 (`src/emu/z80/wasm/`) and the shared light model
(`common/wasm/indicators.c`). The hardware facts and their sources are `dev/research/z80-mbc2/README.md` (RP); the design
and its decisions (D1-D13) are `dev/plans/Z80_MBC2_PLAN.md`. Do not add a hardware fact without a citation there.

Build: `npm run build:mbc2-wasm`. Size: `npm run check:mbc2-wasm-size`. Tests: `test/mbc2-hw/` on `test/harness/mbc2/`.

**State: milestone (f).** The board boots a program, Klive's Intel HEX loader, its menu or a system on the SD card, with
interrupts, the disks, the clock module, the port expander and its printer port.

## The parts

| File | What |
|---|---|
| `mbc2.c` | The clock and the 20 ms frame, the shared Z80 and its hooks, resets, history, profile |
| `mbc2-memory.c` | Four 32K banks: 8000h-FFFFh is always physical bank 1, 0000h-7FFFh the OS bank SETBANK chose |
| `mbc2-ios.c` | IOS's two ports, its operations, the interrupts, SYSFLAGS, the service time, the USER LED and key |
| `mbc2-disk.c` | The SD card: the disk operations, Petit FatFs's behaviour, and the requests to the host |
| `mbc2-options.c` | The clock module, the port expander, the printer port and what it printed |
| `mbc2-serial.c` | The serial line, byte by byte, with IOS's two buffers |
| `mbc2-boot.c` | IOS's boot: the menu, the kept settings, the program it loads, the Z80 held in reset meanwhile |
| `mbc2-iload.kz80.asm` | Klive's Intel HEX loader; `mbc2-iload.h` is its image, made by `test/mbc2-hw/iload.test.ts` |
| `common/wasm/serial-host.h`, `.c` | The host's half of the line (the terminal's typing, the paced queue), shared with the RC2014 |
| `common/wasm/vt-terminal.c` | The terminal: grid, cursor, VT100 sequences, picture. Shared: prefix macros, no machine in it |
| `mbc2-lights.c` | HALT, IO_OP, IOS, USER and SD as lights |

## What to know before changing it

- **IOS is a device, not a microcontroller.** An I/O cycle calls the operation at once and adds its service time to the
  clock while the CPU waits.
- **The service time is assumed** (30 us, `MBC2_US_*`): no source gives one. Replace it when a board is measured, and
  say so in the research pack. It is in microseconds, so it doubles in T-states at 8 MHz.
- **The serial line keeps real time.** A character's length follows the clock and the clock multiplier. Its countdowns
  move only with the CPU's clock, so the IDE's reads never shift them.
- **SERIAL TX can wait.** With the buffer full, the Z80 is held until a character leaves. That can end a frame inside an
  instruction; `mbc2ExecuteFrame` turns bus capture on for it.
- **The paced line is Klive's default** (D9): the line waits while IOS's receive buffer is full. `flow: none` is the
  board's behaviour, which loses the character.
- **The clock and the speed apply at RESET**, as IOS reads its EEPROM there.
- **Held in reset**, nothing executes but time and the line go on, in steps of 16 T-states. Each step counts in the history
  (`mbc2HistoryHeld`, one repeating record, as HALT has), since a replay finds an input by its position. PC stays 0000h, so
  breakpoints do not count then. The first step after a RESET releases the Z80 at the earliest: a run to 0000h stops there.
- **One /INT line, two causes.** The acknowledge and every SERIAL RX read release it, whatever raised it. The Systick's
  time runs also while it is off, so it can come at once when it is turned on.
- **The card is the host's, and the Z80 never runs without its answer.** An `OUT` (or the boot) leaves a request
  (`GetHostRequest`), which stops the frame, the debugger's loop and stepping. The host answers with `HostAnswer`, and
  the sector or program in the buffer (`SectorBufferPtr`, `BootImagePtr`). Both are journaled, so a replay finds the
  answer and asks nobody. The host names files by number (`src/common/mbc2/cardFiles.ts`), never by a path.
- **IOS's disk errors have their moments**: a failed SELDISK is forgotten at the next SELTRACK or SELSECT, and a failed read
  shows at the first `IN`, not at the STORE. `test/mbc2-hw/disk.test.ts` pins each; read RP §6.4 first.
- **Nobody types in step with the board**: a character that finds the line idle starts within the next 20 ms
  (`mbc2RxGap`, part of the state). At a fixed moment of the frame it keeps meeting the Systick, which kills Fuzix.
- **The boot never waits.** It is a state machine (`mbc2BootStep`) that queues its text and runs while the Z80 is held, so
  the terminal and the lights go on. The menu's words are Klive's own (D1).
- **The host is told, not asked, about settings changed in the menu**: it compares the core's with its configuration
  after each frame (`takeConfigChanges`).
- **The clock module** gets the time from the host at a RESET, through the journal, then counts frames.
- **The terminal draws on request.** `TerminalRender` paints the whole grid into volatile pixels; nothing in the machine
  reads them back. Colours are volatile too: a host setting must never reach what a replay compares.
- **The font** is `common/wasm/vt-font.txt`; after a change run `node dev/scripts/build-vt-font.cjs`, look at the sample
  (`MBC2_SHOTS_PNG=<dir> npm test -- test/mbc2-hw/terminal.test.ts`), and only then update the hashes.
- **Operations not implemented yet** take their bytes and do nothing, or read 00h. SELTRACK, WRITESECT, DATETIME and
  READSECT keep the stored opcode; every other operation leaves "none" (FFh) behind.
- The operation numbers are also in `src/common/mbc2/iosOperations.ts`; `test/mbc2-hw/ios.test.ts` runs every entry
  against the core.
