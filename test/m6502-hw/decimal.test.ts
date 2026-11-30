import { describe, expect, it } from "vitest";

import { BareM6502, FLAG } from "../harness/m6502/bare";

/*
 * Decimal mode on every input (`dev/plans/commodore/CPU_6502_CORE.md` §4, test 2): ADC and SBC in
 * decimal mode for every accumulator, operand and carry, against a reference written from Bruce Clark's
 * "Decimal Mode" tutorial (http://www.6502.org/tutorials/decimal_mode.html, Appendix A; CPU §5). This is
 * Klive's own check of the same ground Clark's public-domain test program covers: A and C, plus the
 * NMOS N, V and Z rules.
 */

type Result = { a: number; c: boolean; n: boolean; v: boolean; z: boolean };

/** ADC with D=1 on an NMOS 6502 (Clark's sequences 1 and 2) */
function adcReference(a: number, b: number, carry: number): Result {
  let lo = (a & 0x0f) + (b & 0x0f) + carry;
  if (lo >= 0x0a) lo = ((lo + 0x06) & 0x0f) + 0x10;
  let sum = (a & 0xf0) + (b & 0xf0) + lo;
  const signed = ((a & 0xf0) << 24 >> 24) + ((b & 0xf0) << 24 >> 24) + lo;
  const n = (sum & 0x80) !== 0;
  const v = signed < -128 || signed > 127;
  const z = ((a + b + carry) & 0xff) === 0;
  if (sum >= 0xa0) sum += 0x60;
  return { a: sum & 0xff, c: sum >= 0x100, n, v, z };
}

/** SBC with D=1 on an NMOS 6502 (Clark's sequence 3; flags from the binary subtraction) */
function sbcReference(a: number, b: number, carry: number): Result {
  const borrow = 1 - carry;
  const binary = a - b - borrow;
  let lo = (a & 0x0f) - (b & 0x0f) - borrow;
  if (lo < 0) lo = ((lo - 0x06) & 0x0f) - 0x10;
  let sum = (a & 0xf0) - (b & 0xf0) + lo;
  if (sum < 0) sum -= 0x60;
  return {
    a: sum & 0xff,
    c: binary >= 0,
    n: (binary & 0x80) !== 0,
    v: ((a ^ b) & (a ^ binary) & 0x80) !== 0,
    z: (binary & 0xff) === 0
  };
}

function runAll(opcode: number, reference: (a: number, b: number, c: number) => Result): string[] {
  const machine = new BareM6502("nmos");
  const failures: string[] = [];
  for (let carry = 0; carry < 2; carry++) {
    for (let a = 0; a < 256; a++) {
      for (let b = 0; b < 256; b++) {
        machine.ram[0x0200] = opcode;
        machine.ram[0x0201] = b;
        machine.setState({ pc: 0x0200, a, x: 0, y: 0, s: 0xff, p: FLAG.U | FLAG.D | carry });
        machine.run(2);
        const { a: gotA, p } = machine.registers;
        const want = reference(a, b, carry);
        const got = { a: gotA, c: !!(p & FLAG.C), n: !!(p & FLAG.N), v: !!(p & FLAG.V), z: !!(p & FLAG.Z) };
        if (JSON.stringify(got) !== JSON.stringify(want) && failures.length < 5) {
          failures.push(`A=${a} B=${b} C=${carry}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
        }
      }
    }
  }
  return failures;
}

describe("NMOS decimal mode, every input", () => {
  it("ADC #imm", () => {
    expect(runAll(0x69, adcReference)).toEqual([]);
  });

  it("SBC #imm", () => {
    expect(runAll(0xe9, sbcReference)).toEqual([]);
  });
});
