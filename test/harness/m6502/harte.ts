import { BareM6502 } from "./bare";

/*
 * Tom Harte's SingleStepTests 65x02 (`6502/v1`, MIT; https://github.com/SingleStepTests/65x02) on the
 * bare machine. A case is one instruction from a given state: the registers and the RAM it touches before
 * and after, and every bus cycle in between.
 */

export type HarteState = {
  pc: number;
  s: number;
  a: number;
  x: number;
  y: number;
  p: number;
  ram: [number, number][];
};

export type HarteCase = {
  name: string;
  initial: HarteState;
  final: HarteState;
  cycles: [number, number, "read" | "write"][];
};

/** Runs one case; returns the differences (empty when it passes) */
export function runHarteCase(machine: BareM6502, test: HarteCase): string[] {
  const { initial, final } = test;
  for (const [address, value] of initial.ram) machine.ram[address] = value;
  machine.setState(initial);
  machine.startLog();
  machine.run(test.cycles.length);
  const log = machine.log;
  machine.stopLog();

  const problems: string[] = [];
  const hex = (value: number, digits = 2) => value.toString(16).padStart(digits, "0");
  test.cycles.forEach(([address, value, kind], i) => {
    const got = log[i];
    if (!got || got.address !== address || got.value !== value || got.read !== (kind === "read")) {
      problems.push(
        `cycle ${i + 1}: expected ${kind} ${hex(address, 4)}=${hex(value)}, got ` +
          (got ? `${got.read ? "read" : "write"} ${hex(got.address, 4)}=${hex(got.value)}` : "nothing")
      );
    }
  });
  const registers = machine.registers;
  for (const name of ["pc", "s", "a", "x", "y", "p"] as const) {
    if (registers[name] !== final[name]) {
      problems.push(`${name}: expected ${hex(final[name], name === "pc" ? 4 : 2)}, got ${hex(registers[name], name === "pc" ? 4 : 2)}`);
    }
  }
  for (const [address, value] of final.ram) {
    if (machine.ram[address] !== value) problems.push(`ram ${hex(address, 4)}: expected ${hex(value)}, got ${hex(machine.ram[address])}`);
  }
  // --- Leave the RAM clean for the next case
  for (const [address] of initial.ram) machine.ram[address] = 0;
  for (const [address] of final.ram) machine.ram[address] = 0;
  return problems;
}
