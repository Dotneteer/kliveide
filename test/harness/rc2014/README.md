# RC2014 test harness

Runs one real RC2014 - the WASM core - from a vitest test. It is driven only through what a real kit has: the chip in its
ROM socket, the serial line, the RESET button, memory, ports and registers. No mocks. Hardware tests go in
`test/rc2014-hw/`.

```ts
import { createRc2014Session, ECHO } from "../harness/rc2014";

const s = await (await createRc2014Session()).bootSource(ECHO);
s.type("Hi").waitForText("Hi");
```

- `createRc2014Session({ model, rom, bank, flow, rows, card, config })`: a powered-on machine. Without `rom` the socket is empty and the
  CPU reads FFh there; `rom: "scm"` is the monitor Klive ships.
- `waitForPrompt()`: runs until the monitor's `*`. `emptySocket()` takes the chip out.
- `card: memoryCard(sectors, image?)`: a Compact Flash card in memory; `card.written` has the sectors a program wrote.
- `bootFactoryChip`, `cpmCard`, `bootRomWbw`, `romWbwCard` (`software.ts`): the kits' own software from `.local/rc2014/`; a test asks
  `hasRc2014Roms`, `hasRc2014Cards` or `hasRomWbw` first and skips without it.
- `leds`, `buttons(value)`: the Digital I/O module's latch and its eight buttons.
- `bootRom(bytes)`, `bootSource(text)`: puts a chip into the socket and switches the machine on. A source starts at 0000h
  and fits 8K. `ECHO` and `ECHO_IM1` (`programs.ts`) are ready programs.
- `out(port, value)`, `in(port)`, `idle(tacts)`: single instructions of the CPU from the top of the RAM, to try a chip
  without a program. `machine.doReadPort` is the IDE's read, which changes nothing.
- `zedRam()`: pages RAM into a Zed, which `out` and `in` need. `uart(chip, register, value)`, `uartRead(chip, register)`: a 16C550.
- `now`: the host's time in milliseconds, for the clock module.
- `send(text | bytes)`, `text()`, `waitForText()`, `clearText()`: the terminal's side of the line.
  `sendNow(…)` starts the first character at once; `send` within 20 ms, as a person's key.
- `screenText()`, `screenshotPng()`, `type(text)`: the terminal, the machine's screen.
- `pressReset()`: the backplane's button.
- `runFrames`, `runUntil`, `runTo`, `step`, `debug`, `breakpoint`, `peek`, `poke`, `indicators`, `ioLog`: shared with the
  trainers and the Z80-MBC2 (`../z80board/boardSession.ts`).
- `s.rc2014`: the core's own functions, without their prefix, for what the session has no method for.

The type check: `npx tsc -p test/harness/rc2014/tsconfig.json`. The programs are the tests' own; the kits' software is never
committed or fetched in CI (`dev/plans/RC2014_PLAN.md`, D2).
