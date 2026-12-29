import { describe, expect, it } from "vitest";

import { MachineControllerState } from "@abstractions/MachineControllerState";
import type { MachineConfigSet } from "@common/machines/info-types";
import { MC_VIC20_RAM, MI_VIC20 } from "@common/machines/constants";
import { MEDIA_DISK_A, MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { AUDIO_SAMPLE_RATE } from "@emu/machines/machine-props";
import type { Vic20CartImage } from "@emu/machines/commodore/vic20/Vic20CartFile";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";
import { VIC20_RAM_BLK1, VIC20_RAM_BLK2, VIC20_RAM_BLK5 } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { readWasmLayout } from "@emu/machines/state/wasmLayout";
import { loadMachineStateFile, saveMachineStateFile, type MachineStatePorts } from "@renderer/appEmu/machines/machineStateFile";

import { testDisk } from "../drive-hw/test-disk";
import { expectSameBytes } from "../expectBytes";
import { bootMachineToBasic, createVic20Machine, machineImage, machineScreenText, runMachineFrames } from "../harness/vic20/machine";

/*
 * The VIC-20's Klive state files (`dev/plans/commodore/VIC20.md` step 9j). The machine-wide determinism proof is in
 * `test/wasm/state/machine-state-determinism.test.ts`; here: what a state leaves out, and its identity. The RAM
 * expansion is the machine's configuration, so loading a state rebuilds a machine that has another one; the
 * cartridge's ROM and blocks are in the image, so a state brings its own cartridge.
 */

/** Voice 3 and the noise at full volume, the pitch swept: at $1400, free on the unexpanded machine */
const SWEEP = [
  0xa9, 0x0f, 0x8d, 0x0e, 0x90, // LDA #$0F / STA $900E
  0xee, 0x00, 0x15, // loop: INC $1500
  0xad, 0x00, 0x15, // LDA $1500
  0x09, 0x80, // ORA #$80
  0x8d, 0x0c, 0x90, // STA $900C
  0x8d, 0x0d, 0x90, // STA $900D
  0x4c, 0x05, 0x14 // JMP loop
];

async function playing(modelId?: string): Promise<Vic20WasmV2Machine> {
  const m = bootMachineToBasic(await createVic20Machine({}, modelId));
  SWEEP.forEach((byte, i) => m.doWriteMemory(0x1400 + i, byte));
  m.pc = 0x1400;
  return m;
}

/** An autostart ROM at $A000 that writes `mark` to $1000 for ever */
function cartridge(mark: number): Vic20CartImage {
  const data = new Uint8Array(0x2000).fill(0xff);
  data.set([0x09, 0xa0, 0x09, 0xa0, 0x41, 0x30, 0xc3, 0xc2, 0xcd, 0xa9, mark, 0x8d, 0x00, 0x10, 0x4c, 0x09, 0xa0]);
  return { name: `CART${mark}`, chips: [{ address: 0xa000, data }] };
}

describe("VIC-20 state files", () => {
  it("are stamped with the core's layout, the sound output volatile", async () => {
    const layout = readWasmLayout((await createVic20Machine()).runtime!.module)!;
    expect(layout.fingerprint).toMatch(/^[0-9a-f]{32}$/);
    const volatile = layout.volatile.map((v) => v.symbol);
    expect(volatile).toEqual(expect.arrayContaining(["vic20AudioSamples", "vic20Output", "vic20Capture"]));
    for (const kept of ["vic20Vic", "vic20Disk8", "vic20RamBlocks", "vic20CartBlocks", "vic20CartRom"]) expect(volatile).not.toContain(kept);
  });

  it("keep the sound output's host settings out: changed mid-run, the images stay equal", async () => {
    const a = await playing();
    const b = await playing();
    a.setMachineProperty(AUDIO_SAMPLE_RATE, 48000);
    b.setMachineProperty(AUDIO_SAMPLE_RATE, 44100);
    runMachineFrames(a, 5);
    a.audioMixer.setAudioChannelGain(a.audioMixer.getAudioChannels()[0].id, 0.25);
    a.audioMixer.setAudioTapsEnabled(true);
    runMachineFrames(a, 5);
    a.setMachineProperty(AUDIO_SAMPLE_RATE, 22050);
    runMachineFrames(a, 5);
    runMachineFrames(b, 15);
    expect(a.getAudioSamples().some((s) => Math.abs(s.left) > 0.001)).toBe(true);
    expectSameBytes(machineImage(a), machineImage(b), "the images");
  });

  it.each(["vic20-pal", "vic20-ntsc"])("load into another machine, which runs on as the first one does (%s)", async (modelId) => {
    const a = await playing(modelId);
    const b = bootMachineToBasic(await createVic20Machine({}, modelId));
    runMachineFrames(a, 7);
    const saved = a.saveMachineState();
    runMachineFrames(a, 10);
    b.loadMachineState(saved);
    runMachineFrames(b, 10);
    expect([b.pc, b.a, b.x, b.y, b.s, b.p, b.tacts]).toEqual([a.pc, a.a, a.x, a.y, a.s, a.p, a.tacts]);
    expectSameBytes(machineImage(b), machineImage(a), "the images");
  });

  it("bring their disk detached: the guest's writes to it are not written back to any file", async () => {
    const withDisk = async () => {
      const m = await createVic20Machine();
      m.setMachineProperty(MEDIA_DISK_A, testDisk());
      bootMachineToBasic(m);
      runMachineFrames(m, 200);
      return m;
    };
    const save = (m: Vic20WasmV2Machine) => {
      m.typeText('10 PRINT"SAVED"\rSAVE"NEWPROG",8\r');
      let image: Uint8Array | undefined;
      for (let frame = 0; frame < 900 && !image; frame++) {
        runMachineFrames(m, 1);
        image = (m as unknown as { disks: { publish(force: boolean): Uint8Array | undefined } }).disks.publish(false);
      }
      return image;
    };
    // --- The control: a machine's own disk is written back when the motor stops
    expect(save(await withDisk()), "the control's write-back").toBeDefined();
    const b = await withDisk();
    b.loadMachineState((await withDisk()).saveMachineState());
    expect(save(b), "a detached disk's write-back").toBeUndefined();
    const x = b.runtime!.exports;
    x.vic20DiskFlush();
    expect(Array.from({ length: 84 }, (_, t) => x.vic20DiskIsDirty(t)).some(Boolean), "a written track").toBe(true);
  });

  it("bring their cartridge, which a hard reset starts again; the media store's comes back with a change there", async () => {
    const a = await createVic20Machine();
    a.setMachineProperty(MEDIA_VIC20_CARTRIDGE, cartridge(1));
    a.hardReset();
    runMachineFrames(a, 200);
    expect(a.doReadMemory(0x1000)).toBe(1);
    // --- B has another cartridge from its own file
    const b = await createVic20Machine();
    b.setMachineProperty(MEDIA_VIC20_CARTRIDGE, cartridge(2));
    b.hardReset();
    runMachineFrames(b, 200);
    b.loadMachineState(a.saveMachineState());
    expect([b.cartridgeBlocks, b.doReadMemory(0xa00a), b.doReadMemory(0x1000)]).toEqual([VIC20_RAM_BLK5, 1, 1]);
    b.hardReset();
    runMachineFrames(b, 200);
    expect(b.doReadMemory(0x1000)).toBe(1);
    // --- A state without one empties the port
    b.loadMachineState(bootMachineToBasic(await createVic20Machine()).saveMachineState());
    expect(b.cartridgeBlocks).toBe(0);
    b.hardReset();
    expect(machineScreenText(bootMachineToBasic(b))).toContain("3583 BYTES FREE");
    b.setMachineProperty(MEDIA_VIC20_CARTRIDGE, cartridge(2));
    b.hardReset();
    runMachineFrames(b, 200);
    expect(b.doReadMemory(0x1000)).toBe(2);
  });
});

describe("a VIC-20 state file's identity", () => {
  /** The machine service's part: one machine, rebuilt on a new model or configuration */
  function emulator(first: { machine: Vic20WasmV2Machine; modelId: string; config: MachineConfigSet }) {
    let current = first;
    const rebuilds: [string | undefined, MachineConfigSet | undefined][] = [];
    const controller = {
      state: MachineControllerState.Paused,
      isDebugging: false,
      start: async () => {},
      startDebug: async () => {},
      restoreState: async (restore: () => void) => restore(),
      get machine() {
        return current.machine;
      }
    };
    const ports = {
      getMachineController: () => controller,
      getEmulatorState: () => ({ machineId: MI_VIC20, modelId: current.modelId, config: current.config }),
      setMachineType: async (_id: string, modelId: string, config: MachineConfigSet) => {
        rebuilds.push([modelId, config]);
        current = { machine: await createVic20Machine(config, modelId), modelId, config };
        return true;
      },
      getMediaFiles: () => ({})
    } as unknown as MachineStatePorts;
    return { ports, rebuilds, machine: () => current.machine };
  }

  async function booted(modelId: string, config: MachineConfigSet) {
    return emulator({ machine: bootMachineToBasic(await createVic20Machine(config, modelId)), modelId, config });
  }

  it("the RAM expansion: a machine with another one is rebuilt with the state's, and keeps it at a hard reset", async () => {
    const ram = { [MC_VIC20_RAM]: VIC20_RAM_BLK1 | VIC20_RAM_BLK2 };
    const from = await booted("vic20-pal", ram);
    from.machine().doWriteMemory(0x5000, 0x5a);
    const { bytes } = await saveMachineStateFile(from.ports, { kliveVersion: "0.0.0" });

    const to = await booted("vic20-pal", {});
    const result = await loadMachineStateFile(to.ports, "s.kls", bytes, "run");
    expect([result.rebuilt, to.rebuilds]).toEqual([true, [["vic20-pal", ram]]]);
    const m = to.machine();
    expect([m.runtime!.exports.vic20GetRamBlocks(), m.doReadMemory(0x5000)]).toEqual([ram[MC_VIC20_RAM], 0x5a]);
    m.hardReset();
    expect(machineScreenText(bootMachineToBasic(m))).toContain("19967 BYTES FREE");

    // --- The same machine again: nothing to rebuild
    expect((await loadMachineStateFile(to.ports, "s.kls", bytes, "run")).rebuilt).toBe(false);
  });

  it("the model: an NTSC state makes the machine an NTSC one", async () => {
    const from = await booted("vic20-ntsc", {});
    const { bytes } = await saveMachineStateFile(from.ports, { kliveVersion: "0.0.0" });
    const to = await booted("vic20-pal", {});
    await loadMachineStateFile(to.ports, "s.kls", bytes, "run");
    expect(to.rebuilds.map(([modelId]) => modelId)).toEqual(["vic20-ntsc"]);
    expect(to.machine().runtime!.exports.vic20GetFrameCycles()).toBe(from.machine().runtime!.exports.vic20GetFrameCycles());
  });
});
