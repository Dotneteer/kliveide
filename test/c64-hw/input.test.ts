import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MC_C64_SWAP_PORTS } from "@common/machines/constants";
import { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { loadC64Wasm } from "@emu/machines/commodore/c64/wasm/C64WasmLoader";
import { JOY_B, JOY_LEFT, JOY_UP } from "@emu/machines/IHostInputMachine";
import { C64_JOY, C64_KEYS, createTestRomSession, VIC2_CHIPS } from "../harness/c64";
import { readCbmRom } from "../harness/commodore/roms";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm } = require("../../dev/scripts/build-c64-wasm.cjs");

/*
 * The control ports (COMMODORE_PLAN.md Phase 5; C64.md §5; C64_SYSTEM.md §4.2): a joystick's switches ground
 * CIA1's lines, port 1's PB0-PB4 and port 2's PA0-PA4 (up, down, left, right, fire), the lines the keyboard
 * matrix uses, so the two read as each other. Port 1's fire is PB4, the VIC's light-pen line.
 */

/* LDA #paDdr; STA $DC02; LDA #pbDdr; STA $DC03; LDA #out; STA <port>; loop: LDA <in>; STA $02; JMP loop */
function scan(paDdr: number, pbDdr: number, outRegister: number, out: number, inRegister: number): number[] {
  return [0xa9, paDdr, 0x8d, 0x02, 0xdc, 0xa9, pbDdr, 0x8d, 0x03, 0xdc, 0xa9, out, 0x8d, outRegister, 0xdc, 0xad, inRegister, 0xdc, 0x85, 0x02, 0x4c, 0x0f, 0xe0];
}

describe("The joysticks on CIA1", () => {
  it("reads port 2 on $DC00, also with port A's lines driven high (as the KERNAL leaves them)", () => {
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xff, 0x00));
    c64.runCycles(200);
    expect(c64.ram[0x02]).toBe(0xff);
    c64.joystick(2, C64_JOY.up).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xfe);
    c64.joystick(2, C64_JOY.left | C64_JOY.fire).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xeb);
    c64.joystick(2, 0).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xff);
  });

  it("reads port 1 on $DC01", () => {
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xff, 0x01));
    c64.joystick(1, C64_JOY.right | C64_JOY.down).runCycles(200);
    expect(c64.ram[0x02]).toBe(0xf5);
    // --- Port 2 is not on port B
    c64.joystick(1, 0).joystick(2, C64_JOY.up).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xff);
  });

  it("makes port 1 read as keys: fire is PB4, Z's row with PA1 driven low", () => {
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xfd, 0x01));
    c64.joystick(1, C64_JOY.fire).runCycles(200);
    const fire = c64.ram[0x02];
    c64.joystick(1, 0).keyDown(C64_KEYS.Z).runCycles(50);
    expect(fire).toBe(0xef);
    expect(c64.ram[0x02]).toBe(fire);
  });

  it("makes port 2 drive the keyboard: up grounds PA0, so INST/DEL reads on PB0 with no column driven low", () => {
    const c64 = createTestRomSession(scan(0xff, 0x00, 0x00, 0xff, 0x01));
    c64.keyDown(C64_KEYS.DEL).runCycles(200);
    expect(c64.ram[0x02]).toBe(0xff);
    c64.joystick(2, C64_JOY.up).runCycles(50);
    expect(c64.ram[0x02]).toBe(0xfe);
  });

  it("triggers the light pen with port 1's fire button", () => {
    const c64 = createTestRomSession([0x4c, 0x00, 0xe0]);
    while (c64.raster.line !== 120) c64.runCycles(1);
    c64.runCycles(20);
    expect(c64.peek(0xd019) & 0x08).toBe(0);
    c64.joystick(1, C64_JOY.fire).runCycles(2);
    expect(c64.peek(0xd019) & 0x08).toBe(0x08);
    expect(c64.peek(0xd014)).toBe(120);
  });
});

describe("The host's joysticks on the control ports", () => {
  /** The IDE machine around a real core, powered on (CIA1's ports are inputs: their reads show the pins) */
  async function machineWith(config: Record<string, unknown> = {}) {
    const machine = new C64WasmV2Machine("c64", undefined, config);
    const runtime = await loadC64Wasm({ readArtifact: async () => readFileSync(buildC64Wasm().output) });
    machine.runtime = runtime;
    runtime.basic.set(readCbmRom("c64-basic-901226-01"));
    runtime.kernal.set(readCbmRom("c64-kernal-901227-03"));
    runtime.chargen.set(readCbmRom("c64-chargen-901225-01"));
    runtime.exports.c64Init(VIC2_CHIPS["6569"]);
    return { machine, pa: () => runtime.exports.c64Peek(0xdc00), pb: () => runtime.exports.c64Peek(0xdc01) };
  }

  it("puts the left side on port 2 and the right side on port 1, in CIA1's bit order", async () => {
    const { machine, pa, pb } = await machineWith();
    machine.setJoystickState("left", JOY_UP | JOY_B);
    expect(pa()).toBe(0xee);
    expect(pb()).toBe(0xff);
    machine.setJoystickState("left", 0);
    machine.setJoystickState("right", JOY_LEFT);
    expect(pa()).toBe(0xff);
    expect(pb()).toBe(0xfb);
  });

  it("swaps the ports from the configuration and live, releasing what was held", async () => {
    const swapped = await machineWith({ [MC_C64_SWAP_PORTS]: true });
    swapped.machine.setJoystickState("left", JOY_UP);
    expect(swapped.pb()).toBe(0xfe);

    const { machine, pa, pb } = await machineWith();
    machine.setJoystickState("left", JOY_UP);
    await machine.executeCustomCommand("swapPorts:1");
    expect(pa()).toBe(0xff);
    machine.setJoystickState("left", JOY_UP);
    expect(pb()).toBe(0xfe);
  });
});
