import { beforeEach, describe, expect, it } from "vitest";

import { BareM6502, FLAG, type M6502Variant } from "../harness/m6502/bare";

/*
 * What Harte's single-instruction tests do not cover (`dev/plans/commodore/CPU_6502_CORE.md` §4, test 3):
 * interrupt timing, RDY, SO, JAM, RESET, the processor port and the SHx/RDY interaction. Each case is
 * written from the research pack (`dev/research/commodore/CPU_6502_FAMILY.md`, cited as CPU §n).
 */

const PROGRAM = 0x0200;
const IRQ_HANDLER = 0x0300;
const NMI_HANDLER = 0x0400;
const RESET_HANDLER = 0x0500;
const NOP = 0xea;

function machine(variant: M6502Variant = "nmos"): BareM6502 {
  const m = new BareM6502(variant);
  m.ram[0xfffa] = NMI_HANDLER & 0xff;
  m.ram[0xfffb] = NMI_HANDLER >> 8;
  m.ram[0xfffc] = RESET_HANDLER & 0xff;
  m.ram[0xfffd] = RESET_HANDLER >> 8;
  m.ram[0xfffe] = IRQ_HANDLER & 0xff;
  m.ram[0xffff] = IRQ_HANDLER >> 8;
  // --- Handlers are NOP slides
  m.ram.fill(NOP, IRQ_HANDLER, IRQ_HANDLER + 0x80);
  m.ram.fill(NOP, NMI_HANDLER, NMI_HANDLER + 0x80);
  m.ram.fill(NOP, RESET_HANDLER, RESET_HANDLER + 0x80);
  return m;
}

function start(m: BareM6502, code: number[], p = FLAG.U, s = 0xff): void {
  m.ram.fill(NOP, PROGRAM, PROGRAM + 0x40);
  m.load(PROGRAM, code);
  m.setState({ pc: PROGRAM, a: 0, x: 0, y: 0, s, p });
}

/** The return address an interrupt pushed (the stack was at $01FF) */
function pushedReturn(m: BareM6502): number {
  return m.ram[0x01fe] | (m.ram[0x01ff] << 8);
}

describe("IRQ timing (CPU §3.3)", () => {
  let m: BareM6502;
  beforeEach(() => {
    m = machine();
  });

  it("an IRQ asserted by an instruction's second-to-last cycle is taken after it", () => {
    start(m, [NOP, NOP, NOP]);
    m.irq = true;
    m.run(2 + 7);
    expect(m.registers.pc).toBe(IRQ_HANDLER);
    expect(pushedReturn(m).toString(16)).toBe("201");
    expect(m.ram[0x01fd] & FLAG.B).toBe(0);
  });

  it("an IRQ asserted only in the last cycle waits for the next instruction", () => {
    start(m, [NOP, NOP, NOP]);
    m.run(1);
    m.irq = true;
    m.run(1 + 2 + 7);
    expect(m.registers.pc).toBe(IRQ_HANDLER);
    expect(pushedReturn(m).toString(16)).toBe("202");
  });

  it("CLI lets one more instruction run before a pending IRQ", () => {
    start(m, [0x58, NOP, NOP], FLAG.U | FLAG.I);
    m.irq = true;
    m.run(2 + 2 + 7);
    expect(m.registers.pc).toBe(IRQ_HANDLER);
    expect(pushedReturn(m).toString(16)).toBe("202");
  });

  it("an IRQ pending at SEI is still taken right after SEI", () => {
    start(m, [0x78, NOP]);
    m.irq = true;
    m.run(2 + 7);
    expect(m.registers.pc).toBe(IRQ_HANDLER);
    expect(pushedReturn(m).toString(16)).toBe("201");
  });

  it("a taken branch that stays in its page does not poll in its last cycle", () => {
    // --- BNE +0 (taken, same page), then NOPs; the IRQ rises in the branch's second cycle
    start(m, [0xd0, 0x00, NOP, NOP]);
    m.run(1);
    m.irq = true;
    m.run(2 + 2 + 7);
    expect(m.registers.pc).toBe(IRQ_HANDLER);
    expect(pushedReturn(m).toString(16)).toBe("203");
  });

  it("the first handler instruction runs before the next interrupt", () => {
    start(m, [NOP, NOP]);
    m.irq = true;
    m.nmi = true;
    m.run(2 + 7); // --- the NMI wins
    expect(m.registers.pc).toBe(NMI_HANDLER);
    expect(m.step()).toBe(2); // --- one handler NOP, then the IRQ (I is set: none)
    expect(m.registers.pc).toBe(NMI_HANDLER + 1);
  });
});

