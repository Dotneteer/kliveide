# The RC2014 WASM core

One C translation unit, `rc2014/rc2014.c`, with the shared Z80 (`src/emu/z80/wasm/`) and shared chips (`common/wasm/`). The
hardware facts and their sources are `dev/research/rc2014/README.md` (RP); the design and its decisions (D1-D14) are
`dev/plans/RC2014_PLAN.md`. Do not add a hardware fact without a citation there.

Build: `npm run build:rc2014-wasm`. Size: `npm run check:rc2014-wasm-size`. Tests: `test/rc2014-hw/` on
`test/harness/rc2014/`; in the running IDE, `dev/scripts/rc2014-ide-check.cjs`.

The Classic II, the Mini II (also with its CP/M board) and the Pro run the Small Computer Monitor, a ROM of the user's, or the
project's program as their ROM; the Zeds run RomWBW, a file of the user's. The rules around the core are
`dev/ai/rc2014.md`.

## The parts

| File | What |
|---|---|
| `rc2014.c` | The clock and the 20 ms frame, the shared Z80 and its hooks, ports, resets, history, profile |
| `rc2014-config.c` | Which modules a model has, the port table, the I/O log's device numbers |
| `rc2014-memory.c` | The store (512K ROM, 512K RAM), its eight 8K pages, the ROM jumpers, the Pro's page register, the Zed's four page numbers |
| `rc2014-serial.c` | The serial chip, 68B50, SIO or one or two 16C550s, the terminal and the host on its line, port B, and /INT |
| `rc2014-sound.c` | The YM2149 module: its ports, its mix, the samples |
| `rc2014-lights.c` | HALT, CF and RAM, and the Digital I/O module's eight LEDs as lights; its latch and its buttons |
| `common/wasm/mc6850.c` | The 68B50, register by register. Shared: hooks, no machine in it |
| `common/wasm/z80-sio.c` | The SIO/2, asynchronous modes only. Shared: hooks, no machine in it |
| `common/wasm/uart16550.c` | Two 16C550s with FIFOs, time-out and autoflow. Shared: hooks, no machine in it |
| `common/wasm/ds1302.c` | The clock chip on its three wires. Shared |
| `common/wasm/sst39sf040.c` | The Zeds' flash chip and its commands. Shared: hooks, no machine in it |
| `common/wasm/cf-ide.c` | A Compact Flash card at its eight registers, a sector at a time. Shared: hooks, no machine in it |
| `common/wasm/serial-host.h`, `.c` | The host's half of the line, shared with the Z80-MBC2 |
| `common/wasm/vt-terminal.c` | The terminal, shared with the Z80-MBC2 |

## What to know before changing it

- **A model is a configuration.** `rc2014Configure` names the modules before power-on (`rc2014Profiles.ts`); the core never
  asks which model it is.
- **`rc2014Configure(memory, serial, digital, compactFlash, clock, sound)`**: a module that is not fitted answers no port.
- **RESET reaches the CPU, the page register, the SIO, the 16C550s, the clock module's latch and the YM2149.** The 68B50 has no reset pin (RP §3), so its settings, a waiting character and its interrupt
  survive RESET, and so does the terminal's picture. Power-on clears them.
- **The page register steps on reads too** (RP §5): `IN A,(38h)` takes the ROM out. The new page counts from the end of the
  I/O cycle, so `INI` stores through it. The IDE's own port read must not step it (`rc2014ReadPort`).
- **On the Zed `rc2014Page` means "paging is on"**, and four page numbers choose what each 16K window shows; off, all four show ROM
  page 0 (RP §6). The numbers survive RESET. No RAM is there until a program pages some in, so the harness's `out`, which runs
  from the RAM, needs that too.
- **A card access may stop the frame**: `rc2014CfGetHostRequest` names the sector to read or write, the host answers with
  `CfHostAnswer`, and only then does the next instruction run. An unknown command ends in ERR and ABRT.
- **The upper RAM is first in the store** (80000h), the lower 32K after it: partitions 0 and 1 (`rc2014Partitions.ts`).
- **The SIO's log rows carry the register**, not the port: the pointer decides what a control access reaches, so only the
  chip knows (`rc2014OutPort`; `portMap.ts` names them).
- **The CPU reads and writes the Zeds' ROM through the flash** (`rc2014CpuReadMemory`, `rc2014CpuWriteMemory`): during a command a read is the
  chip's status. The IDE's reads and writes go to the store.
- **Port B has the host at its end, no terminal**: `rc2014BSerial*`, the second instance of `serial-host.h`.
- **The clock is a setting of power-on**, and every frame is 20 ms, so a frame's T-states change with it.
- **Programs find the 68B50 by its master reset**: status 00h after 03h, TDRE after the next control byte.
- **A character lasts whole T-states**, 640 at /64 and 8N1, because one crystal clocks the CPU and the line.
- **The paced line is Klive's default**: it waits while the chip holds an unread character. `flow: none` is the kit's
  behaviour, which loses the new one. RTS is always obeyed.
- **A typed character starts at a varying moment** of the next 20 ms (`serial-host.c`); a test that counts T-states uses the
  harness's `sendNow`.
- **`serial-host.h` holds the state, `.c` the exports**: a core's statics lie in the order of their first use, and a saved
  state is an image of them.
- **The ROM the socket holds is TypeScript's choice** (`Rc2014WasmV2Machine.ts`): the shipped monitor, the user's file, or
  a program built for 0000h, which stays until another program runs, the ROM is changed or the machine is set up again. The
  core has only the store and the jumpers.
- **Run never needs a monitor's address.** It waits for the prompt on the line and types `G xxxx`; a bank is recognised as
  the monitor by its text (`isRc2014Monitor`), so a user's build works too.
- **ASSUMED**, and marked so in the sources: FFh where no memory or port answers (RP Q4); TDRE falls for one whole bit
  time on an idle line; the Zed's page numbers are FFh at power-on; an absent second drive reads status 00h (RP Q11); one busy time
  for every card command (RP Q5); the Zed Pro II's second UART at 88h (RP Q12).
