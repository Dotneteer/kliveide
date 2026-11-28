import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { BareM6502 } from "../harness/m6502/bare";

/*
 * Klaus Dormann's 6502 functional test (GPL-3, never committed; `dev/plans/commodore/CPU_6502_CORE.md`
 * §4, test 2): every documented instruction and addressing mode, the flags and decimal mode. The
 * binary (assembled with decimal tests on) loads at $0000, starts at $0400 and loops at $3469 when every
 * test passed; any other self-loop is a failure trap (its listing names the test). Fetched into
 * `.local/commodore/dormann/` by `npm run cbm-tests:fetch -- dormann`; skipped without it.
 */

const BINARY = join(__dirname, "../../.local/commodore/dormann/6502_functional_test.bin");

describe.skipIf(!existsSync(BINARY))("Dormann's 6502 functional test", () => {
  it("reaches the success trap at $3469", () => {
    const machine = new BareM6502("nmos");
    machine.load(0, readFileSync(BINARY));
    machine.setState({ pc: 0x0400, a: 0, x: 0, y: 0, s: 0xff, p: 0x24 });
    expect(machine.runToTrap(200_000_000)).toBe(true);
    expect(machine.registers.pc.toString(16)).toBe("3469");
  });
});
