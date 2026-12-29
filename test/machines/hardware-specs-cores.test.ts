import { createTec1gSession } from "../harness/tec1g";
import { createMbc2Session } from "../harness/mbc2";
import { createRc2014Session } from "../harness/rc2014";
import { TEC1G_MON3_ROM } from "@emu/machines/tec1g/Tec1gRoms";
import { readFileSync } from "node:fs";
import { MI_C64, MI_VIC20 } from "@common/machines/constants";
import { createC64Machine } from "../harness/c64/machine";
import { createVic20Machine } from "../harness/vic20/machine";
import { VIC20_PROFILES } from "@emu/machines/commodore/vic20/vic20Profiles";
import { C64_PROFILES } from "@emu/machines/commodore/c64/c64Profiles";
import { RC2014_PROFILES } from "@emu/machines/rc2014/rc2014Profiles";
import { describe, expect, it } from "vitest";

import { machineRegistry } from "@common/machines/machine-registry";
import { getHardwareSpec } from "@common/machines/hardware-specs";
import { ZxSpectrum48WasmV2Machine } from "@emu/machines/zxSpectrum48/ZxSpectrum48WasmV2Machine";
import { ZxSpectrum128WasmV2Machine } from "@emu/machines/zxSpectrum128/ZxSpectrum128WasmV2Machine";
import { buildSp48Wasm, productionOutput as sp48Wasm } from "../../dev/scripts/build-sp48-wasm.cjs";
import { buildSp128Wasm, productionOutput as sp128Wasm } from "../../dev/scripts/build-sp128-wasm.cjs";
import { TimexWasmV2Machine } from "@emu/machines/timex/TimexWasmV2Machine";
import { ScorpionWasmV2Machine } from "@emu/machines/zxSpectrum128/ScorpionWasmV2Machine";
import { buildTimexWasm, productionOutput as timexWasm } from "../../dev/scripts/build-timex-wasm.cjs";
import { Ht1080zWasmV2Machine } from "@emu/machines/ht1080z/Ht1080zWasmV2Machine";
import { HT1080Z_MODELS } from "@emu/machines/ht1080z/ht1080zMachineInfo";
import { MI_HT1080Z } from "@common/machines/constants";
import { buildHt1080zWasm, productionOutput as ht1080zWasm } from "../../dev/scripts/build-ht1080z-wasm.cjs";
import { TvcWasmV2Machine } from "@emu/machines/tvc/TvcWasmV2Machine";
import { TVC_MODELS } from "@emu/machines/tvc/tvcMachineInfo";
import { MI_TVC } from "@common/machines/constants";
import { buildTvcWasm, productionOutput as tvcWasm } from "../../dev/scripts/build-tvc-wasm.cjs";
import { EpWasmV2Machine } from "@emu/machines/enterprise/EpWasmV2Machine";
import { EP_MODELS } from "@emu/machines/enterprise/epMachineInfo";
import { MI_ENTERPRISE } from "@common/machines/constants";
import { buildEpWasm, productionOutput as epWasm } from "../../dev/scripts/build-ep-wasm.cjs";
import { SamWasmV2Machine } from "@emu/machines/samcoupe/SamWasmV2Machine";
import { SAM_MODELS } from "@emu/machines/samcoupe/samMachineInfo";
import { MI_SAM_COUPE } from "@common/machines/constants";
import { buildSamWasm, productionOutput as samWasm } from "../../dev/scripts/build-sam-wasm.cjs";
import { MI_SOUTHERN_CROSS } from "@common/machines/constants";
import { SC_MODELS } from "@emu/machines/southernCross/scMachineInfo";
import { SC_FRONT_PANEL } from "@emu/machines/southernCross/scFrontPanel";
import { TEC1_MODELS } from "@emu/machines/tec1/tec1MachineInfo";
import { createTec1Session } from "../harness/tec1";
import { createScSession } from "../harness/southernCross";

/*
 * The hardware sheet's figures against the running cores, for the machines that only report their
 * timing once their WASM core is loaded (plan §5.1b). E2E tier: `build/e2e-tests.ts`.
 */

class Sp48 extends ZxSpectrum48WasmV2Machine {
  protected override async loadRomFromResource(): Promise<Uint8Array> {
    return new Uint8Array(0x4000);
  }
}
class Sp128 extends ZxSpectrum128WasmV2Machine {
  protected override async loadRomFromResource(): Promise<Uint8Array> {
    return new Uint8Array(0x4000);
  }
}

class Scorpion extends ScorpionWasmV2Machine {
  protected override async loadRomFromResource(): Promise<Uint8Array> {
    return new Uint8Array(0x4000);
  }
}

class Timex extends TimexWasmV2Machine {
  protected override async loadRomFromResource(): Promise<Uint8Array> {
    return new Uint8Array(0x4000);
  }
}

