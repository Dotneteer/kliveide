import { describe, expect, it } from "vitest";

import { createMbc2Session, type Mbc2TestSession } from "../harness/mbc2";

/** IOS's interrupts (`dev/research/z80-mbc2/README.md` §7): one line, the serial Rx and the Systick behind it. */

const op = (code: number, value: number) => `  ld a,${code}\n  out (1),a\n  ld a,${value}\n  out (0),a\n`;

/**
 * IM 1 with a counter at 8000h; the handler stores SYSIRQ at 8001h, and `handler` runs before it. `setup` runs before EI;
 * the main loop spins, without I/O.
 */
async function im1(setup: string, handler = "", options = {}): Promise<Mbc2TestSession> {
  return (await createMbc2Session(options)).bootSource(`
  .org 0
Start:
  jp Main
  .org 38h
  push af
${handler}
  ld a,89h
  out (1),a
  in a,(0)
  ld (8001h),a
  ld a,(8000h)
  inc a
  ld (8000h),a
  pop af
  ei
  ret
  .org 100h
Main:
  ld sp,0f000h
  im 1
  xor a
  ld (8000h),a
  ld (8001h),a
${setup}
  ei
Wait:
  jr Wait
`);
}

const count = (s: Mbc2TestSession) => s.peek(0x8000);
const status = (s: Mbc2TestSession) => s.peek(0x8001);

describe("Z80-MBC2: the Systick", () => {
  it("is off after a RESET, with a period of 100 ms", async () => {
    const s = await im1("");
    s.runFrames(30);
    expect(count(s)).toBe(0);
    expect([s.mbc2.GetIrqState(), s.mbc2.GetTickPeriod()]).toEqual([0, 100]);
  });

  it.each([
    ["at 4 MHz", {}],
    ["at 8 MHz", { clock: 8_000_000 }]
  ])("comes every 100 ms by default, %s", async (_, options) => {
    const s = await im1(op(0x0e, 2), "", options);
    s.runFrames(53); // 1.06 s
    expect(count(s)).toBe(10);
    expect(status(s)).toBe(0x02);
  });

  it("takes its period from SETTICK, and ignores 0", async () => {
    const s = await im1(op(0x0f, 10) + op(0x0f, 0) + op(0x0e, 2));
    s.runFrames(51); // 1.02 s: a little over 10 ms each, since IOS counts from its service
    expect(s.mbc2.GetTickPeriod()).toBe(10);
    expect(count(s)).toBeGreaterThanOrEqual(99);
    expect(count(s)).toBeLessThanOrEqual(102);
  });

  it("comes at once when it is turned on later than its period", async () => {
    const wait = "  ld bc,0\nPause:\n  dec bc\n  ld a,b\n  or c\n  jr nz,Pause\n"; // 65536 * 26 T: 0.43 s
    const s = await im1(wait + op(0x0e, 2));
    s.runFrames(23);
    expect(count(s)).toBe(1);
  });

  it("wakes a HALT", async () => {
    const s = await (await createMbc2Session()).bootSource(`
  .org 0
  jp Main
  .org 38h
  ret
  .org 100h
Main:
  ld sp,0f000h
  im 1
${op(0x0e, 2)}  ei
  halt
${op(0, 1)}  di
  halt
`);
    s.runFrames(3);
    expect([s.halted, s.mbc2.GetUserLed()]).toEqual([true, 0]);
    s.runFrames(4);
    expect(s.mbc2.GetUserLed()).toBe(1);
  });
});

describe("Z80-MBC2: the serial Rx interrupt", () => {
  it("comes once per character, and again only after SERIAL RX was read", async () => {
    const s = await im1(op(0x0e, 1));
    s.runFrames(1).send("AB").runFrames(5);
    // --- The handler reads no character, so the second makes none
    expect([count(s), status(s)]).toEqual([1, 0x01]);
  });

  it("brings every character to a handler that reads it", async () => {
    const s = await im1(op(0x0e, 1), "  in a,(1)\n  push bc\n  ld b,a\n  ld a,1\n  out (1),a\n  ld a,b\n  out (0),a\n  pop bc");
    s.runFrames(1).send("Hello").waitForText("Hello");
    expect(count(s)).toBe(5);
    // --- SERIAL RX cleared the status bit before the handler read SYSIRQ
    expect(status(s)).toBe(0);
  });

  it("comes for a character that waited before it was turned on", async () => {
    const wait = "  ld bc,0\nPause:\n  dec bc\n  ld a,b\n  or c\n  jr nz,Pause\n";
    const s = await im1(wait + op(0x0e, 1));
    s.send("A").runFrames(30);
    expect(count(s)).toBe(1);
  });
});

describe("Z80-MBC2: the interrupt line", () => {
  it("is released by a SERIAL RX read, and a Systick it raised is lost; its SYSIRQ bit stays", async () => {
    const s = await (await createMbc2Session()).bootSource(`
  .org 0
  di
${op(0x0e, 2)}Wait:
  jr Wait
Read:
  in a,(1)
Done:
  jr Done
`);
    s.runFrames(6);
    expect(s.mbc2.GetIrqState()).toBe(0x122);
    s.machine.pc = 11;
    s.runFrames(1);
    expect(s.mbc2.GetIrqState()).toBe(0x022);
  });

  it("stays low when the interrupt is turned off", async () => {
    const s = await (await createMbc2Session()).bootSource(`
  .org 0
  di
${op(0x0e, 2)}  ld bc,0
Pause:
  dec bc
  ld a,b
  or c
  jr nz,Pause
${op(0x0e, 0)}Done:
  jr Done
`);
    s.runFrames(30);
    expect(s.mbc2.GetIrqState()).toBe(0x120);
  });

  it("gives FFh as the vector: IM 2 reads the address at I:FFh, IM 0 is RST 38h", async () => {
    const im = (mode: string) => `
  .org 0
  jp Main
  .org 38h
  ld a,38h
  ld (8000h),a
  halt
  .org 100h
Main:
  ld sp,0f000h
  ld hl,Handler
  ld (90ffh),hl
  ld a,90h
  ld i,a
  im ${mode}
${op(0x0e, 2)}  ei
Wait:
  jr Wait
Handler:
  ld a,2
  ld (8000h),a
  halt
`;
    const im2 = await (await createMbc2Session()).bootSource(im("2"));
    expect(im2.runFrames(8).peek(0x8000)).toBe(2);
    const im0 = await (await createMbc2Session()).bootSource(im("0"));
    expect(im0.runFrames(8).peek(0x8000)).toBe(0x38);
  });

  it("is forgotten at a RESET", async () => {
    const s = await im1(op(0x0f, 10) + op(0x0e, 3));
    s.runFrames(5);
    s.boot([0xf3, 0x18, 0xfe]).runFrames(10);
    expect([s.mbc2.GetIrqState(), s.mbc2.GetTickPeriod()]).toEqual([0, 100]);
  });
});
