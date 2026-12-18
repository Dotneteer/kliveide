# TEC-1 test harness

Runs the real TEC-1 (the WASM core, `src/emu/machines/tec1/wasm/`) with a real monitor ROM from a vitest
test. No mocks: tests drive it only through memory, ports, registers, the keypad and the two output latches,
and read the monitor's display buffer.

```ts
import { createTec1Session } from "../harness/tec1";

const s = await createTec1Session({ model: "tec1", monitor: "mon1" }); // powered on: RAM zero, PC 0000h
s.bootToPrompt(); // runs to the monitor's key loop (MON-1: GETKEY, 0131h)
s.runFrames(20);
expect(s.displayText()).toBe("0800 00"); // the address 0800h and its byte
```

- `createTec1Session({ model, monitor, clock, expansionRam, monSelect, config })` builds the core once per
  test process (`../coreBuild.ts`), when it is older than its sources. The model defaults to the TEC-1D with
  MON-1B/MON-2 in a 2732; `monSelect: false` boots MON-2.
- Running, debugging, memory and the keypad come from the trainers' shared session
  (`../trainer/trainerSession.ts`, also the Southern Cross's): `runFrames(n)`, `runUntil(predicate)`,
  `runTo(address)`, `step(n)`, `attachDebugSupport()`, `debug(action)`, `breakpoint(address)`, `peek`, `poke`,
  `keyDown`, `keyUp`, `press(code)`, `indicators()`, `speakerEdges()`, `ioLog()`.
- TEC-1: `digitLatch`, `segmentLatch`, `keys` (port 0, no side effects), `keyLoop`, `bootToPrompt()`,
  `keysIn("AD 0 9 0 0 GO")`, `mon1DisplayBuffer()` and `displayText()` (MON-1's buffer at 0FF1h-0FF6h,
  decoded through `TEC1_FONT`).

Hardware tests live in `test/tec1-hw/` (`probe.ts` runs hand-assembled code to its final `JR $`); they run a
core, so `build/e2e-tests.ts` lists them in the `e2e-cores` tier.
