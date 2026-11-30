import { describe, expect, it } from "vitest";

import { BareM6502, FLAG } from "../harness/m6502/bare";

/*
 * The access profile on a 6502 (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §7 step 7c): the shared
 * `z80-profile.c` with the 6502's PC, SP, interrupt depth and bus hooks, on the bare machine. The flags
 * (E executed, C code, R read, W written, S self-modified, X in an interrupt service), the instruction
 * count, and the call tracker's calls and interrupts.
 */

const PF = { E: 0x01, C: 0x02, R: 0x04, W: 0x08, S: 0x10, X: 0x20 } as const;
const NOP = 0xea;

function profiled(code: number[], p = FLAG.U | FLAG.I) {
  const m = new BareM6502("nmos");
  m.ram.fill(NOP, 0x0300, 0x0340);
  m.ram[0x0303] = 0x40; // --- RTI at the end of the IRQ handler
  m.ram[0xfffe] = 0x00;
  m.ram[0xffff] = 0x03;
  m.load(0x0200, code);
  m.setState({ pc: 0x0200, a: 0, x: 0, y: 0, s: 0xff, p });
  m.x.z80ProfileSetEnabled(1, 1);
  m.x.z80ProfileSetCalls(1);
  const flags = () => new Uint8Array(m.x.memory.buffer, m.x.z80ProfileGetFlagsOffset(), 0x10000);
  const header = () => new DataView(m.x.memory.buffer, m.x.z80ProfileGetHeaderOffset(), 192);
  return { m, flags, header };
}

describe("The access profile on a 6502", () => {
  it("marks executed, code, read and written bytes", () => {
    // --- LDA $10; STA $11; INC $0205 (self-modifies the operand of the STA)
    const { m, flags, header } = profiled([0xa5, 0x10, 0x85, 0x11, 0xee, 0x03, 0x02]);
    for (let i = 0; i < 3; i++) m.step();
    m.run(1); // --- the next opcode fetch closes the INC
    const f = flags();
    expect(f[0x0200] & (PF.E | PF.C)).toBe(PF.E | PF.C);
    expect(f[0x0201] & (PF.E | PF.C)).toBe(PF.C);
    expect(f[0x0010] & PF.R).toBe(PF.R);
    expect(f[0x0011] & PF.W).toBe(PF.W);
    expect(f[0x0203] & (PF.C | PF.W | PF.S)).toBe(PF.C | PF.W | PF.S);
    // --- Instruction starts: the three, and the fetch that closed the INC
    expect(Number(header().getBigUint64(80, true))).toBe(4);
  });

  it("tracks JSR/RTS as calls and marks code run in an interrupt service", () => {
    // --- $0200: JSR $0210; NOP; NOP    $0210: RTS
    const { m, flags, header } = profiled([0x20, 0x10, 0x02, NOP, NOP], FLAG.U);
    m.load(0x0210, [0x60]);
    m.step(); // --- JSR
    m.step(); // --- RTS
    m.irq = true;
    m.run(2 + 7); // --- NOP, then the IRQ
    m.irq = false;
    for (let i = 0; i < 5; i++) m.step(); // --- the handler's NOPs and RTI
    const h = header();
    expect(Number(h.getBigUint64(152, true))).toBe(1); // --- calls
    expect(Number(h.getBigUint64(160, true))).toBe(1); // --- interrupts
    expect(h.getUint32(148, true)).toBe(0); // --- every frame closed again
    expect(flags()[0x0300] & PF.X).toBe(PF.X);
    expect(flags()[0x0203] & PF.X).toBe(0);
  });

  it("does nothing while disabled", () => {
    const { m, flags } = profiled([0xa5, 0x10]);
    m.x.z80ProfileSetEnabled(0, 0);
    m.step();
    expect(flags()[0x0200]).toBe(0);
  });
});
