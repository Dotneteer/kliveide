import { describe, expect, it } from "vitest";

import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";
import { vicToCpuAddress } from "@emu/machines/commodore/vic20/Vic20DebugState";
import { MC_VIC20_PORT_DEVICE, MC_VIC20_RAM } from "@common/machines/constants";
import { VIC20_RAM_BLK1 } from "@emu/machines/commodore/vic20/vic20MachineInfo";

import { bootMachineToBasic, createVic20Machine, runMachineFrames } from "../harness/vic20/machine";

/*
 * What the VIC and VIA panels show (`dev/plans/commodore/VIC20.md`, step 9l; `Vic20DebugState.ts`): the KERNAL's own
 * settings at READY, what a program sets, and that looking changes nothing.
 */

/** The registers as the CPU reads them, through the bus */
const io = (m: Vic20WasmV2Machine, address: number) => m.doReadMemory(address);

/** Runs `program` in the tape buffer, followed by JMP * */
function run(m: Vic20WasmV2Machine, ...program: number[]): void {
  const end = 0x033c + program.length;
  [...program, 0x4c, end & 0xff, end >> 8].forEach((byte, i) => m.doWriteMemory(0x033c + i, byte));
  m.pc = 0x033c;
  runMachineFrames(m, 2);
  expect(m.pc).toBe(end);
}
/** One instruction, without the debugger */
const step = (m: Vic20WasmV2Machine) => (m as any).requireRuntime().exports.vic20ExecuteInstruction();
/** LDA # / STA for each address and value */
const stores = (...pairs: [number, number][]) => pairs.flatMap(([a, v]) => [0xa9, v, 0x8d, a & 0xff, a >> 8]);

describe("The VIC panel's state", () => {
  it("shows the KERNAL's text screen at READY, PAL", async () => {
    const s = bootMachineToBasic(await createVic20Machine()).getVic20VicState();
    expect([s.chipName, s.cyclesPerLine, s.linesPerFrame]).toEqual(["6561", 71, 312]);
    expect([s.originX, s.originY, s.columns, s.rows, s.tall]).toEqual([12, 38, 22, 23, false]);
    expect([s.screenAddress, s.colourAddress, s.charAddress, s.charRom]).toEqual([0x1e00, 0x9600, 0x8000, true]);
    // --- Cyan border, white background, not reversed
    expect([s.border, s.background, s.auxiliary, s.reversed]).toEqual([3, 1, 0, false]);
    expect([s.volume, ...s.voices.map((v) => v.on)]).toEqual([0, false, false, false, false]);
    expect([s.paddleX, s.paddleY]).toEqual([255, 255]);
    expect(s.paletteRgb).toHaveLength(16);
  });

  it("shows NTSC's geometry, and the screen where an 8K expansion moves it", async () => {
    const ntsc = bootMachineToBasic(await createVic20Machine({}, "vic20-ntsc")).getVic20VicState();
    expect([ntsc.chipName, ntsc.originX, ntsc.originY]).toEqual(["6560", 5, 25]);
    const m = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_RAM]: VIC20_RAM_BLK1 }));
    const s = m.getVic20VicState();
    expect([s.screenAddress, s.colourAddress]).toEqual([0x1000, 0x9400]);
    // --- The KERNAL keeps the screen's page in $0288
    expect(m.doReadMemory(0x0288) << 8).toBe(s.screenAddress);
  });

  it("agrees with the registers the CPU reads, wherever the beam is", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const s = m.getVic20VicState();
      expect(s.registers).toEqual(Array.from({ length: 16 }, (_, r) => io(m, 0x9000 + r)));
      expect(s.line).toBe((io(m, 0x9004) << 1) | (io(m, 0x9003) >> 7));
      expect(s.cycle).toBeLessThan(71);
      // --- The text's lines are 38 * 2 on, 23 rows of 8
      if (s.window === "runs" && s.cycle > 10 && s.cycle < 60) {
        expect(s.rowsLeft).toBe(23 - Math.floor((s.line - 76) / 8));
        expect(s.charLine).toBe((s.line - 76) % 8);
        expect(s.rowStart).toBe((23 - s.rowsLeft) * 22);
        expect(s.fetched).toBeLessThanOrEqual(22);
      }
      seen.add(s.window);
      for (let n = 0; n < 3; n++) step(m);
    }
    expect(seen).toContain("runs");
  });

  it("shows the sound, the colours and the addresses a program sets", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    run(m, 0x78, ...stores([0x900a, 0x80 | 100], [0x900c, 0xff], [0x900d, 0x80 | 27], [0x900e, 0x5a], [0x900f, 0xa6], [0x9005, 0xcd], [0x9003, 0x2f]));
    const s = m.getVic20VicState();
    // --- 1108405 Hz / 16 cycles / 27 steps / 16; the top value counts 128 steps
    expect(s.voices[0]).toMatchObject({ value: 100, on: true });
    expect(s.voices[0].frequencyHz).toBeCloseTo(1108405 / (16 * 27 * 16), 6);
    expect(s.voices[2].frequencyHz).toBeCloseTo(1108405 / (4 * 128 * 16), 6);
    expect(s.voices[3].frequencyHz).toBeCloseTo(1108405 / (2 * 100), 6);
    expect(s.voices[1].on).toBe(false);
    expect([s.volume, s.auxiliary, s.background, s.border, s.reversed]).toEqual([10, 5, 10, 6, true]);
    // --- $9005 = $CD: the screen at $1000 (plus $0200 from $9002), the characters at $1400
    expect([s.screenAddress, s.charAddress, s.charRom]).toEqual([0x1200, 0x1400, false]);
    expect([s.rows, s.tall]).toEqual([23, true]);
  });

  it("shows the paddles and a light pen", async () => {
    const paddles = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_PORT_DEVICE]: "paddles" }));
    paddles.mousePacket(0, -28, 72, 0);
    runMachineFrames(paddles, 2);
    const p = paddles.getVic20VicState();
    expect([p.paddleX, p.paddleY]).toEqual([100, 200]);
    const pen = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_PORT_DEVICE]: "lightpen" }));
    expect(pen.getVic20VicState().lightPenTaken).toBe(false);
    pen.setLightPen({ x: 0.5, y: 0.1, pressed: false });
    runMachineFrames(pen, 2);
    const s = pen.getVic20VicState();
    // --- The window's line 27 of 272 is the frame's 59
    expect(s.lightPenY).toBe(59 >> 1);
  });

  it("names the VIC's addresses as the CPU does", () => {
    expect([0x0000, 0x1000, 0x2000, 0x3e00].map(vicToCpuAddress)).toEqual([0x8000, 0x9000, 0x0000, 0x1e00]);
  });
});

