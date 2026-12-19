import type { Tec1TestSession } from "../harness/tec1";

/**
 * Runs a hand-assembled probe: the bytes go to `at` (RAM), PC is set there, and the CPU runs until it reaches
 * the probe's final `JR $` (18 FE), which the probe must end with. Returns the session.
 */
export function runProbe(s: Tec1TestSession, code: number[], at = 0x0900, maxInstructions = 10_000): Tec1TestSession {
  const end = at + code.length - 2;
  if (code[code.length - 2] !== 0x18 || code[code.length - 1] !== 0xfe) throw new Error("A probe ends with JR $");
  s.poke(at, code);
  s.machine.pc = at;
  for (let i = 0; i < maxInstructions; i++) {
    if (s.machine.pc === end) return s;
    s.step();
  }
  throw new Error(`The probe did not reach its JR $ at ${end.toString(16)}h (PC ${s.machine.pc.toString(16)}h)`);
}
