import { describe, expect, it } from "vitest";

import type { RequestMessage } from "@messaging/messages-core";
import createAppStore from "@state/store";
import { MachineController } from "@emu/machines/MachineController";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { withAdvancedDebugging } from "../advanced-debugging-helper";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { createRc2014Session } from "../harness/rc2014";
import { InMemorySdMessenger, MemorySdCard } from "../harness/zxnext/script/sd-card";

/*
 * The Compact Flash card through the machine controller (`dev/plans/RC2014_PLAN.md` §3.5): the answers come over the messenger
 * while the Z80 waits, a replay takes them from the journal and never asks the card, and Take over here writes back what the
 * discarded future had written. The model is the Z80-MBC2's `test/mbc2-hw/reverse-disk.test.ts`.
 */

const SECTORS = 64;
const INITIAL = 0xee;

/** Pass k (at 9000h): reads sector (k + 1) & 7 to A000h, then fills sector k & 7 with k */
const PROGRAM = `
  .org 8000h
Start:
  ld sp,0
  ld a,1
  out (11h),a
  ld a,0efh
  out (17h),a         ; SET FEATURES: 8-bit transfers
  ld hl,9000h
  ld (hl),0
Loop:
  ld hl,9000h
  inc (hl)
  ld a,(hl)
  inc a
  call Sector
  ld a,20h
  out (17h),a         ; READ SECTORS
Asked:
  call Data
  ld hl,0a000h
  ld bc,10h
  inir
  inir
  ld a,(9000h)
  call Sector
  ld a,30h
  out (17h),a         ; WRITE SECTORS
  call Data
  ld a,(9000h)
  ld bc,0
  ld d,2
Write:
  out (10h),a
  djnz Write
  dec d
  jr nz,Write
  jr Loop
Data:
  in a,(17h)
  and 88h
  cp 8
  jr nz,Data
  ret
Sector:
  push af
Ready:
  in a,(17h)
  rlca
  jr c,Ready
  ld a,1
  out (12h),a
  pop af
  and 7
  out (13h),a
  xor a
  out (14h),a
  out (15h),a
  ld a,0e0h
  out (16h),a
  ret
`;

/** Answers the card's calls after a turn of the event loop, and every other call with nothing */
class CardMessenger extends InMemorySdMessenger {
  override async sendMessage(message: RequestMessage): Promise<any> {
    await Promise.resolve();
    const { method } = message as unknown as { method?: string };
    return /SdCard/.test(method ?? "") ? super.sendMessage(message) : { type: "ApiMethodResponse", result: undefined };
  }
}

/** The card after pass k: sector s holds the last pass j <= k with j & 7 == s */
function expectedCard(k: number): Uint8Array {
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

describe("Reverse debugging and the RC2014's Compact Flash card", () => {
  it("replays sectors from the journal and restores the image on a fork", async () => {
    const card = new MemorySdCard(new Uint8Array(SECTORS * 512).fill(INITIAL));
    const messenger = new CardMessenger(card);
    const s = await createRc2014Session({ model: "pro" });
    s.machine.card.requestInfo();
    await s.machine.processFrameCommand(messenger);
    const output = await new Z80Assembler().compile(PROGRAM, new AssemblerOptions());
    for (const { startAddress, emittedCode } of output.segments) s.poke(startAddress, emittedCode);
    const addressOf = (label: string) => output.getSymbol(label)!.value!.value as number;
    s.machine.pc = addressOf("Start");
    const controller = new MachineController(withAdvancedDebugging(createAppStore("test-reverse-rc2014")), messenger, s.machine as any);
    const debugSupport = s.attachDebugSupport();
    controller.debugSupport = debugSupport;
    controller.state = MachineControllerState.Paused;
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

    // --- A stop right after the command: the request waits, and the next run answers it first
    await runTo(addressOf("Asked"), 1);
    expect(s.machine.getFrameCommand()).toEqual({ command: "rc2014-cf-read", sector: 2 });
    await runLoops(1);
    expect(readBuffer().every((b) => b === INITIAL)).toBe(true);

    await runLoops(9);
    const timeline = controller.timeline!;
    const forkPoint = timeline.position;
    const forkPass = pass();
    expect(card.image).toEqual(expectedCard(forkPass));
    await runLoops(60);
    const presentPass = pass();
    expect(card.image).toEqual(expectedCard(presentPass));
    expect(timeline.sdUndo.length).toBe(presentPass);

    // --- The past: what a pass read is the sector as it was then, and nobody asks the card
    const asked = { ...messenger.calls };
    timeline.replayTo(forkPoint);
    expect([pass(), readBuffer().every((b) => b === expectedRead(forkPass))]).toEqual([forkPass, true]);
    await runLoops(20);
    const takeOverPass = pass();
    expect([takeOverPass, readBuffer().every((b) => b === expectedRead(takeOverPass))]).toEqual([forkPass + 20, true]);
    expect(messenger.calls.readSdCardSector).toBe(asked.readSdCardSector);
    expect(card.image).toEqual(expectedCard(presentPass));
    expect(controller.forkPreview()).toEqual({ sdWrites: presentPass - takeOverPass, hostFiles: [] });

    // --- Take over here: the image is as it was, and the run goes on from there
    expect(await controller.takeOverHere()).toBe(true);
    expect(card.image).toEqual(expectedCard(takeOverPass));
    await runLoops(12);
    expect(card.image).toEqual(expectedCard(takeOverPass + 12));
    await controller.stop();
  }, 120_000);

  it("drops an answer that comes after a power-on", async () => {
    const card = new MemorySdCard(expectedCard(3));
    const messenger = new CardMessenger(card);
    const s = await createRc2014Session({ model: "pro" });
    s.machine.card.requestInfo();
    await s.machine.processFrameCommand(messenger);
    // --- LD A,E0h / OUT (16h),A / LD A,20h / OUT (17h),A / JR $
    s.poke(0x8000, [0x3e, 0xe0, 0xd3, 0x16, 0x3e, 0x20, 0xd3, 0x17, 0x18, 0xfe]).machine.pc = 0x8000;
    s.machine.executeMachineFrame();
    expect(s.machine.getFrameCommand()).toEqual({ command: "rc2014-cf-read", sector: 1 });
    const answering = s.machine.processFrameCommand(messenger);
    s.machine.hardReset();
    s.machine.card.requestInfo();
    await answering;
    expect([s.machine.getFrameCommand(), s.rc2014.CfGetHostRequest()]).toEqual([{ command: "rc2014-cf-info" }, 0]);
  });
});
