import { describe, expect, it } from "vitest";

import { createMbc2Session } from "../harness/mbc2";

/** The serial line: its buffers and its two flow modes (`dev/research/z80-mbc2/README.md` §5.4, plan D9) */

/** Reads nothing */
const IDLE = [0x18, 0xfe];

/** Waits for the USER key (its first byte changed to 1 at 4000h), then echoes everything */
const LATE_ECHO = `
  .org 0
Wait:
  ld a,(4000h)
  or a
  jr z,Wait
Loop:
  ld a,83h
  out (1),a
  in a,(0)
  and 4
  jr z,Loop
  in a,(1)
  ld b,a
  ld a,1
  out (1),a
  ld a,b
  out (0),a
  jr Loop
`;

const pattern = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(0x21 + (i % 90))).join("");

describe("Z80-MBC2: receiving", () => {
  it.each([[128 as const, 127], [64 as const, 63]])("keeps %i - 1 characters in the buffer", async (rxBuffer, kept) => {
    const s = (await createMbc2Session({ rxBuffer, flow: "none" })).boot(IDLE);
    s.send(pattern(200)).runFrames(3);
    expect(s.mbc2.SerialGetRxCount()).toBe(kept);
    expect(s.mbc2.SerialGetRxLost()).toBe(200 - kept);
    expect(s.machine.serialPending()).toBe(0);
  });

  it("holds the line instead of losing characters when it is paced", async () => {
    const s = await (await createMbc2Session()).bootSource(LATE_ECHO);
    s.send(pattern(500)).runFrames(3);
    expect(s.mbc2.SerialGetRxCount()).toBe(127);
    expect(s.machine.serialPending()).toBe(373);
    s.poke(0x4000, 1).runUntil(() => s.text().length >= 500);
    expect(s.text()).toBe(pattern(500));
    expect(s.mbc2.SerialGetRxLost()).toBe(0);
  });

  it("passes every byte value", async () => {
    const s = await (await createMbc2Session()).bootSource(LATE_ECHO);
    const all = Array.from({ length: 256 }, (_, i) => i);
    s.poke(0x4000, 1).send(all).runUntil(() => s.text().length >= 256);
    expect(Array.from(s.text(), (c) => c.charCodeAt(0))).toEqual(all);
  });

  it("forgets what waits at a RESET", async () => {
    const s = (await createMbc2Session()).boot(IDLE);
    s.send(pattern(300)).runFrames(2).pressReset();
    expect([s.mbc2.SerialGetRxCount(), s.machine.serialPending()]).toEqual([0, 0]);
  });
});

describe("Z80-MBC2: transmitting", () => {
  it("holds the Z80 while the buffer is full, and loses nothing", async () => {
    // --- 200 characters at 600 baud take 3.3 s; the program is done when its last byte is in the buffer
    const s = await (await createMbc2Session({ baud: 600 })).bootSource(`
  .org 0
  ld b,200
  ld c,'!'
Loop:
  ld a,1
  out (1),a
  ld a,c
  out (0),a
  inc c
  djnz Loop
  ld a,1
  ld (4000h),a
  jr $
`);
    s.runFrames(20);
    expect(s.mbc2.SerialGetTxFree()).toBe(0);
    expect(s.peek(0x4000)).toBe(0);
    s.runUntil(() => s.peek(0x4000) === 1);
    s.runUntil(() => s.text().length === 200, { maxFrames: 80 });
    expect(Array.from(s.text(), (c) => c.charCodeAt(0))).toEqual(Array.from({ length: 200 }, (_, i) => 0x21 + i));
  });

  it("tells the free space through ATXBUFF", async () => {
    // --- Two characters: one on the line, one in the buffer
    const s = await createMbc2Session({ baud: 600 });
    const send = "  ld a,1\n  out (1),a\n  ld a,'A'\n  out (0),a\n";
    await s.bootSource(`  .org 0\n  ld a,88h\n  out (1),a\n  in a,(0)\n  ld (4000h),a\n${send}${send}  ld a,88h\n  out (1),a\n  in a,(0)\n  ld (4001h),a\n  jr $\n`);
    s.runFrames(1);
    expect([s.peek(0x4000), s.peek(0x4001)]).toEqual([63, 62]);
  });
});
