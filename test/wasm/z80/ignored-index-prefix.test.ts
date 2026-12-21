import { describe, it, expect } from "vitest";
import { RunMode, Z80TestMachine } from "./test-z80";

/**
 * A DD or FD prefix before an ED instruction has no effect: ED cancels it, and the ED instruction
 * runs with HL, never with IX or IY. The ignored prefix costs its own M1 cycle (4 T-states, R + 1),
 * and no interrupt is accepted before the ED instruction ends.
 *
 * Sources: Sean Young, "The Undocumented Z80 Documented", 3.2 and 3.7; "If either DD or FD precedes
 * ED, the former will be ignored" (Z80undoc.txt).
 */
function run(code: number[], setup: (m: Z80TestMachine) => void = () => {}, mode = RunMode.OneInstruction) {
  const m = new Z80TestMachine(mode);
  m.initCode(code);
  m.cpu.a = 0x01;
  m.cpu.r = 0x00;
  m.cpu.bc = 0x0203;
  m.cpu.de = 0x1111;
  m.cpu.hl = 0x4444;
  m.cpu.ix = 0x5555;
  m.cpu.iy = 0x6666;
  setup(m);
  m.run();
  return m;
}

describe("Z80: DD/FD before an ED instruction is ignored", () => {
  const negs: { name: string; code: number[]; tacts: number; r: number }[] = [
    { name: "DD ED 44", code: [0xdd, 0xed, 0x44], tacts: 12, r: 3 },
    { name: "FD ED 44", code: [0xfd, 0xed, 0x44], tacts: 12, r: 3 },
    { name: "DD FD ED 44", code: [0xdd, 0xfd, 0xed, 0x44], tacts: 16, r: 4 }
  ];
  for (const c of negs) {
    it(`${c.name} is NEG`, () => {
      const { cpu } = run(c.code);

      expect(cpu.a).toBe(0xff);
      expect(cpu.bc).toBe(0x0203);
      expect(cpu.hl).toBe(0x4444);
      expect(cpu.isCFlagSet()).toBe(true);
      expect(cpu.isNFlagSet()).toBe(true);
      expect(cpu.pc).toBe(c.code.length);
      expect(cpu.tacts).toBe(c.tacts);
      expect(cpu.r).toBe(c.r);
    });
  }

  for (const [name, prefix] of [["DD", 0xdd], ["FD", 0xfd]] as const) {
    it(`${name} ED 52 is SBC HL,DE: IX and IY keep their values`, () => {
      const { cpu } = run([prefix, 0xed, 0x52], (m) => (m.cpu.f &= 0xfe));

      expect(cpu.hl).toBe(0x3333);
      expect(cpu.ix).toBe(0x5555);
      expect(cpu.iy).toBe(0x6666);
      expect(cpu.pc).toBe(0x0003);
      expect(cpu.tacts).toBe(19);
    });
  }

  it("DD ED B0 is LDIR with HL and DE; its repeated rounds restart at ED", () => {
    const m = run(
      [0xdd, 0xed, 0xb0],
      (t) => {
        t.cpu.bc = 0x0003;
        t.cpu.hl = 0x1001;
        t.cpu.de = 0x1000;
        [0xa5, 0xa6, 0xa7].forEach((b, i) => (t.memory[0x1001 + i] = b));
      },
      RunMode.UntilEnd
    );

    expect([0x1000, 0x1001, 0x1002].map((a) => m.memory[a])).toEqual([0xa5, 0xa6, 0xa7]);
    expect(m.cpu.bc).toBe(0x0000);
    expect(m.cpu.hl).toBe(0x1004);
    expect(m.cpu.de).toBe(0x1003);
    expect(m.cpu.ix).toBe(0x5555);
    expect(m.cpu.pc).toBe(0x0003);
    // --- 4 for the prefix, once; then LDIR's own 21 + 21 + 16
    expect(m.cpu.tacts).toBe(4 + 21 + 21 + 16);
    expect(m.cpu.r).toBe(1 + 3 * 2);
  });

  it("DD ED B0 leaves PC at the ED byte between rounds", () => {
    const { cpu } = run([0xdd, 0xed, 0xb0], (t) => {
      t.cpu.bc = 0x0002;
      t.cpu.hl = 0x1001;
      t.cpu.de = 0x1000;
    });

    expect(cpu.pc).toBe(0x0001);
    expect(cpu.tacts).toBe(25);
  });

  it("DD ED 00 does nothing", () => {
    const { cpu } = run([0xdd, 0xed, 0x00], (m) => (m.cpu.f = 0x00));

    expect(cpu.af).toBe(0x0100);
    expect(cpu.bc).toBe(0x0203);
    expect(cpu.de).toBe(0x1111);
    expect(cpu.hl).toBe(0x4444);
    expect(cpu.ix).toBe(0x5555);
    expect(cpu.pc).toBe(0x0003);
    expect(cpu.tacts).toBe(12);
    expect(cpu.r).toBe(3);
  });

  for (const signal of ["sigINT", "sigNMI"] as const) {
    it(`${signal} raised after the DD of DD ED 44 is accepted only after NEG`, () => {
      const m = new Z80TestMachine(RunMode.OneInstruction);
      m.initCode([0xdd, 0xed, 0x44]);
      const { cpu } = m;
      cpu.a = 0x01;
      cpu.bc = 0x0203;
      cpu.sp = 0x8000;
      cpu.iff1 = cpu.iff2 = true;
      cpu.interruptMode = 1;

      cpu.executeCpuCycle(); // --- DD
      cpu[signal] = true;
      cpu.executeCpuCycle(); // --- ED
      expect(cpu.pc).toBe(0x0002);
      expect(cpu.sp).toBe(0x8000);
      cpu.executeCpuCycle(); // --- 44
      expect(cpu.pc).toBe(0x0003);
      expect(cpu.sp).toBe(0x8000);
      expect(cpu.a).toBe(0xff);
      expect(cpu.bc).toBe(0x0203);

      cpu.executeCpuCycle(); // --- The acknowledge
      expect(cpu.sp).toBe(0x7ffe);
      expect(m.memory[0x7ffe] | (m.memory[0x7fff] << 8)).toBe(0x0003);
      expect(cpu.pc).toBe(signal === "sigINT" ? 0x0038 : 0x0066);
    });
  }
});

