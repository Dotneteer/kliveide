import { describe, expect, it, vi } from "vitest";

import type { RequestMessage } from "@messaging/messages-core";
import type { Mbc2CardStore } from "@emu/machines/mbc2/Mbc2Card";
import createAppStore from "@state/store";
import { MachineController } from "@emu/machines/MachineController";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { withAdvancedDebugging } from "../advanced-debugging-helper";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { createMbc2Session, Mbc2MemoryCard } from "../harness/mbc2";
import { InMemorySdMessenger, MemorySdCard } from "../harness/zxnext/script/sd-card";

/*
 * The Z80-MBC2's SD card through the machine controller (`dev/plans/Z80_MBC2_PLAN.md` §3.3): the answers come over the
 * messenger while the Z80 waits, a replay takes them from the journal and never asks the card, and Take over here writes
 * back what the discarded future had written. The model is the Next's `test/emu/reverse-sd-fork-controller.test.ts`.
 */

const DISK = "DS0N00.DSK";
const SECTORS = 64;
const INITIAL = 0xee;

/** Pass k (at 9000h): reads sector (k + 1) & 7 to A000h, then fills sector k & 7 with k */
const PROGRAM = `
  .org 0
Start:
  ld sp,8000h
  ld a,87h
  out (1),a
  in a,(0)            ; SDMOUNT
  ld a,9
  out (1),a
  xor a
  out (0),a           ; SELDISK 0
  ld hl,9000h
  ld (hl),0
Loop:
  ld hl,9000h
  inc (hl)
  ld a,(hl)
  inc a
  call Sector
  ld a,86h
  out (1),a           ; READSECT
Asked:
  ld hl,0a000h
  ld bc,0
  inir
  inir
  ld a,(9000h)
  call Sector
  ld a,0ch
  out (1),a           ; WRITESECT
  ld a,(9000h)
  ld bc,0
  ld d,2
Write:
  out (0),a
  djnz Write
  dec d
  jr nz,Write
  jr Loop
Sector:
  and 7
  ld b,a
  ld a,0bh
  out (1),a
  ld a,b
  out (0),a           ; SELSECT
  ret
`;

/** Answers the card's calls from a memory card, after a turn of the event loop, and every other call with nothing */
class CardMessenger extends InMemorySdMessenger {
  constructor(readonly store: Mbc2CardStore) {
    super(new MemorySdCard(new Uint8Array(0)));
  }

  override async sendMessage(message: RequestMessage): Promise<any> {
    const { method, args = [] } = message as unknown as { method?: string; args?: any[] };
    const answers: Record<string, () => unknown> = {
      mbc2CardMount: () => this.store.mount(),
      mbc2CardOpen: () => this.store.open(args[0]),
      mbc2CardRead: () => this.store.read(args[0], args[1], args[2]),
      mbc2CardWriteSector: () => this.store.writeSector(args[0], args[1], args[2])
    };
    const answer = method && answers[method];
    if (!answer) return { type: "ApiMethodResponse", result: undefined };
    await Promise.resolve();
    return { type: "ApiMethodResponse", result: answer() };
  }
}

/** The disk after pass k: sector s holds the last pass j <= k with j & 7 == s */
function expectedDisk(k: number): Uint8Array {
  const image = new Uint8Array(SECTORS * 512).fill(INITIAL);
  for (let j = 1; j <= k; j++) image.fill(j & 0xff, (j & 7) * 512, ((j & 7) + 1) * 512);
  return image;
}
const expectedRead = (k: number) => (k >= 8 ? (k - 7) & 0xff : INITIAL);