class Ht1080z extends Ht1080zWasmV2Machine {
  protected override async loadRomFromResource(): Promise<Uint8Array> {
    return new Uint8Array(0x3000);
  }
}

/** @param pixelScale Buffer pixels per Spectrum pixel (the sheet gives the raster in Spectrum pixels) */
async function expectMatches(machine: any, machineId: string, modelId?: string, pixelScale = 1) {
  await machine.setup();
  const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === machineId)!, modelId)!;
  expect(spec.clockHz).toBe(machine.baseClockFrequency);
  expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
  expect([spec.display.rasterWidth, spec.display.rasterHeight]).toEqual([
    machine.screenWidthInPixels / pixelScale,
    machine.screenHeightInPixels
  ]);
}

describe("hardware specs against the cores", () => {
  it.each(["pal", "ntsc", "pal-16k"])("ZX Spectrum 48K %s", async (modelId) => {
    buildSp48Wasm();
    const model = machineRegistry.find((m) => m.machineId === "sp48")!.models!.find((m) => m.modelId === modelId)!;
    const machine = new Sp48(model, model.config, {
      artifactName: "machine-v2.wasm",
      readArtifact: async () => readFileSync(sp48Wasm)
    });
    await expectMatches(machine, "sp48", modelId);
  });

  it("ZX Spectrum 128K (no model: a project from before the models)", async () => {
    buildSp128Wasm();
    const machine = new Sp128(undefined, undefined, {
      artifactName: "machine-128-v2.wasm",
      readArtifact: async () => readFileSync(sp128Wasm)
    });
    await expectMatches(machine, "sp128");
  });

  it.each(["sp128", "pentagon"])("ZX Spectrum 128K machine, model %s", async (modelId) => {
    buildSp128Wasm();
    const model = machineRegistry.find((m) => m.machineId === "sp128")!.models!.find((m) => m.modelId === modelId)!;
    const machine = new Sp128(model, model.config, {
      artifactName: "machine-128-v2.wasm",
      readArtifact: async () => readFileSync(sp128Wasm)
    });
    await expectMatches(machine, "sp128", modelId);
  });

  it.each(["tc2048", "tc2068", "ts2068"])("Timex %s (the 704-wide buffer is the 352-pixel raster at two pixels each)", async (modelId) => {
    buildTimexWasm();
    const model = machineRegistry.find((m) => m.machineId === "timex")!.models!.find((m) => m.modelId === modelId)!;
    const machine = new Timex(model, model.config, {
      artifactName: "machine-timex.wasm",
      readArtifact: async () => readFileSync(timexWasm)
    });
    await expectMatches(machine, "timex", modelId, 2);
  });

  it("Scorpion ZS-256", async () => {
    buildSp128Wasm();
    const model = machineRegistry.find((m) => m.machineId === "scorpion")!.models![0];
    const machine = new Scorpion(model, model.config, {
      artifactName: "machine-scorpion.wasm",
      readArtifact: async () => readFileSync(sp128Wasm)
    });
    await expectMatches(machine, "scorpion", model.modelId);
  });

  it.each(HT1080Z_MODELS.map((m) => m.modelId!))("HT-1080Z %s", async (modelId) => {
    buildHt1080zWasm();
    const model = HT1080Z_MODELS.find((m) => m.modelId === modelId)!;
    const machine = new Ht1080z(MI_HT1080Z, model, undefined, undefined, {
      readArtifact: async () => readFileSync(ht1080zWasm)
    });
    await expectMatches(machine, MI_HT1080Z, modelId);
  });

  it.each(TVC_MODELS.map((m) => m.modelId!))("Videoton TVC %s", async (modelId) => {
    buildTvcWasm();
    const model = TVC_MODELS.find((m) => m.modelId === modelId)!;
    // --- The ROMs from the shipped files, as the harness reads them
    const machine = new (class extends TvcWasmV2Machine {
      protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
        return new Uint8Array(readFileSync(`src/public/roms/${romName}.rom`));
      }
    })(MI_TVC, model, model.config, undefined, { readArtifact: async () => readFileSync(tvcWasm) });
    await expectMatches(machine, MI_TVC, modelId);
  });

  it.each(EP_MODELS.map((m) => m.modelId!))("Enterprise %s", async (modelId) => {
    buildEpWasm();
    const model = EP_MODELS.find((m) => m.modelId === modelId)!;
    const machine = new (class extends EpWasmV2Machine {
      protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
        return new Uint8Array(readFileSync(`src/public/roms/${romName}.rom`));
      }
    })(MI_ENTERPRISE, model, model.config, undefined, { readArtifact: async () => readFileSync(epWasm) });
    await expectMatches(machine, MI_ENTERPRISE, modelId);
  });

  it.each(SAM_MODELS.map((m) => m.modelId!))("SAM Coupé %s", async (modelId) => {
    buildSamWasm();
    const model = SAM_MODELS.find((m) => m.modelId === modelId)!;
    const machine = new (class extends SamWasmV2Machine {
      protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
        return new Uint8Array(readFileSync(`src/public/roms/${romName}.rom`));
      }
    })(MI_SAM_COUPE, model, model.config, undefined, { readArtifact: async () => readFileSync(samWasm) });
    await expectMatches(machine, MI_SAM_COUPE, modelId);
  });

  // --- No raster: the spec counts the front panel's digits (`led`); the picture is the panel's raster
  it("Southern Cross", async () => {
    const machine: any = (await createScSession()).machine;
    const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === MI_SOUTHERN_CROSS)!, SC_MODELS[0].modelId)!;
    expect(spec.clockHz).toBe(machine.baseClockFrequency);
    expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
    expect(spec.display.kind).toBe("led");
    const digits = SC_FRONT_PANEL.elements.flatMap((e) => (e.kind === "digitGroup" ? e.digits : []));
    expect(digits.length).toBe(spec.display.rasterWidth);
    expect([machine.screenWidthInPixels, machine.screenHeightInPixels]).toEqual([SC_FRONT_PANEL.raster.width, SC_FRONT_PANEL.raster.height]);
  });

  it.each(TEC1_MODELS.map((m) => m.modelId))("TEC-1 %s", async (modelId) => {
    const machine: any = (await createTec1Session({ model: modelId as any })).machine;
    const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === "tec1")!, modelId)!;
    expect(spec.clockHz).toBe(machine.baseClockFrequency);
    expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
    expect(spec.display.kind).toBe("led");
    expect(spec.rom.map((r) => r.id)).toEqual([machine.monitor.rom]);
    expect([machine.screenWidthInPixels, machine.screenHeightInPixels]).toEqual([
      machine.frontPanel.raster.width,
      machine.frontPanel.raster.height
    ]);
  });

  it("TEC-1G", async () => {
    const machine: any = (await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false })).machine;
    const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === "tec1g")!, "tec1g")!;
    expect(spec.clockHz).toBe(machine.baseClockFrequency);
    expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
    expect(spec.display.kind).toBe("led");
    expect(spec.rom.map((r) => r.id)).toEqual([TEC1G_MON3_ROM.name]);
    expect([machine.screenWidthInPixels, machine.screenHeightInPixels]).toEqual([
      machine.frontPanel.raster.width,
      machine.frontPanel.raster.height
    ]);
  });

  it.each(RC2014_PROFILES.map((p) => [p.modelId, p] as const))("RC2014 %s", async (modelId, profile) => {
    const machine: any = (await createRc2014Session({ model: modelId })).machine;
    const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === "rc2014")!, modelId)!;
    expect(spec.clockHz).toBe(machine.baseClockFrequency);
    expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
    expect(spec.standard).toBe("VT100");
    // --- The Zed Pro's ROM is the user's file
    expect(spec.rom).toEqual(profile.runsMonitor ? [{ id: "rc2014-scm10", kb: 8 }] : []);
    expect(spec.ramKb).toBe(machine.profile.ramKb);
    expect([spec.display.rasterWidth, spec.display.rasterHeight]).toEqual([machine.screenWidthInPixels, machine.screenHeightInPixels]);
  });

  it("Z80-MBC2", async () => {
    const machine: any = (await createMbc2Session()).machine;
    const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === "mbc2")!, "mbc2")!;
    expect(spec.clockHz).toBe(machine.baseClockFrequency);
    expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
    expect(spec.standard).toBe("VT100");
    expect(spec.rom).toEqual([]);
    expect([spec.display.rasterWidth, spec.display.rasterHeight]).toEqual([machine.screenWidthInPixels, machine.screenHeightInPixels]);
  });

  it.each(C64_PROFILES.map((p) => p.modelId))("Commodore 64 %s", async (modelId) => {
    // --- The harness's machine is set up already (the real ROMs); `expectMatches` would set it up again
    const machine: any = await createC64Machine({}, modelId);
    const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === MI_C64)!, modelId)!;
    expect(spec.clockHz).toBe(machine.baseClockFrequency);
    expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
    expect([spec.display.rasterWidth, spec.display.rasterHeight]).toEqual([machine.screenWidthInPixels, machine.screenHeightInPixels]);
  });

  it.each(VIC20_PROFILES.map((p) => p.modelId))("VIC-20 %s", async (modelId) => {
    const machine: any = await createVic20Machine({}, modelId);
    const spec = getHardwareSpec(machineRegistry.find((m) => m.machineId === MI_VIC20)!, modelId)!;
    expect(spec.clockHz).toBe(machine.baseClockFrequency);
    expect(spec.timing.perFrame).toBe(machine.tactsInFrame);
    expect([spec.display.rasterWidth, spec.display.rasterHeight]).toEqual([machine.screenWidthInPixels, machine.screenHeightInPixels]);
  });
});