describe("Z80: the other DD/FD sequences are unchanged", () => {
  it("DD 7E d is LD A,(IX+d)", () => {
    const { cpu } = run([0xdd, 0x7e, 0x05], (m) => (m.memory[0x555a] = 0x9c));
    expect(cpu.a).toBe(0x9c);
    expect(cpu.pc).toBe(0x0003);
    expect(cpu.tacts).toBe(19);
    expect(cpu.r).toBe(2);
  });

  it("DD CB d C6 is SET 0,(IX+d)", () => {
    const m = run([0xdd, 0xcb, 0x05, 0xc6], (t) => (t.memory[0x555a] = 0x80));
    expect(m.memory[0x555a]).toBe(0x81);
    expect(m.cpu.pc).toBe(0x0004);
    expect(m.cpu.tacts).toBe(23);
    expect(m.cpu.r).toBe(2);
  });

  it("DD FD 23 is INC IY", () => {
    const { cpu } = run([0xdd, 0xfd, 0x23]);
    expect(cpu.iy).toBe(0x6667);
    expect(cpu.ix).toBe(0x5555);
    expect(cpu.hl).toBe(0x4444);
    expect(cpu.pc).toBe(0x0003);
    expect(cpu.tacts).toBe(14);
    expect(cpu.r).toBe(3);
  });

  it("DD 78 is LD A,B", () => {
    const { cpu } = run([0xdd, 0x78]);
    expect(cpu.a).toBe(0x02);
    expect(cpu.pc).toBe(0x0002);
    expect(cpu.tacts).toBe(8);
    expect(cpu.r).toBe(2);
  });
});
