import { describe, expect, it } from "vitest";

import type { Channel, RequestMessage, ResponseMessage } from "@messaging/messages-core";
import { processMainToEmuMessages } from "@renderer/appEmu/MainToEmuProcessor";
import createAppStore from "@state/store";
import { withAdvancedDebugging } from "../advanced-debugging-helper";
import { MachineController } from "@emu/machines/MachineController";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { MessengerBase } from "@messaging/MessengerBase";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import type { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";

import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";

/*
 * Drive 8 as the debug target through the real machine controller (`dev/plans/commodore/IDE_INTEGRATION.md`
 * step 7g): with reverse debugging on, as in the IDE, a drive breakpoint stops the run and Step Into then runs
 * the drive's instruction there. A pause leaves the drive inside an instruction, its PC already at the next one
 * ($EC2D while $EC2B runs): the run first finishes it, or the breakpoint "stopped" there at once and the step only
 * finished the instruction in flight.
 */

class ResolvingMessenger extends MessengerBase {
  protected send(message: RequestMessage): void {
    if (message.correlationId != null) {
      this.processResponse({ type: "ApiMethodResponse", correlationId: message.correlationId, result: undefined });
    }
  }
  get requestChannel(): Channel {
    return "EmuToMain";
  }
  get responseChannel(): Channel {
    return "EmuToMainResponse";
  }
}

async function waitFor(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 400_000; i++) {
    if (done()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

describe("drive 8 through the controller", () => {
  it("Step Into after a drive breakpoint's stop runs the drive's instruction there", async () => {
    const machine = bootMachineToBasic(await createC64Machine()) as C64WasmV2Machine;
    const controller = new MachineController(
      withAdvancedDebugging(createAppStore("test-drive-step")),
      new ResolvingMessenger(),
      machine as never
    );
    const ds = new DebugSupport(undefined, []);
    connectConditionSupport(ds, machine as never);
    machine.executionContext.debugSupport = ds;
    controller.debugSupport = ds;
    controller.state = MachineControllerState.Paused;
    const paused = () => controller.state === MachineControllerState.Paused;
    const drivePc = () => machine.getCpuStateOf(1)!.pc;

    // --- A debug run first, as the IDE check's earlier sections leave a timeline behind
    const startFrame = machine.frames;
    await controller.startDebug();
    await waitFor(() => machine.frames - startFrame >= 30, "30 frames");
    await controller.pause();
    await waitFor(paused, "the pause");

    machine.setDebugTarget(1);
    for (const target of [0xec2d, 0xec3b]) {
      ds.addBreakpoint({ address: target, cpuIndex: 1, exec: true });
      await controller.startDebug();
      await waitFor(paused, "the drive breakpoint");
      expect(drivePc()).toBe(target);
      ds.removeBreakpoint({ address: target, cpuIndex: 1, exec: true });
      const before = machine.getCpuStateOf(1)!.tacts;
      await controller.stepInto();
      await waitFor(paused, "the step");
      const after = machine.getCpuStateOf(1)!;
      expect(after.tacts - before, `$${target.toString(16)}`).toBeGreaterThanOrEqual(2);
      expect(after.pc, `$${target.toString(16)}`).not.toBe(target);
    }
  });

  it("reads drive 8's memory for its panels and its breakpoints' instructions", async () => {
    const machine = bootMachineToBasic(await createC64Machine()) as C64WasmV2Machine;
    const store = createAppStore("test-drive-memory");
    const messenger = new ResolvingMessenger();
    const controller = new MachineController(store, messenger, machine as never);
    const ds = new DebugSupport(undefined, []);
    controller.debugSupport = ds;
    const request = async (method: string, args: unknown[]) =>
      ((await processMainToEmuMessages({ type: "ApiMethodRequest", method, args }, store, messenger, {
        machineService: { getMachineController: () => controller }
      } as never)) as ResponseMessage & { result?: any }).result;

    // --- $EC2D: BPL ($10) in the 1541's DOS ROM, LDX zp,Y ($B6) in the C64's KERNAL
    const drive = await request("getMemoryContents", [undefined, { cpuIndex: 1 }]);
    const c64 = await request("getMemoryContents", [undefined]);
    expect(drive.memory[0xec2d]).toBe(0x10);
    expect(c64.memory[0xec2d]).toBe(0xb6);
    expect(drive.pc).toBe(machine.getCpuStateOf(1)!.pc);

    ds.addBreakpoint({ address: 0xec2d, exec: true });
    ds.addBreakpoint({ address: 0xec2d, cpuIndex: 1, exec: true });
    const listed = await request("listBreakpoints", []);
    const firstByte = (cpuIndex: number) =>
      listed.memorySegments[listed.breakpoints.findIndex((bp: any) => (bp.cpuIndex ?? 0) === cpuIndex)][0];
    expect(firstByte(0)).toBe(0xb6);
    expect(firstByte(1)).toBe(0x10);
  });
});
