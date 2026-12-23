import { describe, expect, it } from "vitest";

import { createMbc2Session, type Mbc2TestSession } from "../harness/mbc2";
import { decodeIoLog } from "@common/ioLog/ioLog";
import { IOS_DEVICE_SERIAL_RX, IOS_DEVICE_STORE, IOS_NO_OPERATION, IOS_OPERATIONS } from "@common/mbc2/iosOperations";

/**
 * IOS's two ports and its serial operations (`dev/research/z80-mbc2/README.md` §5), the clock module and the port expander
 * (§11). The interrupts are in `irq.test.ts`; the disks in `disk.test.ts`.
 */

/** Runs `source` from 0000h to its final `jr $` */
async function run(source: string, s?: Mbc2TestSession): Promise<Mbc2TestSession> {
  const session = s ?? (await createMbc2Session());
  await session.bootSource(`  .org 0\n${source}\n  jr $\n`);
  return session.runFrames(2);
}

/** Stores an opcode and reads one byte into (address) */
const read = (opcode: number, address: number) => `  ld a,${opcode}\n  out (1),a\n  in a,(0)\n  ld (${address}),a`;

describe("Z80-MBC2: IOS's ports", () => {
  it("decodes A0 alone", async () => {
    // --- 7Fh is STORE and FEh is EXECUTE; the upper address byte does not count
    const s = await run("  ld bc,0ab7fh\n  ld a,0\n  out (c),a\n  ld bc,12feh\n  ld a,1\n  out (c),a");
    expect(s.mbc2.GetUserLed()).toBe(1);
  });

  it("forgets a one-byte operation once it ran", async () => {
    // --- The second OUT to port 0 has no operation, so the LED stays on
    const s = await run("  ld a,0\n  out (1),a\n  ld a,1\n  out (0),a\n  ld a,0\n  out (0),a");
    expect(s.mbc2.GetUserLed()).toBe(1);
    expect(s.mbc2.GetOpcode()).toBe(IOS_NO_OPERATION);
  });

  it("reads 00h without an operation", async () => {
    const s = await run("  in a,(0)\n  ld (4000h),a", (await createMbc2Session()).poke(0x4000, 0x55));
    expect(s.peek(0x4000)).toBe(0);
  });

  it("keeps the stored operation over a SERIAL RX", async () => {
    const s = await run("  ld a,0\n  out (1),a\n  in a,(1)\n  ld a,1\n  out (0),a");
    expect(s.mbc2.GetUserLed()).toBe(1);
  });

  it("keeps the operations of the table that move more than one byte, and only those", async () => {
    const s = (await createMbc2Session({ rtc: new Date(2026, 0, 1) })).boot([0x18, 0xfe]);
    for (const op of IOS_OPERATIONS) {
      s.boot(
        op.direction === "write"
          ? [0x3e, op.code, 0xd3, 0x01, 0x3e, 0x00, 0xd3, 0x00, 0x18, 0xfe]
          : [0x3e, op.code, 0xd3, 0x01, 0xdb, 0x00, 0x18, 0xfe]
      ).runFrames(2); // --- SDMOUNT waits for the card once
      expect(s.mbc2.GetOpcode(), op.name).toBe(op.bytes > 1 ? op.code : IOS_NO_OPERATION);
      expect(s.mbc2.GetByteCount(), op.name).toBe(1);
    }
  });
});

describe("Z80-MBC2: the lights and the USER key", () => {
  it("lights the USER LED from bit 0", async () => {
    const s = await run("  ld a,0\n  out (1),a\n  ld a,0feh\n  out (0),a");
    expect(s.mbc2.GetUserLed()).toBe(0);
    await run("  ld a,0\n  out (1),a\n  ld a,0ffh\n  out (0),a", s);
    expect(s.mbc2.GetUserLed()).toBe(1);
    expect(s.indicators("latch")[3]).toBeGreaterThan(0);
    s.pressReset();
    expect(s.mbc2.GetUserLed()).toBe(0);
  });

  it("reads the USER key as 1 while it is pressed", async () => {
    const s = await run(read(0x80, 0x4000));
    expect(s.peek(0x4000)).toBe(0);
    // --- Pressed after the RESET: held through it, USER opens IOS's menu
    await s.bootSource(`  .org 0\n  nop\n${read(0x80, 0x4000)}\n  jr 0\n`);
    s.userKey(true).runFrames(1);
    expect(s.peek(0x4000)).toBe(1);
  });
});

describe("Z80-MBC2: SYSFLAGS", () => {
  it("shows Autoexec, a waiting character, an empty SERIAL RX and the warm boot message", async () => {
    const plain = await run(read(0x83, 0x4000));
    expect(plain.peek(0x4000)).toBe(0x00);

    const auto = await run(read(0x83, 0x4000), await createMbc2Session({ autoExec: true }));
    expect(auto.peek(0x4000)).toBe(0x01);

    const empty = await run(`  in a,(1)\n${read(0x83, 0x4000)}`);
    expect(empty.peek(0x4000)).toBe(0x08);

    const warm = await run(`  ld a,10h\n  out (1),a\n  ld a,1\n  out (0),a\n${read(0x83, 0x4000)}`);
    expect(warm.peek(0x4000)).toBe(0x10);

    const waiting = await createMbc2Session();
    await waiting.bootSource(`  .org 0\nLoop:\n${read(0x83, 0x4000)}\n  jr Loop\n`);
    waiting.runFrames(1).send("A").runFrames(2);
    expect(waiting.peek(0x4000)).toBe(0x04);
  });
});

