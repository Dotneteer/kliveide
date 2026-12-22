# Z80-MBC2 test harness

Runs one real Z80-MBC2 - the WASM core - from a vitest test. It is driven only through what a real board has: a program
IOS boots, the serial line, the two buttons, memory and registers. No mocks. Hardware tests go in `test/mbc2-hw/`.

```ts
import { createMbc2Session } from "../harness/mbc2";

const s = await createMbc2Session();
await s.bootSource(`
  .org 0
Loop:
  in a,(1)      ; SERIAL RX
  inc a
  jr z,Loop
  dec a
  ...
`);
s.send("Hi").waitForText("Hi");
```

- `createMbc2Session({ clock, baud, flow, rxBuffer, autoExec, terminal, bootMode, diskSet, rtc, gpio, card })`: a
  powered-on board. Without `bootMode`, IOS shows its menu and holds the Z80 in reset (`s.held`). `rtc` is a `Date`; no
  clock module without it.
- `boot(bytes, origin?, entry?)`, `bootSource(text)`: gives IOS a program and presses RESET.
- `send(text | bytes)`, `text()`, `waitForText()`, `clearText()`: the terminal's side of the line.
- `screenText()`, `cursor()`, `attribute(row, column)`, `screenshotPng()`: the terminal, the machine's screen.
  `type(text)`: the user typing on it.
- `card: new Mbc2MemoryCard({ "DS0N00.DSK": bytes })`: an SD card in memory; without it the slot is empty. `card.log`
  lists every request, `present`, `writeProtected` and `broken` are what can go wrong, `patternDisk(sectors)` makes a disk.
  The session answers the board at once; `machine.card.serve(store)` is the real path, for tests of late answers.
- `userKey(down)`, `pressReset()`: the board's buttons.
- `runFrames`, `runUntil`, `runTo`, `step`, `debug`, `breakpoint`, `peek`, `poke`, `indicators`, `ioLog`: shared with
  the trainers (`../z80board/boardSession.ts`).
- `s.mbc2`: the core's own functions, without their prefix, for what the session has no method for.

The type check: `npx tsc -p test/harness/mbc2/tsconfig.json`. The board has no ROM, and the
programs are the tests' own. Only `software.test.ts` runs the board's own card, and is skipped without it:
`npm run mbc2-sd:fetch` puts it in `.local/z80-mbc2/sd`. Never commit it or fetch it in CI.
