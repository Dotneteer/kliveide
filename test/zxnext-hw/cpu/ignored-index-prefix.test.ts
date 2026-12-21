import { expect, it } from "vitest";

import { createSession, forEachProfile } from "../../harness/zxnext";

/*
 * A DD or FD prefix before an ED instruction on the Next's T80N: no effect but its own M1 cycle, as on
 * a Zilog Z80.
 *
 * Hardware: `dev/vendor/next-fpga/<version>/src/cpu/`, t80n.vhd ~510-530 (3.02.04: t80n/ and
 * t80n-complete/ alike): the M1 after a DD/FD sets XY_State, and the M1 after an ED clears it and
 * selects the ED table, so the instruction uses HL; an interrupt is taken only with `Prefix = "00"`
 * (~1745-1752).
 */
forEachProfile(undefined, (profile) => {
  it("an ED instruction behind a DD or FD runs as if the prefix were not there, 4 T-states longer", async () => {
    const s = await createSession({ profile });
    await s.loadCode(`
        .org $8000
        .defb $dd,$ed,$44          ; neg
        .defb $fd,$ed,$44          ; neg
        .defb $dd,$fd,$ed,$44      ; neg
        .defb $dd,$ed,$52          ; sbc hl,de
        .defb $fd,$ed,$23          ; swapnib (Z80N)
Done:   jr Done
    `);
    s.setNextReg(0x07, 0x00);
    s.setRegisters({ a: 0x01, f: 0x00, bc: 0x0203, de: 0x1111, hl: 0x4445, ix: 0x5555, iy: 0x6666 });
    const steps = [];
    for (let i = 0; i < 5; i++) {
      const [tacts, before] = [s.tacts, s.registers().r];
      s.step(1);
      const r = s.registers();
      steps.push([r.pc, r.a, r.hl, s.tacts - tacts, (r.r - before) & 0x7f]);
    }
    expect(steps).toEqual([
      [0x8003, 0xff, 0x4445, 12, 3],
      [0x8006, 0x01, 0x4445, 12, 3],
      [0x800a, 0xff, 0x4445, 16, 4],
      // --- The last NEG left the carry set: $4445 - $1111 - 1
      [0x800d, 0xff, 0x3333, 19, 3],
      [0x8010, 0xff, 0x3333, 12, 3]
    ]);
    const r = s.registers();
    expect([r.bc, r.de, r.ix, r.iy]).toEqual([0x0203, 0x1111, 0x5555, 0x6666]);
  });
});
