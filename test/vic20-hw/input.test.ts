import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MC_VIC20_PORT_DEVICE } from "@common/machines/constants";
import { JOY_B, JOY_DOWN, JOY_LEFT, JOY_RIGHT, JOY_UP, MOUSE_LEFT, MOUSE_RIGHT } from "@emu/machines/IHostInputMachine";
import { VIC20_TIMINGS } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";

import { createTestRomSession, createVic20Session, program, stores, Vic20Session, type Vic20Model } from "../harness/vic20";
import { bootMachineToBasic, createVic20Machine, runMachineFrames } from "../harness/vic20/machine";
import { INPUT_AT, INPUT_CASES, inputReading, inputRom, JOY, XVIC_INPUTS } from "../harness/vic20/vicInput";

/*
 * The control port (`dev/plans/commodore/VIC20.md` step 9g): the joystick across the two VIAs, the paddles (V5), the light
 * pen, and the host's joystick and mouse on them.
 */

const idle = (model: Vic20Model = "pal", ...pairs: [number, number][]) => createTestRomSession(program(...stores(...pairs)), { model }).step(20);

describe("The VIC-20's joystick", () => {
  const xvic = JSON.parse(readFileSync(XVIC_INPUTS, "utf8"));

  it.each(INPUT_CASES.map((c) => [c.name, c] as const))("%s: the VIAs read what xvic's read", (name, { chip, switches }) => {
    const vic = new Vic20Session(chip, 0, inputRom());
    vic.x.vic20SetJoystick(switches);
    vic.runFrames(3);
    expect(inputReading(vic.ram.subarray(INPUT_AT))).toEqual(xvic[name]);
  });

  it("right pulls the keyboard's line 7 low: the keys on it are pressed when the program looks from the other side", () => {
    // --- VIA2 drives nothing and reads its port A: the grounded line 7 comes through a pressed key's switch
    const vic = idle("pal", [0x9122, 0], [0x9123, 0]);
    const key = vic.key("F7");
    expect(key.pb).toBe(7);
    vic.keyDown(key);
    expect(vic.peek(0x9121)).toBe(0xff);
    vic.x.vic20SetJoystick(JOY.right);
    expect(vic.peek(0x9121)).toBe(0xff & ~(1 << key.pa));
    expect(vic.peek(0x9120)).toBe(0x7f);
    vic.x.vic20SetJoystick(0);
    expect(vic.peek(0x9121)).toBe(0xff);
  });

  it("does not type: the KERNAL drives the lines while it scans", () => {
    const vic = createVic20Session().bootToBasic();
    const before = vic.screenText();
    vic.x.vic20SetJoystick(JOY.right | JOY.up | JOY.fire);
    vic.runFrames(20);
    expect(vic.screenText()).toEqual(before);
    vic.x.vic20SetJoystick(0);
    expect(vic.typeText("PRINT 7\n").runFrames(5).screenText()).toContain(" 7");
  });

  it("fire is the light pen's line: it latches the beam", () => {
    const vic = idle();
    while (!(vic.raster.line === 120 && vic.raster.cycle === 10)) vic.runCycles(1);
    vic.x.vic20SetJoystick(JOY.fire);
    vic.runCycles(3);
    expect(vic.peek(0x9007)).toBe(60);
  });
});

describe("The VIC-20's paddles", () => {
  const pots = (vic: Vic20Session) => [vic.peek(0x9008), vic.peek(0x9009)];

  it("read what they are turned to, and $FF with nothing there", () => {
    const vic = idle();
    vic.runCycles(1100);
    expect(pots(vic)).toEqual([0xff, 0xff]);
    for (const [x, y] of [[0, 255], [1, 128], [200, 37], [255, 0]]) {
      vic.x.vic20SetPot(x, y);
      vic.runCycles(1100);
      expect(pots(vic)).toEqual([x, y]);
    }
    vic.x.vic20SetPot(0x100, 5);
    vic.runCycles(1100);
    expect(pots(vic)).toEqual([0xff, 5]);
  });

  it("are measured every 512 cycles (V5)", () => {
    // --- `VIC20/paddlescope` samples a real chip at that period. A paddle that turns shows when each measurement ends
    const vic = idle();
    vic.x.vic20SetPot(10, 0x100);
    vic.runCycles(1100);
    const changes: number[] = [];
    let last = pots(vic)[0];
    let next = 11;
    vic.x.vic20SetPot(next, 0x100);
    for (let i = 0; i < 3000; i++) {
      vic.runCycles(1);
      if (pots(vic)[0] === last) continue;
      last = pots(vic)[0];
      changes.push(vic.cycles - last); // --- less the count, which moves the end
      vic.x.vic20SetPot(++next, 0x100);
    }
    expect(changes.length).toBeGreaterThanOrEqual(5);
    changes.slice(1).forEach((at, i) => expect(at - changes[i]).toBe(512));
  });
});

