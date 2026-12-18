import { describe, expect, it, vi } from "vitest";

import { MachineControllerState } from "@common/abstractions/MachineControllerState";
import { MC_SCREEN_SIZE, MC_Z88_INTROM, MC_Z88_SLOT3 } from "@common/machines/constants";
import { machineRegistry } from "@common/machines/machine-registry";
import { CardIds } from "@emu/machines/z88/CardIds";
import type { IMachineController } from "@renderer/abstractions/IMachineController";
import { applyZ88LcdSize } from "@renderer/appEmu/machines/z88Lcd";

import { createZ88Session, type Z88TestSession } from "../harness/z88";

/*
 * Changing the Z88's LCD resolution (Settings › Machine › LCD resolution) hard-resets the running
 * machine but leaves its ROM and its cards alone. It used to rebuild the machine from the model's
 * default configuration: the ROM went back to the model's, the cards came out of their slots, and a
 * flash card lost what OZ had written into it.
 */

const SLOT3 = 0x30_0000;
const FLASH_CARD = { cardType: CardIds.AMDF29F040B, size: 512 };

const oz50Config = () =>
  machineRegistry.find((m) => m.machineId === "z88")!.models.find((m) => m.modelId === "OZ50")!.config;

/** Programs one byte of the AMD flash card in slot 3 through the bus, as OZ does */
function programSlot3Flash(s: Z88TestSession, offset: number, value: number): void {
  s.out(0xd3, 0xc0); // --- SR3: slot 3's first bank at $C000
  s.poke(0xc555, 0xaa).poke(0xc2aa, 0x55).poke(0xc555, 0xa0).poke(0xc000 + offset, value);
  s.runFrames(2);
}

/** The pieces of the emulator `applyZ88LcdSize` works with, around a harness session */
function emulatorOf(s: Z88TestSession, config: Record<string, any>, state: MachineControllerState) {
  let appState = { emulatorState: { machineId: "z88", modelId: "OZ50", config } };
  const store = {
    getState: () => appState,
    dispatch: vi.fn((action: { type: string; payload: { value: any } }) => {
      if (action.type === "SET_MACHINE_CONFIG") {
        appState = { emulatorState: { ...appState.emulatorState, config: action.payload.value } };
      }
    })
  };
  const controller = {
    machine: s.machine,
    state,
    restart: vi.fn(async () => {
      await s.machine.hardReset();
    }),
    clearHistoryCursor: vi.fn()
  };
  return {
    store,
    controller,
    apply: (size: string) =>
      applyZ88LcdSize(store as any, controller as unknown as IMachineController, size),
    config: () => appState.emulatorState.config
  };
}

describe("Z88: changing the LCD resolution", () => {
  async function runningMachineWithFlashCard() {
    const s = await createZ88Session({ model: "OZ50", rom: "model" });
    s.runFrames(400);
    await s.plugCard(3, FLASH_CARD);
    programSlot3Flash(s, 0x100, 0x42);
    expect(s.physPeek(SLOT3 + 0x100)).toBe(0x42);
    const config = { ...oz50Config(), [MC_Z88_INTROM]: "z88v50b", [MC_Z88_SLOT3]: FLASH_CARD };
    return { s, config };
  }

  it("shows the new LCD size", async () => {
    const { s, config } = await runningMachineWithFlashCard();
    expect([s.lcdWidth, s.lcdHeight]).toEqual([640, 64]);

    const emu = emulatorOf(s, config, MachineControllerState.Running);
    await emu.apply("640x200");

    expect([s.lcdWidth, s.lcdHeight]).toEqual([640, 200]);
  }, 60_000);

  it("keeps the ROM and the cards in their slots, and only the LCD size changes in the configuration", async () => {
    const { s, config } = await runningMachineWithFlashCard();
    const romBefore = Array.from({ length: 256 }, (_, i) => s.physPeek(i * 0x800));

    const emu = emulatorOf(s, config, MachineControllerState.Running);
    await emu.apply("640x480");

    expect(emu.config()).toEqual({ ...config, [MC_SCREEN_SIZE]: "640x480" });
    expect(Array.from({ length: 256 }, (_, i) => s.physPeek(i * 0x800))).toEqual(romBefore);
  }, 60_000);

  it("keeps what was written into a flash card", async () => {
    const { s, config } = await runningMachineWithFlashCard();

    const emu = emulatorOf(s, config, MachineControllerState.Running);
    await emu.apply("640x256");

    expect(s.physPeek(SLOT3 + 0x100)).toBe(0x42);
  }, 60_000);

  it("hard-resets a running machine", async () => {
    const { s, config } = await runningMachineWithFlashCard();

    const emu = emulatorOf(s, config, MachineControllerState.Running);
    await emu.apply("640x320");

    expect(emu.controller.restart).toHaveBeenCalledTimes(1);
    expect(emu.controller.clearHistoryCursor).toHaveBeenCalled();
    expect(s.registers().pc).toBe(0);
  }, 60_000);

  it("hard-resets a stopped machine without starting it", async () => {
    const { s, config } = await runningMachineWithFlashCard();

    const emu = emulatorOf(s, config, MachineControllerState.Stopped);
    await emu.apply("640x200");

    expect(emu.controller.restart).not.toHaveBeenCalled();
    expect(s.registers().pc).toBe(0);
    expect(s.lcdHeight).toBe(200);
    expect(s.physPeek(SLOT3 + 0x100)).toBe(0x42);
  }, 60_000);

  it("answers false and changes nothing when the live machine is not a Z88", async () => {
    const { s, config } = await runningMachineWithFlashCard();
    const emu = emulatorOf(s, config, MachineControllerState.Running);
    const notZ88 = { ...emu.controller, machine: { machineId: "sp48" } };

    const applied = await applyZ88LcdSize(emu.store as any, notZ88 as unknown as IMachineController, "640x200");

    expect(applied).toBe(false);
    expect(emu.store.dispatch).not.toHaveBeenCalled();
    expect(emu.controller.restart).not.toHaveBeenCalled();
  }, 60_000);
});