async function waitFor(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 400_000; i++) {
    if (done()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

describe("Reverse debugging and the Z80-MBC2's SD card", () => {
  it("replays disk operations from the journal and restores the file on a fork", async () => {
    const card = new Mbc2MemoryCard({ [DISK]: new Uint8Array(SECTORS * 512).fill(INITIAL) });
    const s = await createMbc2Session({ card });
    await s.bootSource(PROGRAM);
    const disk = card.files[DISK];
    const controller = new MachineController(
      withAdvancedDebugging(createAppStore("test-reverse-mbc2")),
      new CardMessenger(card),
      s.machine as any
    );
    const debugSupport = s.attachDebugSupport();
    controller.debugSupport = debugSupport;
    controller.state = MachineControllerState.Paused;
    const output = await new Z80Assembler().compile(PROGRAM, new AssemblerOptions());
    const addressOf = (label: string) => output.getSymbol(label)!.value!.value as number;
    const pass = () => s.peek(0x9000);
    const readBuffer = () => Array.from({ length: 512 }, (_, i) => s.peek(0xa000 + i));
    const runTo = async (address: number, n: number) => {
      const bp = { address, exec: true, hitCount: n };
      debugSupport.resetHitCounts();
      debugSupport.addBreakpoint(bp);
      await controller.startDebug();
      await waitFor(() => controller.state === MachineControllerState.Paused, "a stop");
      debugSupport.removeBreakpoint(bp);
      expect(s.machine.pc).toBe(address);
    };
    const runLoops = (n: number) => runTo(addressOf("Loop"), n);

    // --- A stop right after the OUT that asks for a sector: the request waits, and the next run answers it first
    await runTo(addressOf("Asked"), 1);
    expect(s.machine.getFrameCommand()?.command).toBe("mbc2-card");
    await runLoops(1);
    expect(readBuffer().every((b) => b === INITIAL)).toBe(true);

    await runLoops(9);
    const timeline = controller.timeline!;
    const forkPoint = timeline.position;
    const forkPass = pass();
    expect(disk).toEqual(expectedDisk(forkPass));
    await runLoops(100);
    const presentPass = pass();
    expect(disk).toEqual(expectedDisk(presentPass));
    expect(timeline.sdUndo.length).toBe(presentPass);

    // --- The past: what a pass read is the sector as it was then, and nobody asks the card
    const asked = card.log.length;
    timeline.replayTo(forkPoint);
    expect(pass()).toBe(forkPass);
    expect(readBuffer().every((b) => b === expectedRead(forkPass))).toBe(true);
    await runLoops(30);
    const takeOverPass = pass();
    expect(takeOverPass).toBe(forkPass + 30);
    expect(readBuffer().every((b) => b === expectedRead(takeOverPass))).toBe(true);
    expect(card.log.length).toBe(asked);
    expect(disk).toEqual(expectedDisk(presentPass));
    expect(controller.forkPreview()).toEqual({ sdWrites: presentPass - takeOverPass, hostFiles: [] });

    // --- Take over here: the file is as it was, and the run goes on from there
    expect(await controller.takeOverHere()).toBe(true);
    expect(disk).toEqual(expectedDisk(takeOverPass));
    await runLoops(12);
    expect(pass()).toBe(takeOverPass + 12);
    expect(disk).toEqual(expectedDisk(takeOverPass + 12));
    expect(readBuffer().every((b) => b === expectedRead(takeOverPass + 12))).toBe(true);
    await controller.stop();
  }, 120_000);
});

describe("The Z80-MBC2's card, answered later", () => {
  /** A board that waits for the sector it asked for; the harness does not serve it */
  async function waiting(store: Mbc2MemoryCard) {
    const s = await createMbc2Session({ card: store });
    await s.bootSource(PROGRAM);
    const m = s.machine;
    const serve = () => m.card.serve(store);
    for (let i = 0; i < 40; i++) {
      m.executeMachineFrame();
      if (store.log.some((l) => l.startsWith("open")) && m.getFrameCommand()) return { s, m, serve };
      await serve();
    }
    throw new Error("The board asked for no sector");
  }
  const newCard = () => new Mbc2MemoryCard({ [DISK]: new Uint8Array(SECTORS * 512).fill(INITIAL) });

  it("stops the Z80 until the answer is there", async () => {
    const card = newCard();
    const { m, serve } = await waiting(card);
    const at = [m.pc, m.tacts];
    for (let i = 0; i < 5; i++) m.executeMachineFrame();
    expect([m.pc, m.tacts]).toEqual(at);
    await serve();
    m.executeMachineFrame();
    expect(m.tacts).toBeGreaterThan(at[1]);
  });

  it("reads a track at a time, and again after a write", async () => {
    const card = newCard();
    const { m, serve } = await waiting(card);
    card.log.length = 0;
    for (let i = 0; i < 30; i++) {
      await serve();
      m.executeMachineFrame();
    }
    const reads = card.log.filter((l) => l.startsWith("read"));
    const writes = card.log.filter((l) => l.startsWith("write"));
    expect(writes.length).toBeGreaterThan(3);
    expect(reads.every((l) => l === `read ${DISK} 0`)).toBe(true);
    expect(Math.abs(reads.length - writes.length)).toBeLessThanOrEqual(1);
  });

  it("drops an answer that comes after a RESET", async () => {
    const card = newCard();
    const { s, m } = await waiting(card);
    let answer!: (value: { error: number; data: Uint8Array }) => void;
    const slow = { ...storeOf(card), read: () => new Promise<any>((resolve) => (answer = resolve)) };
    const serving = m.card.serve(slow);
    await Promise.resolve();
    m.reset();
    const before = s.mbc2.GetHostRequest();
    answer({ error: 0, data: new Uint8Array(16384).fill(0x55) });
    await serving;
    expect(s.mbc2.GetHostRequest()).toBe(before);
    // --- The program starts again from its first request
    card.log.length = 0;
    for (let i = 0; i < 20; i++) {
      m.executeMachineFrame();
      await m.card.serve(card);
    }
    expect(card.log.slice(0, 2)).toEqual(["mount", `open ${DISK}`]);
    expect(s.peek(0xa000)).toBe(INITIAL);
  });

  it("takes a card that does not answer for a disk error", async () => {
    const card = newCard();
    const { s, m } = await waiting(card);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await m.card.serve({ ...storeOf(card), read: () => Promise.reject(new Error("no answer")) });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
    expect(s.mbc2.GetHostRequest()).toBe(0);
    // --- LD HL, LD BC and the first IN, which finds the error
    for (let i = 0; i < 3; i++) (s.machine.wasmV2Runtime!.core as any).ExecuteInstruction();
    expect(s.mbc2.GetDiskState() >>> 24).toBe(1);
  });
});

const storeOf = (card: Mbc2MemoryCard): Mbc2CardStore => ({
  mount: () => card.mount(),
  open: (file) => card.open(file),
  read: (file, position, length) => card.read(file, position, length),
  writeSector: (file, sector, data) => card.writeSector(file, sector, data)
});