describe("The VIC-20's light pen on the screen", () => {
  it.each(["pal", "ntsc"] as Vic20Model[])("%s: latches the beam at its dot in every field", (model) => {
    const vic = idle(model);
    const read = (x: number, row: number) => {
      vic.x.vic20SetLightPenAt(x, row);
      vic.runFrames(3);
      return [vic.peek(0x9006), vic.peek(0x9007)];
    };
    const [x0, y0] = read(80, 100);
    // --- The register counts half cycles, two dots each, and pairs of lines
    expect(read(82, 100)).toEqual([x0 + 1, y0]);
    expect(read(84, 100)).toEqual([x0 + 2, y0]);
    expect(read(120, 100)).toEqual([x0 + 20, y0]);
    expect(read(80, 140)).toEqual([x0, y0 + 20]);
    // --- Off the screen it sees no beam: the registers keep the last place
    expect(read(0xffff, 0xffff)).toEqual([x0, y0 + 20]);
  });

  it("points at the text: a pen on the screen's first character reads the window's own origin", async () => {
    for (const [modelId, timing] of [["vic20-pal", VIC20_TIMINGS.pal], ["vic20-ntsc", VIC20_TIMINGS.ntsc]] as const) {
      const machine = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_PORT_DEVICE]: "lightpen" }, modelId));
      const core = machine.runtime!.exports;
      const top = (timing.height - 184) / 2;
      machine.setLightPen({ x: (timing.width - 176) / 2 / timing.width, y: top / timing.height, pressed: false });
      runMachineFrames(machine, 3);
      // --- $9001 counts line pairs, as the light pen does
      expect(core.vic20Peek(0x9007)).toBe(core.vic20Peek(0x9001));
    }
  });
});

describe("The VIC-20's control port on the host", () => {
  const via = (machine: Vic20WasmV2Machine) => machine.runtime!.exports.vic20Peek(0x9111) & 0x3c;
  const pots = (machine: Vic20WasmV2Machine) => [0x9008, 0x9009].map((a) => machine.runtime!.exports.vic20Peek(a));

  it("plays the host's left joystick by default", async () => {
    const machine = bootMachineToBasic(await createVic20Machine());
    expect(machine.portDevice).toBe("joystick");
    for (const [pin, low] of [[JOY_UP, 0x04], [JOY_DOWN, 0x08], [JOY_LEFT, 0x10], [JOY_B, 0x20], [JOY_RIGHT, 0]]) {
      machine.setJoystickState("left", pin);
      expect(via(machine)).toBe(0x3c & ~low);
    }
    machine.setJoystickState("left", 0);
    machine.setJoystickState("right", JOY_UP | JOY_B);
    expect(via(machine)).toBe(0x3c);
    // --- The mouse turns nothing while a joystick is in the port
    machine.mousePacket(MOUSE_LEFT, 5, 5, 0);
    machine.setLightPen({ x: 0.5, y: 0.5, pressed: true });
    runMachineFrames(machine, 2);
    expect([via(machine), ...pots(machine)]).toEqual([0x3c, 0xff, 0xff]);
  });

  it("turns the paddles with the captured mouse, and keeps them over a hard reset", async () => {
    const machine = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_PORT_DEVICE]: "paddles" }));
    expect(pots(machine)).toEqual([128, 128]);
    machine.mousePacket(MOUSE_LEFT | MOUSE_RIGHT, 20, -30, 0);
    runMachineFrames(machine, 2);
    expect(pots(machine)).toEqual([148, 98]);
    expect(via(machine)).toBe(0x3c & ~0x10);
    machine.mousePacket(0, 63, 0, 0);
    machine.mousePacket(0, 63, 0, 0);
    machine.hardReset();
    runMachineFrames(machine, 3);
    expect(pots(machine)).toEqual([255, 98]);
    expect(via(machine)).toBe(0x3c);
  });

  it("counts the program's reads of the paddles, not the debugger's", async () => {
    const machine = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_PORT_DEVICE]: "paddles" }));
    const reads = machine.mousePortReadCount();
    pots(machine);
    expect(machine.mousePortReadCount()).toBe(reads);
    // --- LDA $9008; LDA $9009; JMP *
    [0xad, 0x08, 0x90, 0xad, 0x09, 0x90, 0x4c, 0x46, 0x03].forEach((byte, i) => machine.doWriteMemory(0x340 + i, byte));
    machine.pc = 0x340;
    runMachineFrames(machine, 1);
    expect(machine.mousePortReadCount()).toBe(reads + 2);
  });

  it("holds the light pen at the host's pointer, its button on the up line", async () => {
    const machine = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_PORT_DEVICE]: "lightpen" }));
    const place = () => [0x9006, 0x9007].map((a) => machine.runtime!.exports.vic20Peek(a));
    machine.setLightPen({ x: 0.25, y: 0.25, pressed: true });
    runMachineFrames(machine, 3);
    const [x, y] = place();
    expect(via(machine) & 0x04).toBe(0);
    machine.setLightPen({ x: 0.75, y: 0.75, pressed: false });
    runMachineFrames(machine, 3);
    // --- Half the PAL window: 112 dots and 136 lines
    expect(place()).toEqual([x + 56, y + 68]);
    expect(via(machine) & 0x04).toBe(0x04);
    machine.setLightPen(undefined);
    runMachineFrames(machine, 3);
    expect(place()).toEqual([x + 56, y + 68]);
  });

  it("changes the device live and lets go of what the old one held", async () => {
    const machine = bootMachineToBasic(await createVic20Machine());
    machine.setJoystickState("left", JOY_B);
    await machine.executeCustomCommand("portDevice:paddles");
    runMachineFrames(machine, 2);
    expect([machine.portDevice, via(machine), ...pots(machine)]).toEqual(["paddles", 0x3c, 128, 128]);
    await machine.executeCustomCommand("portDevice:none");
    machine.setJoystickState("left", JOY_B);
    runMachineFrames(machine, 2);
    expect([machine.portDevice, via(machine), ...pots(machine)]).toEqual(["none", 0x3c, 0xff, 0xff]);
  });
});
