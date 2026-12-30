import { describe, expect, it } from "vitest";

import { createVic20Session, VIC20_MODELS, VIC20_RAM, type Vic20Model } from "../harness/vic20";

/*
 * The VIC-20 boots its real ROMs to READY in every RAM configuration (`dev/plans/commodore/VIC20.md` step 9c): BASIC's
 * free bytes, where its program and the screen go (VIC20 §3.4), and what the KERNAL writes into the VIC and the jiffy
 * timer (VIC20 OQ3, OQ5). Every value here was read from the running ROMs.
 */
const { k3, blk1, blk2, blk3, blk5 } = VIC20_RAM;
const ALL_BLOCKS = Array.from({ length: 32 }, (_, blocks) => blocks);

/** Where the KERNAL puts BASIC with these blocks: BLK1 decides, and memory ends at the first gap after it */
function expected(blocks: number) {
  if (!(blocks & blk1)) return { start: blocks & k3 ? 0x0401 : 0x1001, end: 0x1e00, screen: 0x1e00 };
  const end = !(blocks & blk2) ? 0x4000 : !(blocks & blk3) ? 0x6000 : 0x8000;
  return { start: 0x1201, end, screen: 0x1000 };
}

describe("The VIC-20 boots to BASIC", () => {
  // --- Every combination on the PAL machine; the presets on the other two, whose KERNALs take the same paths
  const cases: [Vic20Model, number][] = (Object.keys(VIC20_MODELS) as Vic20Model[]).flatMap((model) =>
    (model === "pal"
      ? ALL_BLOCKS
      : [0, k3, blk1, blk1 | blk2, blk1 | blk2 | blk3, k3 | blk1 | blk2 | blk3 | blk5]
    ).map((blocks): [Vic20Model, number] => [model, blocks])
  );
  it.each(cases)("%s with RAM blocks %i: READY, the free bytes, BASIC's and the screen's addresses", (model, blocks) => {
    const vic = createVic20Session(model, blocks).bootToBasic();
    const { start, end, screen } = expected(blocks);
    const text = vic.screenText();
    expect(text[0]).toBe("**** CBM BASIC V2 ****");
    expect(text[2]).toBe(`${end - start} BYTES FREE`);
    expect(text[4]).toBe("READY.");
    expect(vic.peekWord(0x2b)).toBe(start);
    expect(vic.peekWord(0x37)).toBe(end);
    expect(vic.screenBase).toBe(screen);
  });

  it("prints the free bytes the machine is known for", () => {
    expect([0, k3, blk1, blk1 | blk2, blk1 | blk2 | blk3].map((b) => expected(b).end - expected(b).start)).toEqual([
      3583, 6655, 11775, 19967, 28159
    ]);
  });

  it("uses BLK1's layout with 3K and BLK1 both fitted, and leaves the 3K unused (VIC20 OQ5)", () => {
    const vic = createVic20Session("pal", k3 | blk1).bootToBasic();
    expect(vic.peekWord(0x2b)).toBe(0x1201);
    // --- The RAM test starts at $0400 and restores what it finds: the 3K still has its power-on pattern
    const block = vic.ram.slice(0x0401, 0x1000);
    expect(block.every((byte, i) => byte === ((0x0401 + i) & 1 ? 0x00 : 0xff))).toBe(true);
  });

  it.each([
    ["pal", [0x0c, 0x26], 0x4826],
    ["ntsc", [0x05, 0x19], 0x4289],
    ["vic1001", [0x05, 0x19], 0x4289]
  ] as [Vic20Model, number[], number][])("%s: the VIC's registers and the jiffy timer's latch (VIC20 OQ3)", (model, origin, latch) => {
    const vic = createVic20Session(model).bootToBasic();
    expect(Array.from({ length: 16 }, (_, reg) => vic.vic(reg))).toEqual([
      ...origin, 0x96, 0x2e, 0x00, 0xf0, 0, 0, 0, 0, 0, 0, 0, 0, 0x00, 0x1b
    ]);
    expect(vic.peekWord(0x9126)).toBe(latch);
    // --- VIA2's timer 1 raises the IRQ every latch + 2 cycles: 60 Hz on either clock
    expect(vic.x.vic20GetCpuHz() / (latch + 2)).toBeCloseTo(60, 0);
    // --- With BLK1 the matrix moves to $1000: matrix address bit 9 in $9002 clears, $9005 points there
    const expanded = createVic20Session(model, blk1).bootToBasic();
    expect([expanded.vic(2), expanded.vic(5)]).toEqual([0x16, 0xc0]);
  });

  it("runs a direct command and a program typed on the keyboard", () => {
    const vic = createVic20Session().bootToBasic();
    vic.typeText("PRINT 2+3*4\n").runFrames(10);
    expect(vic.screenText()).toContain(" 14");
    vic.typeText('10 FOR I=1 TO 3:PRINT "KLIVE";I:NEXT\nRUN\n').runFrames(30);
    expect(vic.screenText()).toEqual(expect.arrayContaining(["KLIVE 1", "KLIVE 2", "KLIVE 3"]));
  });

  it("counts jiffies at 60 Hz", () => {
    const vic = createVic20Session().bootToBasic();
    const jiffies = () => (vic.peek(0xa0) << 16) | (vic.peek(0xa1) << 8) | vic.peek(0xa2);
    const from = jiffies();
    vic.runCycles(vic.x.vic20GetCpuHz() * 2);
    expect(jiffies() - from).toBeGreaterThanOrEqual(119);
    expect(jiffies() - from).toBeLessThanOrEqual(121);
  });

  it("warm starts on RUN/STOP + RESTORE: VIA1's CA1, its interrupt on /NMI", () => {
    const vic = createVic20Session().bootToBasic();
    vic.typeText("POKE 36879,8\n").runFrames(5);
    expect(vic.vic(0x0f)).toBe(8);
    vic.keyDown(vic.key("STOP")).runFrames(2).setRestore(true).runFrames(2).setRestore(false).keyUp(vic.key("STOP"));
    vic.runUntil(() => vic.isWaitingForKey(), { maxFrames: 100 }, "the warm start");
    expect(vic.vic(0x0f)).toBe(0x1b);
    expect(vic.screenText().slice(0, 3)).toEqual(["", "READY.", ""]);
  });

  it("RESTORE alone does nothing", () => {
    const vic = createVic20Session().bootToBasic();
    vic.typeText("POKE 36879,8\n").setRestore(true).runFrames(3).setRestore(false).runFrames(3);
    expect(vic.vic(0x0f)).toBe(8);
  });

  it("restarts on RESET, RAM kept", () => {
    const vic = createVic20Session("pal", blk1).bootToBasic();
    vic.poke(0x3000, 0x5a).reset();
    // --- Five frames later the KERNAL is in its RAM test, the old screen still there
    vic.runFrames(5);
    expect(vic.isWaitingForKey()).toBe(false);
    vic.bootToBasic();
    expect(vic.screenText()[2]).toBe("11775 BYTES FREE");
    expect(vic.peek(0x3000)).toBe(0x5a);
  });
});
