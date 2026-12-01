import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MC_C64_PORT1_DEVICE, MC_C64_PORT2_DEVICE, MC_C64_SWAP_PORTS } from "@common/machines/constants";
import { c1351Count } from "@emu/machines/commodore/c64/c64PortDevices";
import { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { loadC64Wasm } from "@emu/machines/commodore/c64/wasm/C64WasmLoader";
import { JOY_B, JOY_LEFT, JOY_UP, MOUSE_LEFT, MOUSE_RIGHT } from "@emu/machines/IHostInputMachine";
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
    // --- (`setup` plugs the configured devices in after c64Init; the tests do what it does)
    (machine as unknown as { applyPortDevices(): void }).applyPortDevices();
    return {
      machine,
      pa: () => runtime.exports.c64Peek(0xdc00),
      pb: () => runtime.exports.c64Peek(0xdc01),
      // --- After power-on CIA1's port A is all inputs, pulled up: PA6 and PA7 high, both ports selected
      pots: () => {
        runtime.exports.c64Run(1100);
        return [runtime.exports.c64Peek(0xd419), runtime.exports.c64Peek(0xd41a)];
      }
    };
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

describe("The SID's POT lines and the control ports (SID.md §5.1)", () => {
  /* LDA #$C0; STA $DC02; LDA #select; STA $DC00; loop: LDA $D419; STA $02; LDA $D41A; STA $03; JMP loop */
  function potSession(select: number) {
    return createTestRomSession([
      0xa9, 0xc0, 0x8d, 0x02, 0xdc, 0xa9, select, 0x8d, 0x00, 0xdc, 0xad, 0x19, 0xd4, 0x85, 0x02, 0xad, 0x1a, 0xd4, 0x85, 0x03, 0x4c,
      0x0a, 0xe0
    ]);
  }
  const PADDLES = 1;
  const MOUSE_1351 = 2;
  const read = (c64: ReturnType<typeof potSession>) => [c64.ram[0x02], c64.ram[0x03]];

  it("reads $FF with nothing attached, or with the device's port not selected", () => {
    const c64 = potSession(0x40); // --- PA6: port 1
    c64.runCycles(2000);
    expect(read(c64)).toEqual([0xff, 0xff]);
    c64.x.c64SetPotDevice(2, PADDLES);
    c64.x.c64SetPot(2, 100, 150);
    c64.runCycles(2000);
    expect(read(c64)).toEqual([0xff, 0xff]);
  });

  it("latches a paddle's count on the selected port, a new value only at the next measurement", () => {
    const c64 = potSession(0x80); // --- PA7: port 2
    c64.x.c64SetPotDevice(2, PADDLES);
    c64.x.c64SetPot(2, 100, 150);
    c64.runCycles(1100);
    expect(read(c64)).toEqual([100, 150]);
    c64.x.c64SetPot(2, 30, 40);
    c64.runCycles(20);
    expect(read(c64)).toEqual([100, 150]);
    c64.runCycles(1100);
    expect(read(c64)).toEqual([30, 40]);
  });

  it("puts both ports' resistances in parallel when both are selected", () => {
    const c64 = potSession(0xc0);
    c64.x.c64SetPotDevice(1, PADDLES);
    c64.x.c64SetPot(1, 100, 256); // --- paddle 2 of port 1 not driving POTY
    c64.x.c64SetPotDevice(2, PADDLES);
    c64.x.c64SetPot(2, 150, 80);
    c64.runCycles(1100);
    expect(read(c64)).toEqual([60, 80]); // --- 100 x 150 / 250; POTY port 2's alone
  });

  it("gives the 1351's value only after its port has been selected for four discharges", () => {
    const c64 = potSession(0x40);
    c64.x.c64SetPotDevice(1, MOUSE_1351);
    c64.x.c64SetPot(1, 0x50, 0xa2);
    c64.runCycles(1100); // --- at most three discharges seen
    expect(read(c64)).toEqual([0xff, 0xff]);
    c64.runCycles(1600);
    expect(read(c64)).toEqual([0x50, 0xa2]);
  });

  it("counts the CPU's reads, not the debugger's", () => {
    const c64 = createTestRomSession([0xad, 0x19, 0xd4, 0x4c, 0x03, 0xe0]); // --- LDA $D419; JMP *
    c64.runTo(0xe003);
    expect(c64.x.c64GetPotReads()).toBe(1);
    c64.peek(0xd419);
    c64.peek(0xd41a);
    expect(c64.x.c64GetPotReads()).toBe(1);
  });
});

describe("The host mouse on paddles and the 1351", () => {
  async function machineWith(config: Record<string, unknown> = {}) {
    const machine = new C64WasmV2Machine("c64", undefined, config);
    const runtime = await loadC64Wasm({ readArtifact: async () => readFileSync(buildC64Wasm().output) });
    machine.runtime = runtime;
    runtime.exports.c64Init(VIC2_CHIPS["6569"]);
    (machine as unknown as { applyPortDevices(): void }).applyPortDevices();
    const pots = () => {
      runtime.exports.c64Run(1100);
      return [runtime.exports.c64Peek(0xd419), runtime.exports.c64Peek(0xd41a)];
    };
    return { machine, runtime, pots, pb: () => runtime.exports.c64Peek(0xdc01), pa: () => runtime.exports.c64Peek(0xdc00) };
  }

  it("has nothing on the POT lines with joysticks (the default)", async () => {
    const { machine, pots } = await machineWith();
    machine.mousePacket(0, 20, 20, 0);
    expect(pots()).toEqual([0xff, 0xff]);
  });

  it("turns port 1's paddles with the mouse, up and right raising the counts, the buttons their fire", async () => {
    const { machine, pots, pb } = await machineWith({ [MC_C64_PORT1_DEVICE]: "paddles" });
    expect(pots()).toEqual([128, 128]);
    machine.mousePacket(0, 10, -5, 0);
    expect(pots()).toEqual([138, 123]);
    machine.mousePacket(0, 500, 0, 0);
    expect(pots()[0]).toBe(255);
    machine.mousePacket(MOUSE_LEFT | MOUSE_RIGHT, 0, 0, 0);
    expect(pb() & 0x0c).toBe(0); // --- the left and right lines: the paddles' fire buttons
  });

  it("moves a 1351 on port 2 once it has synchronised, left button fire and right button up", async () => {
    const { machine, pots, pa } = await machineWith({ [MC_C64_PORT2_DEVICE]: "mouse" });
    machine.mousePacket(0, 3, 5, 0);
    pots(); // --- the 1351 needs a few discharges
    pots();
    expect(pots()).toEqual([c1351Count(131), c1351Count(133)]);
    machine.mousePacket(MOUSE_RIGHT, 0, 0, 0);
    expect(pa() & 0x11).toBe(0x10);
    machine.mousePacket(MOUSE_LEFT, 0, 0, 0);
    expect(pa() & 0x11).toBe(0x01);
  });

  it("plugs a device in live, and counts the CPU's POT reads for the host's pointer", async () => {
    const { machine, pots, runtime } = await machineWith();
    await machine.executeCustomCommand("portDevice:1:paddles");
    machine.mousePacket(0, 0, 0, 0);
    expect(pots()).toEqual([128, 128]);
    expect(machine.mousePortReadCount()).toBe(runtime.exports.c64GetPotReads());
  });

  it("puts a 1351's position modulo 64 in bits 6-1, inside $40-$BF", () => {
    expect([0, 31, 32, 63, 64, -1].map(c1351Count)).toEqual([0x80, 0xbe, 0x40, 0x7e, 0x80, 0x7e]);
  });
});
