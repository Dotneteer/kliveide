import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MC_MBC2_TERMINAL, MI_MBC2 } from "@common/machines/constants";
import { readKliveStateFile, writeKliveStateFile } from "@common/machineState/kliveStateFile";
import { captureKliveStateFile, type MachineStatePorts } from "@renderer/appEmu/machines/machineStateFile";
import { createMbc2Session } from "../harness/mbc2";

/**
 * A running board in a Klive state file: the terminal's text and the program come back from it. With
 * `MBC2_IDE_STATE=<file>` the file is kept: `dev/scripts/mbc2-ide-check.cjs` opens it in the running IDE, where nothing
 * can boot a program before milestone (c).
 */
const PROGRAM = `
  .org 0
  ld sp,8000h
  ld hl,Text
Send:
  ld a,(hl)
  or a
  jr z,Echo
  call Out
  inc hl
  jr Send
Echo:
  in a,(1)
  cp 0ffh
  jr z,Echo
  call Out
  jr Echo
Out:
  ld b,a
  ld a,1
  out (1),a
  ld a,b
  out (0),a
  ret
Text:
  .defm "Klive echo"
  .defb 13,10,">",0
`;

describe("the Z80-MBC2 in a Klive state file", () => {
  it("comes back with its screen, and goes on", async () => {
    const s = await (await createMbc2Session()).bootSource(PROGRAM);
    s.waitForText("Klive echo\r\n>").runFrames(2);
    const ports = {
      getEmulatorState: () => ({ machineId: MI_MBC2, config: { [MC_MBC2_TERMINAL]: "vt100" } }),
      getMediaFiles: () => ({})
    } as unknown as MachineStatePorts;
    const bytes = writeKliveStateFile(captureKliveStateFile(ports, s.machine as any, { kliveVersion: "0.0.0" }).file);
    if (process.env.MBC2_IDE_STATE) writeFileSync(process.env.MBC2_IDE_STATE, bytes);

    const other = await createMbc2Session();
    const { header, image, host } = readKliveStateFile(bytes);
    other.machine.loadMachineState({ ...header, image, host });
    expect(other.screenText().slice(0, 2)).toEqual(["Klive echo", ">"]);
    other.type("on");
    other.runUntil(() => other.screenText()[1] === ">on");
  });
});
