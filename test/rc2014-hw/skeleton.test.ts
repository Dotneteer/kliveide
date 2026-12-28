import { describe, expect, it } from "vitest";

import { decodeIoLog } from "@common/ioLog/ioLog";
import { MC_RC2014_TERMINAL, MI_RC2014 } from "@common/machines/constants";
import { readKliveStateFile, writeKliveStateFile } from "@common/machineState/kliveStateFile";
import { rc2014WasmV2RequiredExports } from "@emu/machines/rc2014/wasm/Rc2014WasmV2Loader";
import { captureKliveStateFile, type MachineStatePorts } from "@renderer/appEmu/machines/machineStateFile";
import { createRc2014Session, ECHO, ECHO_IM1 } from "../harness/rc2014";

/** The RC2014 as a whole: the exports, a ROM program, RESET, the debugger and saved states. */

describe("RC2014: the core", () => {
  it("has every export the machine needs", async () => {
    const s = await createRc2014Session();
    const names = new Set(WebAssembly.Module.exports(s.machine.wasmV2Runtime!.module).map((e) => e.name));
    expect(rc2014WasmV2RequiredExports.filter((name) => !names.has(name))).toEqual([]);
  });

  it("runs RST 38h without end while the ROM socket is empty", async () => {
    const s = await createRc2014Session();
    expect([s.machine.romMissing, s.peek(0)]).toEqual([true, 0xff]);
    s.step(1);
    expect(s.machine.wasmV2Runtime!.core.GetCpuPc()).toBe(0x38);
    s.bootRom([0x18, 0xfe]);
    expect(s.machine.romMissing).toBe(false);
  });
});

describe("RC2014: a ROM program", () => {
  it.each([["by polling", ECHO], ["from an interrupt", ECHO_IM1]])("echoes what the user types %s", async (_, source) => {
    const s = await (await createRc2014Session()).bootSource(source);
    s.runFrames(5).clearText();
    s.type("Hello, RC2014!").waitForText("Hello, RC2014!");
    expect(s.screenText().join("\n")).toContain("Hello, RC2014!");
  });

  it("starts again at RESET, which leaves the RAM, the terminal and the serial chip alone", async () => {
    const s = await (await createRc2014Session()).bootSource(ECHO);
    s.waitForText(">").poke(0x9000, 0x5a).runFrames(2);
    const control = s.rc2014.AciaGetControl();
    s.pressReset();
    expect([s.machine.pc, s.peek(0x9000), s.rc2014.AciaGetControl()]).toEqual([0, 0x5a, control]);
    expect(s.screenText()[0]).toBe("Klive RC2014");
    s.clearText().waitForText(">").runFrames(1);
    expect(s.screenText().slice(0, 3)).toEqual(["Klive RC2014", ">Klive RC2014", ">"]);
  });

  it("clears the RAM and the terminal when it is switched on, and keeps the chip", async () => {
    const s = await (await createRc2014Session()).bootSource(ECHO);
    s.waitForText(">").poke(0x9000, 0x5a);
    s.machine.hardReset();
    expect([s.peek(0), s.peek(0x9000), s.screenText().join("")]).toEqual([0x31, 0, ""]);
  });
});

describe("RC2014: the debugger", () => {
  it("stops at a breakpoint and steps over a call", async () => {
    const s = await (await createRc2014Session()).bootSource(ECHO);
    s.waitForText(">");
    const at = Array.from({ length: 0x60 }, (_, a) => a).find((a) => s.peek(a) === 0xdb && s.peek(a + 1) === 0x81)!;
    s.breakpoint(at).type("Q");
    expect(s.debug("continue")).toBe(at);
    expect(s.debug("stepOver")).toBe(at + 2);
    expect(s.machine.af >> 8).toBe(0x51);
    expect(s.debug("stepOver")).toBe(at + 5);
  });

  it("stops at a port breakpoint through a mirror", async () => {
    // --- IN A,(9Eh) is the status port; the breakpoint names 80h
    const s = await createRc2014Session({ rom: [0x00, 0xdb, 0x9e, 0x18, 0xfb] });
    s.attachDebugSupport().addBreakpoint({ address: 0x80, ioRead: true });
    expect([1, 3]).toContain(s.debug("continue"));
  });

  it("logs which register answered", async () => {
    const s = await createRc2014Session();
    s.machine.setIoLogRecording(true);
    s.out(0x80, 3).out(0x80, 0x16).out(0x81, 0x41);
    s.in(0x80);
    s.in(0xbf);
    s.in(0x20);
    const map = s.machine.getIoPortMap();
    const records = decodeIoLog(s.ioLog()!);
    expect(records.map((r) => map.operations!.find((o) => o.device === r.device)?.name)).toEqual([
      "ACIA CONTROL",
      "ACIA CONTROL",
      "ACIA DATA",
      "ACIA STATUS",
      "ACIA DATA",
      undefined
    ]);
    expect(map.operations!.find((o) => o.name === "ACIA CONTROL")!.values![0x16]).toBe("/64, 8N1");
  });
});

describe("RC2014: saved states", () => {
  it("saves and restores a running machine", async () => {
    const s = await (await createRc2014Session()).bootSource(ECHO);
    s.waitForText(">").runFrames(1);
    const state = s.machine.saveMachineState();
    s.type("x").waitForText(">x");
    s.poke(0x9000, 1);
    s.machine.loadMachineState(state);
    expect([s.peek(0x9000), s.screenText()[1]]).toEqual([0, ">"]);
    s.clearText().type("y").waitForText("y");
    expect(s.screenText()[1]).toBe(">y");
  });

  it("comes back from a Klive state file, with the ROM in it", async () => {
    const s = await (await createRc2014Session()).bootSource(ECHO);
    s.waitForText(">").runFrames(2);
    const ports = {
      getEmulatorState: () => ({ machineId: MI_RC2014, modelId: "classic2", config: { [MC_RC2014_TERMINAL]: "24" } }),
      getMediaFiles: () => ({})
    } as unknown as MachineStatePorts;
    const bytes = writeKliveStateFile(captureKliveStateFile(ports, s.machine as any, { kliveVersion: "0.0.0" }).file);
    const other = await createRc2014Session();
    const { header, image, host } = readKliveStateFile(bytes);
    other.machine.loadMachineState({ ...header, image, host });
    other.type("on");
    other.runUntil(() => other.screenText()[1] === ">on");
  });
});