describe("NMI (CPU §3.1, §3.4)", () => {
  it("is edge-triggered: a held line causes one NMI", () => {
    const m = machine();
    start(m, [NOP, NOP, NOP]);
    m.nmi = true;
    m.run(60);
    expect(m.registers.s).toBe(0xff - 3);
    m.nmi = false;
    m.run(2);
    m.nmi = true;
    m.run(20);
    expect(m.registers.s).toBe(0xff - 6);
  });

  it("an edge in a same-page taken branch's last cycle is not lost: it follows the next instruction", () => {
    // --- BNE +0 (taken, same page), then NOPs; the NMI rises in the branch's third cycle, which does
    // --- not poll. A level would be sampled again, an edge never is (the C64's CIA2 in VICE's dd0drw)
    const m = machine();
    start(m, [0xd0, 0x00, NOP, NOP]);
    m.run(2);
    m.nmi = true;
    m.run(1 + 2 + 7);
    expect(m.registers.pc).toBe(NMI_HANDLER);
    expect(pushedReturn(m).toString(16)).toBe("203");
  });

  it("hijacks a BRK in its first four cycles; the pushed P keeps B", () => {
    const m = machine();
    start(m, [0x00, 0x00]);
    m.run(2);
    m.nmi = true;
    m.run(5);
    expect(m.registers.pc).toBe(NMI_HANDLER);
    expect(m.ram[0x01fd] & FLAG.B).toBe(FLAG.B);
    expect(pushedReturn(m).toString(16)).toBe("202");
  });

  it("does not exist on the 7501 (CPU §1.7)", () => {
    const m = machine("m7501");
    start(m, [NOP, NOP, NOP]);
    m.nmi = true;
    m.run(10);
    expect(m.registers.s).toBe(0xff);
  });
});

describe("RDY (CPU §4.1)", () => {
  it("holds reads, not writes; the held read repeats", () => {
    const m = machine();
    // --- JSR $0300: cycles 4 and 5 are writes, 6 is a read
    start(m, [0x20, 0x00, 0x03]);
    m.run(3);
    m.rdy = true;
    m.startLog();
    m.run(4);
    const log = m.log;
    expect(log.map((cycle) => cycle.read)).toEqual([false, false, true, true]);
    expect(log[2].held && log[3].held).toBe(true);
    expect(log[2].address).toBe(log[3].address);
    m.rdy = false;
    m.run(1);
    expect(m.atFetch).toBe(true);
    expect(m.pendingAddress).toBe(0x0300);
  });
});

describe("SO (CPU §4.4)", () => {
  it("sets V on a falling edge only", () => {
    const m = machine();
    start(m, [NOP, NOP, 0xb8, NOP, NOP]);
    m.so = true;
    m.run(2);
    expect(m.registers.p & FLAG.V).toBe(FLAG.V);
    m.step(); // --- the second NOP
    m.step(); // --- CLV
    m.run(4);
    expect(m.registers.p & FLAG.V).toBe(0);
  });
});

