import { describe, expect, it } from "vitest";

import { describeMbc2Context, mbc2PartitionFor } from "@common/history/contexts/mbc2Context";

import { describeHistoryCore, history } from "./historyCoreSuite";
import { mbc2Driver } from "./drivers";

/*
 * The Z80-MBC2's execution history (`dev/plans/Z80_MBC2_PLAN.md`): the shared suite, and the machine's own context -
 * the operation IOS holds, the OS bank and the interrupts.
 */

describeHistoryCore("the Z80-MBC2", {
  machineId: "mbc2",
  create: () => mbc2Driver(),
  codeBase: 0x9000,
  // --- IOS raises none until a program asks for them, and the shared suite's does not
  interrupts: false,
  // --- Calls a routine in OS banks 1 and 0
  pagingProgram: (base) => `
  .org ${base}
Start:
  ld c,1
  call Select
  ld (1000h),a
  ld a,0c9h
  ld (1001h),a
  call 1001h
  ld c,0
  call Select
  ld a,0c9h
  ld (1001h),a
  call 1001h
  jr Start
Select:
  ld a,0dh
  out (1),a
  ld a,c
  out (0),a
  ret
`,
  pagingSteps: 60
});

describe("execution history on the Z80-MBC2", () => {
  it("records IOS's operation and the OS bank in the context", async () => {
    const d = await mbc2Driver();
    // --- LD A,0Dh / OUT (1),A / LD A,2 / OUT (0),A / LD A,83h / OUT (1),A / JR $
    d.poke(0x9000, [0x3e, 0x0d, 0xd3, 0x01, 0x3e, 0x02, 0xd3, 0x00, 0x3e, 0x83, 0xd3, 0x01, 0x18, 0xfe]);
    d.machine.pc = 0x9000;
    d.machine.setHistoryEnabled(true);
    d.step(8);
    const records = history(d);
    expect(describeMbc2Context(records[2].context)).toBe("IOS=SETBANK BANK=0");
    const [last] = records.slice(-1);
    expect(describeMbc2Context(last.context)).toBe("IOS=SYSFLAGS BANK=2");
    expect([mbc2PartitionFor(last.context, 0x1000), mbc2PartitionFor(last.context, 0x9000)]).toEqual([2, 3]);
  });

  it("records the interrupts: which are on, and the line", async () => {
    const d = await mbc2Driver();
    // --- DI / LD A,0Eh / OUT (1),A / LD A,1 / OUT (0),A / JR $
    d.poke(0x9000, [0xf3, 0x3e, 0x0e, 0xd3, 0x01, 0x3e, 0x01, 0xd3, 0x00, 0x18, 0xfe]);
    d.machine.pc = 0x9000;
    d.machine.setHistoryEnabled(true);
    d.step(6);
    expect(describeMbc2Context(history(d).at(-1)!.context)).toBe("IOS=- BANK=0 IRQ=R");
    // --- With 2, the Systick: its period has long passed, so it comes at once
    d.poke(0x9006, [2]);
    d.machine.pc = 0x9000;
    d.step(8);
    expect(describeMbc2Context(history(d).at(-1)!.context)).toBe("IOS=- BANK=0 IRQ=T INT");
  });

  it("records the disk operation: the disk, the sector and the error", async () => {
    const d = await mbc2Driver();
    // --- LD A,9 / OUT (1),A / LD A,3 / OUT (0),A / LD A,0Bh / OUT (1),A / LD A,7 / OUT (0),A /
    // --- LD A,86h / OUT (1),A / JR $
    d.poke(0x9000, [0x3e, 9, 0xd3, 1, 0x3e, 3, 0xd3, 0, 0x3e, 0x0b, 0xd3, 1, 0x3e, 7, 0xd3, 0, 0x3e, 0x86, 0xd3, 1, 0x18, 0xfe]);
    d.machine.pc = 0x9000;
    d.machine.setHistoryEnabled(true);
    d.step(12);
    const contexts = history(d).map((r) => describeMbc2Context(r.context));
    expect(contexts[2]).toMatch(/^IOS=SELDISK BANK=0 DISK=/);
    expect(contexts.at(-1)).toMatch(/^IOS=READSECT BANK=0 DISK=\S+:0\/7$/);
    // --- Sector 40 is past a track's 32: the error stays for the transfer
    d.poke(0x900d, [40]);
    d.machine.pc = 0x9000;
    d.step(12);
    expect(describeMbc2Context(history(d).at(-1)!.context)).toMatch(/^IOS=READSECT .* ERR=18$/);
  });
});