describe("The VIA panel's state", () => {
  it("agrees with the registers the CPU reads at READY", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    for (const [index, base] of [
      [0, 0x9110],
      [1, 0x9120]
    ]) {
      const s = m.getVic20ViaState(index);
      expect(s.number).toBe(index + 1);
      expect([s.portB, s.ddrb, s.ddra, s.t1Counter, s.t1Latch, s.t2Counter, s.sr, s.acr, s.pcr, s.ifr, s.ier | 0x80, s.portA]).toEqual([
        io(m, base),
        io(m, base + 2),
        io(m, base + 3),
        io(m, base + 4) | (io(m, base + 5) << 8),
        io(m, base + 6) | (io(m, base + 7) << 8),
        io(m, base + 8) | (io(m, base + 9) << 8),
        io(m, base + 0xa),
        io(m, base + 0xb),
        io(m, base + 0xc),
        io(m, base + 0xd),
        io(m, base + 0xe),
        io(m, base + 0xf)
      ]);
    }
    // --- The jiffy clock runs on VIA 2's timer 1; RESTORE may interrupt through VIA 1's CA1
    expect(m.getVic20ViaState(1)).toMatchObject({ t1Mode: "continuous", ier: 0x40 });
    expect(m.getVic20ViaState(0).ier & 0x02).toBe(0x02);
  });

  it("shows a pressed joystick at once, and clears no flag", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    // --- SEI: the timer's flag stays set
    run(m, 0x78);
    const before = m.getVic20ViaState(1);
    expect(before.ifr & 0xc0).toBe(0xc0);
    expect(m.getVic20ViaState(1)).toEqual(before);
    expect(m.getVic20ViaState(0).portA & 0x20).toBe(0x20);
    m.setJoystickState("left", 0xffff);
    expect(m.getVic20ViaState(0).portA & 0x3c).toBe(0);
  });
});
