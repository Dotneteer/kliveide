# TEC-1G test harness

Runs the real TEC-1G (the WASM core, `src/emu/machines/tec1g/wasm/`) with its real ROMs from a vitest test. No mocks:
tests drive it only through memory, ports, registers, the keypad and the latches (`dev/plans/TEC1G_PLAN.md` §8).

```ts
import { createTec1gSession } from "../harness/tec1g";

const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" }); // powered on, the shadow at 0000h
s.bootToPrompt().runFrames(5); // the active monitor's key loop (`src/common/tec1g/monitors.ts`)
expect(s.litText()).toBe("08000.0.");
```

- `createTec1gSession({ rom, romA14, romA15, clock, nmi, u9, mon3, config })` builds the core once per test process
  (`../coreBuild.ts`). The ROM chip is one of `TEC1G_ROM_CHOICES` (`Tec1gRoms.ts`), `mon3diags` by default; JP1
  (`nmi`) is `none` by default, MON3's setting, and the TEC-1's monitors need `keypad`.
- **MON3 is the user's file** (plan D2): the harness loads `.local/tec1g/mon3.rom` (`npm run tec1g-roms:fetch`, a
  pinned, SHA-1-checked copy) or the file `TEC1G_MON3` names. `mon3: false` leaves it out, as a new user's machine
  does: the chip is then DIAGs alone. A test that needs MON3 skips itself when `tec1gMon3Path()` finds none.
- Running, debugging, memory and the keypad come from the trainers' shared session
  (`../trainer/trainerSession.ts`): `runFrames`, `runTo`, `step`, `debug`, `breakpoint`, `peek`, `poke`, `press`,
  `indicators()`, `speakerEdges()`, `ioLog()`.
- TEC-1G: `digitLatch`, `segmentLatch`, `systemLatch`, `readPort(port)` (no side effects), `tec1g` (the core's own
  exports: `DecodeDevice`, `SetFn`, `GetNmiCount`, ...), `keyLoop`, `bootToPrompt()`, `keysIn("AD 1 0 0 0 GO")`,
  `litText()` (what the six digits show), `lcdText()` (the LCD's four lines, codes outside ASCII as `<xx>`),
  `lcdState()`, `lcdStatus` (port 04h without side effects), `panelPng()` (what `klive run --screenshot` writes), and
  `probe(code, at)`, which runs hand-assembled code to its final `JR $`.

## Things to know

- The TEC-1's monitors drop a key now and then (see `../tec1/README.md`); a test typing many keys checks the beep.
- The I/O log's ring fills within a few frames of a monitor's display scan: read an event row in the frame it lands.

Hardware tests live in `test/tec1g-hw/` and are in the fast end-to-end tier (`build/e2e-tests.ts`).
