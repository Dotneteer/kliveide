import { describe, expect, it } from "vitest";

import { describeRc2014Context, rc2014PartitionFor } from "@common/history/contexts/rc2014Context";

import { describeHistoryCore, history } from "./historyCoreSuite";
import { historyOf } from "../../harness/historySupport";
import { rc2014ZedRamPartition, rc2014ZedRomPartition } from "@emu/machines/rc2014/rc2014Partitions";
import { createRc2014Session } from "../../harness/rc2014";
import { rc2014Driver } from "./drivers";

/*
 * The RC2014's execution history (`dev/plans/RC2014_PLAN.md`): the shared suite, and the machine's own context - the ROM
 * chip's bank, the page register and the serial chip.
 */

describeHistoryCore("the RC2014", {
  machineId: "rc2014",
  create: () => rc2014Driver(),
  codeBase: 0x9000,
  // --- The ROM program sets the 68B50 to interrupt nobody
  interrupts: false
});

describe("execution history on the RC2014", () => {
  it("records the bank and the serial chip in the context", async () => {
    const d = await rc2014Driver();
    // --- LD A,0B6h (both interrupts) / OUT (80h),A / LD A,56h (RTS high) / OUT (80h),A / JR $
    d.poke(0x9000, [0x3e, 0xb6, 0xd3, 0x80, 0x3e, 0x56, 0xd3, 0x80, 0x18, 0xfe]);
    d.machine.pc = 0x9000;
    d.machine.setHistoryEnabled(true);
    d.step(6);
    const contexts = history(d).map((r) => describeRc2014Context(r.context));
    expect(contexts[0]).toBe("ROM=0 ACIA CR=16h SR=02h RX=00h OUT=00h");
    expect(contexts).toContain("ROM=0 ACIA CR=B6h SR=82h RX=00h INT OUT=00h");
    expect(contexts.at(-1)).toBe("ROM=0 ACIA CR=56h SR=02h RX=00h RTS=1 OUT=00h");
    const [last] = history(d).slice(-1);
    expect([0, 0x3000, 0x9000].map((a) => rc2014PartitionFor(last.context, a))).toEqual([-1, undefined, 0]);
  });

  it("records the Zed's pages", async () => {
    // --- LD A,3Fh / OUT (7Bh),A / LD A,1 / OUT (7Ch),A / JR $
    const s = await createRc2014Session({ model: "zedpro", rom: [0x3e, 0x3f, 0xd3, 0x7b, 0x3e, 1, 0xd3, 0x7c, 0x18, 0xfe] });
    s.machine.setHistoryEnabled(true);
    s.step(4);
    const [first, last] = [0, -1].map((i) => historyOf(s.machine).at(i)!.context);
    expect(describeRc2014Context(first)).toMatch(/^PAGES=off SIO /);
    expect(describeRc2014Context(last)).toMatch(/^PAGES=(off|FFh,FFh,FFh,3Fh) SIO /);
    expect(rc2014PartitionFor(first, 0xc000)).toBe(rc2014ZedRomPartition(0));
    const paged = Uint8Array.from(last);
    paged[1] |= 0x80;
    expect([0, 0xc000].map((a) => rc2014PartitionFor(paged, a))).toEqual([undefined, rc2014ZedRamPartition(31)]);
  });

  it("records the 16C550s", async () => {
    const s = (await createRc2014Session({ model: "zedpro2" })).zedRam();
    s.uart(0, 4, 2);
    s.machine.setHistoryEnabled(true);
    s.uart(0, 2, 1).idle(12);
    expect(describeRc2014Context(historyOf(s.machine).at(-1)!.context)).toBe(
      "PAGES=20h,01h,22h,23h UART A=C1h/60h RX=00h B=01h/60h RTSB=1 OUT=00h"
    );
  });

  it("records the page register and both ports of the SIO", async () => {
    const s = await createRc2014Session({ model: "pro" });
    s.sio(0, 4, 0xc4).sio(0, 5, 0x6a);
    s.machine.setHistoryEnabled(true);
    s.out(0x38, 0).out(0x30, 0);
    const records = historyOf(s.machine).map((r) => r.context);
    const sio = "SIO A=6Ch/01h RX=00h B=6Ch/01h RTSB=1 OUT=00h";
    expect(new Set(records.map(describeRc2014Context))).toEqual(new Set([`ROM=0 PAGE=0 ${sio}`, `ROM=0 PAGE=1 ${sio}`]));
    const paged = records.find((c) => describeRc2014Context(c).includes("PAGE=1"))!;
    expect([0, 0x3000, 0x9000].map((a) => rc2014PartitionFor(paged, a))).toEqual([1, 1, 0]);
  });
});