describe("Z80-MBC2: the clock module", () => {
  /** Reads DATETIME `n` times to 4000h, all from one stored opcode */
  const readClock = (n: number) => `  ld a,84h\n  out (1),a\n  ld hl,4000h\n  ld b,${n}\nNext:\n  in a,(0)\n  ld (hl),a\n  inc hl\n  djnz Next`;
  const bytes = (s: Mbc2TestSession, n: number) => Array.from({ length: n }, (_, i) => s.peek(0x4000 + i));

  it("gives seven bytes, then 00h, and says in SYSFLAGS that it is there", async () => {
    const s = await run(readClock(9), await createMbc2Session({ rtc: new Date(2026, 11, 22, 21, 34, 56) }));
    expect(bytes(s, 9)).toEqual([56, 34, 21, 22, 12, 26, 25, 0, 0]);
    expect(s.mbc2.GetSysFlags() & 0x02).toBe(0x02);
  });

  it.each([
    [new Date(2000, 0, 1, 0, 0, 0), [0, 0, 0, 1, 1, 0]],
    [new Date(2024, 1, 29, 23, 59, 59), [59, 59, 23, 29, 2, 24]],
    [new Date(2025, 2, 1, 12, 0, 1), [1, 0, 12, 1, 3, 25]],
    [new Date(2099, 11, 31, 7, 8, 9), [9, 8, 7, 31, 12, 99]]
  ])("knows the calendar: %s", async (rtc, expected) => {
    expect(bytes(await run(readClock(6), await createMbc2Session({ rtc })), 6)).toEqual(expected);
  });

  it("moves on with machine time, over the end of a year", async () => {
    const s = await createMbc2Session({ rtc: new Date(2026, 11, 31, 23, 59, 58), clock: 8_000_000 });
    await s.bootSource(`  .org 0\nLoop:\n${readClock(7)}\n  jr Loop\n`);
    s.runFrames(110);
    expect(bytes(s, 6)).toEqual([0, 0, 0, 1, 1, 27]);
  });

  it("reads 00h without the module", async () => {
    const s = await run(readClock(3), (await createMbc2Session()).poke(0x4000, [1, 2, 3]));
    expect(bytes(s, 3)).toEqual([0, 0, 0]);
  });
});

describe("Z80-MBC2: the port expander", () => {
  const write = (opcode: number, value: number) => `  ld a,${opcode}\n  out (1),a\n  ld a,${value}\n  out (0),a`;

  it("has its pins as inputs after a RESET, with pull-ups on GPA0 and GPA2", async () => {
    const s = await run(`${read(0x81, 0x4000)}\n${read(0x82, 0x4001)}`, await createMbc2Session({ gpio: true }));
    expect([s.peek(0x4000), s.peek(0x4001)]).toEqual([0x05, 0x00]);
  });

  it("drives the output pins and reads the others", async () => {
    const s = await createMbc2Session({ gpio: true });
    s.mbc2.SetGpioInputs(1, 0x30, 0x10); // GPB5 low, GPB4 high from outside
    // --- Port B: 0-3 out, 4-7 in with pull-ups
    await run([write(0x06, 0xf0), write(0x08, 0xf0), write(0x04, 0x3a), read(0x82, 0x4000)].join("\n"), s);
    expect(s.peek(0x4000)).toBe(0xda);
    expect([s.mbc2.GetGpioPins(1), s.mbc2.GetGpioDirection(1)]).toEqual([0xda, 0xf0]);
    // --- And port A: all out
    await run([write(0x05, 0), write(0x03, 0xa5), read(0x81, 0x4000)].join("\n"), s);
    expect(s.peek(0x4000)).toBe(0xa5);
  });

  it("does nothing and reads 00h when it is not fitted", async () => {
    const s = await run([write(0x05, 0), write(0x03, 0xa5), read(0x81, 0x4000)].join("\n"), (await createMbc2Session()).poke(0x4000, 9));
    expect(s.peek(0x4000)).toBe(0);
  });
});

describe("Z80-MBC2: the I/O log", () => {
  it("records the operation as the device", async () => {
    const s = await createMbc2Session();
    s.machine.setIoLogRecording(true);
    await run("  ld a,1\n  out (1),a\n  ld a,'A'\n  out (0),a\n  in a,(1)", s);
    const records = decodeIoLog(s.ioLog()!);
    expect(records.map((r) => [r.port & 0xff, r.value, r.device])).toEqual([
      [1, 0x01, IOS_DEVICE_STORE],
      [0, 0x41, 0x01],
      [1, 0xff, IOS_DEVICE_SERIAL_RX]
    ]);
  });
});
