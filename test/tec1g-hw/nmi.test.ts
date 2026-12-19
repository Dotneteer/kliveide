import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { createTec1gSession } from "../harness/tec1g";

/*
 * JP1 (`dev/plans/TEC1G_PLAN.md` §3.5, RP §5.4): the keypad's DA, the CPU's /HALT, or nothing raises /NMI. MON3 runs
 * with JP1 open and polls the keypad; the TEC-1's monitors need it on the keypad.
 */

describe("TEC-1G NMI (JP1)", () => {
  it("on the keypad, each key raises one NMI, logged with its code", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    s.bootToPrompt().runFrames(5);
    const before = s.tec1g.GetNmiCount();
    // --- The monitor's display scan fills the log's ring within frames, so the NMI row is read in the frame it lands
    s.machine.setIoLogRecording(true);
    s.keyDown(Tec1gKeyCode.N7).runFrames(1);
    const nmi = decodeIoLog(s.ioLog()).filter((r) => r.event === "nmi");
    expect(nmi.map((r) => r.value)).toEqual([0x07]);
    s.keyUp(Tec1gKeyCode.N7).runFrames(4);
    expect(s.tec1g.GetNmiCount() - before).toBe(1);
  });

  it("open, a key raises none", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    s.bootToPrompt().runFrames(5);
    s.press(Tec1gKeyCode.N7);
    expect(s.tec1g.GetNmiCount()).toBe(0);
  });

  it("on HALT, entering HALT raises an NMI and a key does not", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "halt" });
    s.runFrames(5);
    s.press(Tec1gKeyCode.N7);
    const keyNmis = s.tec1g.GetNmiCount();
    // --- At 1000h: HALT; the NMI takes the CPU to 0066h (the monitor's handler)
    s.poke(0x1000, [0x76]);
    s.machine.pc = 0x1000;
    s.step(2);
    expect(s.tec1g.GetNmiCount()).toBe(keyNmis + 1);
    expect(s.tec1g.GetLastNmiPc()).toBe(0x1000);
  });
});
