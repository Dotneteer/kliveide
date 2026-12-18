# Southern Cross test harness

Runs the real Southern Cross (the WASM core, `src/emu/machines/southernCross/wasm/`) with the real
monitor ROM (`sc-scm18.rom`) from a vitest test. No mocks: tests drive it only through memory, ports,
registers and the two output latches, and read the monitor's display buffer.

```ts
import { createScSession } from "../harness/southernCross";

const s = await createScSession(); // powered on: RAM zero, both latches clear, PC 0000h
s.runFrames(50);
expect(s.displayText()).toBe("200000"); // the monitor shows address 2000h and its byte
```

- `createScSession()` builds the core once per test process (`../coreBuild.ts`), when it is older
  than its sources.
- Running: `runFrames(n)`, `runUntil(predicate)`, `runTo(address)`, `step(n)`.
- Debugging: `attachDebugSupport()` gives the emulator's own breakpoint store.
- State: `peek`, `poke`, `segmentLatch`, `scanLatch`, `displayBuffer()` (DISBUF, leftmost first),
  `displayText()` (the buffer as hex digits).

Hardware tests live in `test/sc-hw/`; they run a core, so `build/e2e-tests.ts` lists them in the
`e2e-cores` tier.
