import { describe, expect, it } from "vitest";

import { createC64Session } from "../harness/c64";

/*
 * The C64 boots its real ROMs to READY and BASIC takes typed input (`dev/plans/commodore/COMMODORE_PLAN.md`
 * Phase 3's exit criteria).
 */
describe("The C64 boots to BASIC", () => {
  it("shows the banner and READY, and waits for a key", () => {
    const c64 = createC64Session().bootToBasic();
    const screen = c64.screenText();
    expect(screen[1]).toBe("    **** COMMODORE 64 BASIC V2 ****");
    expect(screen[3]).toBe(" 64K RAM SYSTEM  38911 BASIC BYTES FREE");
    expect(screen[5]).toBe("READY.");
    // --- The KERNAL found a PAL machine: raster line 311 exists (C64_SYSTEM.md §7.3)
    expect(c64.peek(0x02a6)).toBe(1);
    // --- BASIC's program text starts at $0801
    expect(c64.peekWord(0x2b)).toBe(0x0801);
  });

  it("runs a direct command typed on the keyboard", () => {
    const c64 = createC64Session().bootToBasic();
    c64.typeText("PRINT 2+3*4\n").runFrames(10);
    expect(c64.screenText()).toContain(" 14");
  });

  it("runs a typed program", () => {
    const c64 = createC64Session().bootToBasic();
    c64.typeText('10 FOR I=1 TO 3:PRINT "KLIVE";I:NEXT\nRUN\n').runFrames(30);
    const screen = c64.screenText();
    expect(screen).toContain("KLIVE 1");
    expect(screen).toContain("KLIVE 3");
  });

  it("warm starts on RUN/STOP + RESTORE (an NMI through the RESTORE line)", () => {
    const c64 = createC64Session().bootToBasic();
    c64.typeText("POKE 53280,2\n").runFrames(5);
    expect(c64.peek(0xd020) & 0x0f).toBe(2);
    c64.keyDown(c64.key("STOP")).runFrames(2).setRestore(true).runFrames(2).setRestore(false).keyUp(c64.key("STOP"));
    c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 100 }, "the warm start");
    // --- The warm start resets the VIC's colours, clears the screen and prints READY. below a blank line
    expect(c64.peek(0xd020) & 0x0f).toBe(14);
    expect(c64.screenText().slice(0, 3)).toEqual(["", "READY.", ""]);
  });
});
