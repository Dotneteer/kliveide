import { describe, expect, it } from "vitest";

import { decodeIoLog, ioDeviceOf, ioValueMeaning } from "@common/ioLog/ioLog";
import { MBC2_PORT_MAP } from "@common/mbc2/portMap";
import { mbc2PartitionFor } from "@common/history/contexts/mbc2Context";
import { createMbc2Session, Mbc2MemoryCard, patternDisk } from "../harness/mbc2";

/*
 * The IDE's view of the Z80-MBC2 (`dev/plans/Z80_MBC2_PLAN.md` §3.7, §6): the banks as partitions, the operations behind the
 * two ports in the I/O log and in port breakpoints, and what the IOS and CPU panels show.
 */

/** In the common bank: selects each OS bank in turn, forever, and calls 1000h, where every bank has a RET */
const SWITCHER = `
  .org 0
  jp Start
  .org 8000h
Start:
  ld sp,0f000h
  ld b,3
Fill:
  ld a,b
  dec a
  call Bank
  ld a,0c9h
  ld (1000h),a
  djnz Fill
Loop:
  xor a
  call Visit
  ld a,1
  call Visit
  ld a,2
  call Visit
  jr Loop
Visit:
  call Bank
  jp 1000h
Bank:
  ld c,a
  ld a,0dh
  out (1),a
  ld a,c
  out (0),a
  ret
`;

describe("Z80-MBC2 banks in the debugger", () => {
  it("names each slot's bank, and reads each bank's own memory", async () => {
    const s = await createMbc2Session();
    expect(s.machine.getCurrentPartitionLabels()).toEqual(["0", "0", "0", "0", "C", "C", "C", "C"]);
    expect([s.machine.parsePartitionLabel("c"), s.machine.parsePartitionLabel("2"), s.machine.parsePartitionLabel("3")]).toEqual([3, 2, undefined]);
    await s.bootSource(SWITCHER);
    s.runFrames(5);
    expect([0, 1, 2].map((bank) => s.machine.getMemoryPartition(bank)[0x1000])).toEqual([0xc9, 0xc9, 0xc9]);
    expect(s.machine.getMemoryPartition(3)[0]).toBe(0x31);
  });

  it("a breakpoint in bank 1 stops only there", async () => {
    const s = await createMbc2Session();
    await s.bootSource(SWITCHER);
    s.attachDebugSupport().addBreakpoint({ address: 0x1000, exec: true, partition: 1 });
    for (let i = 0; i < 4; i++) {
      expect(s.debug("continue")).toBe(0x1000);
      expect(s.machine.getSelectedRamBank()).toBe(1);
      s.step();
    }
    // --- Without a bank, the three take turns
    const all = await createMbc2Session();
    await all.bootSource(SWITCHER);
    all.attachDebugSupport().addBreakpoint({ address: 0x1000, exec: true });
    const banks = [0, 1, 2, 3].map(() => {
      all.debug("continue");
      const bank = all.machine.getSelectedRamBank();
      all.step();
      return bank;
    });
    expect(banks).toEqual([0, 1, 2, 0]);
  });

  it("the history's context tells an address's bank", () => {
    const context = new Uint8Array(16);
    context[1] = 2;
    expect([mbc2PartitionFor(context, 0x7fff), mbc2PartitionFor(context, 0x8000)]).toEqual([2, 3]);
  });
});

describe("Z80-MBC2 operations in the debugger", () => {
  const DISK_PROGRAM = `
  .org 0
Start:
  ld a,87h
  out (1),a
  in a,(0)
  ld a,9
  out (1),a
  xor a
  out (0),a
  ld a,0ah
  out (1),a
  ld a,1
  out (0),a
  xor a
  out (0),a
  ld a,0bh
  out (1),a
  ld a,3
  out (0),a
  ld a,86h
  out (1),a
  ld hl,9000h
  ld bc,0
  inir
  inir
  ld a,83h
  out (1),a
  in a,(0)
  ld a,1
  out (1),a
  ld a,'E'
  out (0),a
  jr $
`;

  const rowsOf = async (eachByte: boolean, disk = patternDisk(64)) => {
    const s = await createMbc2Session({ card: new Mbc2MemoryCard({ "DS0N00.DSK": disk }) });
    s.machine.setIoLogRecording(true);
    s.machine.setIoLogEachByte(eachByte);
    await s.bootSource(DISK_PROGRAM);
    s.runFrames(5);
    return decodeIoLog(s.ioLog());
  };

  it("the I/O log names each access by its operation, and a sector is one row", async () => {
    const rows = await rowsOf(false);
    const shown = rows.map((r) => {
      const info = ioDeviceOf(MBC2_PORT_MAP, r);
      return r.event === "block" ? `${info?.name} block ${r.value}:${r.port}` : `${info?.name} ${ioValueMeaning(info, r.value) || r.value}`;
    });
    expect(shown).toEqual([
      "STORE SDMOUNT", "SDMOUNT no error",
      "STORE SELDISK", "SELDISK 0",
      "STORE SELTRACK", "SELTRACK 1", "SELTRACK 0",
      "STORE SELSECT", "SELSECT 3",
      "STORE READSECT", "READSECT block 0:35",
      "STORE SYSFLAGS", "SYSFLAGS 0",
      "STORE SERIAL TX", "SERIAL TX 'E'"
    ]);
  });

  it("logs each byte of a sector when asked, and an error in place of the sector", async () => {
    const each = (await rowsOf(true)).filter((r) => r.device === 0x86);
    expect([each.length, each[0].event, each[0].value]).toEqual([512, undefined, 35]);
    // --- A disk without track 1: the read meets the end of the file
    const failed = (await rowsOf(false, patternDisk(16))).filter((r) => r.device === 0x86);
    expect(failed.map((r) => [r.event, r.blockError, r.port])).toEqual([["block", true, 19]]);
  });

  it("a breakpoint on an operation is a port breakpoint on 01h with its number", async () => {
    const s = await createMbc2Session({ card: new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(64) }) });
    await s.bootSource(DISK_PROGRAM);
    s.attachDebugSupport().addBreakpoint({ address: 0x01, ioWrite: true, condition: "VAL == $0B" });
    s.debug("continue");
    expect(s.machine.getMbc2IosState().operation).toEqual({ code: 0x0b, name: "SELSECT" });
  });

  it("the IOS panel's state: the operation, the disk and the reset", async () => {
    const s = await createMbc2Session({ card: new Mbc2MemoryCard({ "DS0N00.DSK": patternDisk(64) }), rtc: new Date(2026, 11, 22, 10, 30, 0) });
    s.runFrames(2);
    // --- No boot mode: IOS shows its menu and holds the Z80
    expect([s.machine.getMbc2IosState().held, (s.machine.getCpuState() as { inReset?: boolean }).inReset]).toEqual([true, true]);
    await s.bootSource(DISK_PROGRAM);
    s.runFrames(5);
    const state = s.machine.getMbc2IosState();
    expect(state).toMatchObject({
      held: false, operation: undefined, bank: 0, cardMounted: true, track: 1, sector: 3, diskError: 0,
      disk: { name: "DS0N00.DSK", size: 64 * 512 }, baud: 115200, tickPeriod: 100, gpio: undefined
    });
    expect(state.rtc).toBeGreaterThan(0);
    expect((s.machine.getCpuState() as { inReset?: boolean }).inReset).toBeUndefined();
  });
});