describe("JAM and RESET (CPU §3.2, §6.5)", () => {
  it("a JAM survives IRQ and NMI; RESET releases it", () => {
    const m = machine();
    start(m, [0x02]);
    m.irq = true;
    m.nmi = true;
    m.run(100);
    expect(m.jammed).toBe(true);
    expect(m.registers.pc).toBe(PROGRAM + 1);
    m.irq = false;
    m.nmi = false;
    m.reset();
    m.run(7);
    expect(m.jammed).toBe(false);
    expect(m.registers.pc).toBe(RESET_HANDLER);
  });

  it("the reset sequence writes nothing, drops S by 3 and reads $FFFC/$FFFD", () => {
    const m = machine();
    m.reset();
    m.startLog();
    m.run(7);
    const log = m.log;
    expect(log.every((cycle) => cycle.read)).toBe(true);
    expect(log.slice(5).map((cycle) => cycle.address)).toEqual([0xfffc, 0xfffd]);
    expect(m.registers.s).toBe(0xfd);
    expect(m.registers.p & FLAG.I).toBe(FLAG.I);
    expect(m.registers.pc).toBe(RESET_HANDLER);
  });
});

describe("The processor port (CPU §1.3-§1.7)", () => {
  // --- LDA #$C0; STA $00; STA $01; LDA #0; STA $00; LDA $01; JMP *
  const CHARGE = [0xa9, 0xc0, 0x85, 0x00, 0x85, 0x01, 0xa9, 0x00, 0x85, 0x00, 0xa5, 0x01, 0x4c, 0x0c, 0x02];

  it("6510: inputs read the pins; writes also reach the RAM underneath", () => {
    const m = machine("m6510");
    m.portIn = 0x17;
    start(m, CHARGE);
    for (let i = 0; i < 6; i++) m.step();
    expect(m.registers.a & 0x3f).toBe(0x17);
    expect(m.ram[0x0001]).toBe(0xc0);
    expect(m.portDdr).toBe(0);
  });

  it("6510: floating bits 6/7 hold their charge, then fade after 350,000 cycles", () => {
    const m = machine("m6510");
    start(m, CHARGE);
    for (let i = 0; i < 6; i++) m.step();
    expect(m.registers.a & 0xc0).toBe(0xc0);
    m.run(360_000);
    m.setState({ ...m.registers, pc: 0x020a });
    m.step();
    expect(m.registers.a & 0xc0).toBe(0);
  });

  it("7501: P5 has no latch and reads 0", () => {
    const m = machine("m7501");
    // --- LDA #$FF; STA $00; STA $01; LDA $00; TAX; LDA $01
    start(m, [0xa9, 0xff, 0x85, 0x00, 0x85, 0x01, 0xa5, 0x00, 0xaa, 0xa5, 0x01]);
    for (let i = 0; i < 6; i++) m.step();
    expect(m.registers.x).toBe(0xdf);
    expect(m.registers.a).toBe(0xdf);
  });
});

describe("Unstable opcodes (CPU §6.3, §6.4)", () => {
  it("SHX stores X & (H+1), or X alone when RDY held the cycle before the write", () => {
    const stable = machine();
    stable.load(PROGRAM, [0x9e, 0x00, 0x12]);
    stable.setState({ pc: PROGRAM, a: 0, x: 0xff, y: 0, s: 0xff, p: FLAG.U });
    stable.run(5);
    expect(stable.ram[0x1200]).toBe(0x13);

    const dma = machine();
    dma.load(PROGRAM, [0x9e, 0x00, 0x12]);
    dma.setState({ pc: PROGRAM, a: 0, x: 0xff, y: 0, s: 0xff, p: FLAG.U });
    dma.run(3);
    dma.rdy = true;
    dma.run(1);
    dma.rdy = false;
    dma.run(2);
    expect(dma.ram[0x1200]).toBe(0xff);
  });

  it("ANE and LXA use the configured constants", () => {
    const m = machine();
    m.setMagic(0xef, 0xee);
    start(m, [0x8b, 0xff]);
    m.setState({ pc: PROGRAM, a: 0, x: 0xff, y: 0, s: 0xff, p: FLAG.U });
    m.step();
    expect(m.registers.a).toBe(0xef);
  });
});
