import { describe, expect, it } from "vitest";

import {
  validateWasmCpuContract,
  wasmCpuContract
} from "../../dev/scripts/check-wasm-cpu-contract.cjs";

describe("WASM machines: shared Z80/Z80N CPU contract", () => {
  it("requires every WASM machine artifact to be built around the shared CPU source", () => {
    const report = validateWasmCpuContract();

    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.shared.relativePath).toBe("src/emu/z80/wasm/z80.c");
    expect(report.sharedSpectrumDevices.map(device => [device.id, device.relativePath, device.ok])).toEqual([
      ["ula", "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-ula.c", true],
      ["keyboard", "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-keyboard.c", true],
      ["beeper", "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-beeper.c", true],
      ["ports", "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-ports.c", true],
      ["tape", "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-tape.c", true],
      ["psg", "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-psg.c", true],
      ["scld", "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-scld.c", true]
    ]);
    expect(report.models.map(model => [model.id, model.mode])).toEqual([
      ["sp48", "z80"],
      ["timex", "z80"],
      ["sp128", "z80"],
      ["spp3e", "z80"],
      ["zxnext", "z80n"],
      ["z88", "z80"],
      ["zx8081", "z80"],
      ["ht1080z", "z80"],
      ["tvc", "z80"],
      ["ep", "z80"],
      ["sam", "z80"],
      ["sc", "z80"],
      ["tec1", "z80"],
      ["tec1g", "z80"],
      ["mbc2", "z80"],
      ["rc2014", "z80"]
    ]);
    for (const model of report.models) {
      expect(model.sharedCpuSource).toBe(report.shared.relativePath);
      expect(model.artifactBytes).toBeGreaterThan(0);
    }
    expect(report.models.find(model => model.id === "sp48")?.sharedDeviceIncludes).toEqual([
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ula.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-beeper.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ports.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-tape.c"'
    ]);
    expect(report.models.find(model => model.id === "sp128")?.sharedDeviceIncludes).toContain(
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-psg.c"'
    );
    expect(report.models.find(model => model.id === "sp128")?.sharedDeviceIncludes).toContain(
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ports.c"'
    );
    expect(report.models.find(model => model.id === "spp3e")?.sharedDeviceIncludes).toContain(
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-psg.c"'
    );
    expect(report.models.find(model => model.id === "spp3e")?.sharedDeviceIncludes).not.toContain(
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ports.c"'
    );
    // --- The Cambridge Z88 shares the CPU but none of the Spectrum devices
    const z88 = report.models.find(model => model.id === "z88");
    expect(z88?.sharedDeviceIncludes).toEqual([]);
    expect(z88?.forbiddenIncludeFragments).toEqual(["zxSpectrum/wasm/common/"]);
    expect(z88?.ok).toBe(true);
    // --- The ZX80/ZX81 shares the CPU and the Sinclair keyboard matrix, nothing else of the Spectrum
    const zx8081 = report.models.find(model => model.id === "zx8081");
    expect(zx8081?.sharedDeviceIncludes).toEqual(['#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"']);
    expect(zx8081?.forbiddenIncludeFragments).toEqual(["zxSpectrum/wasm/common/"]);
    expect(zx8081?.allowedIncludeFragments).toEqual(["zxSpectrum/wasm/common/zx-spectrum-keyboard.c"]);
    expect(zx8081?.ok).toBe(true);
    // --- The HT-1080Z may share the Spectrum's AY (`dev/plans/HT1080Z_PLAN.md` §5), nothing else
    const ht1080z = report.models.find(model => model.id === "ht1080z");
    expect(ht1080z?.forbiddenIncludeFragments).toEqual(["zxSpectrum/wasm/common/"]);
    expect(ht1080z?.allowedIncludeFragments).toEqual(["zxSpectrum/wasm/common/zx-spectrum-psg.c"]);
    expect(ht1080z?.ok).toBe(true);
  });

  it("records execution history in every core (EXECUTION_HISTORY_VIEWER_PLAN §4.1, EXECUTION_HISTORY_ALL_CORES_PLAN)", () => {
    const report = validateWasmCpuContract();
    expect(report.models.filter((model) => model.recordsHistory).map((model) => model.id)).toEqual(
      wasmCpuContract.map((entry) => entry.id)
    );
    expect(report.models.every((model) => model.ok)).toBe(true);
  });

  it("keeps the contract list explicit so new WASM machines cannot appear silently", () => {
    expect(wasmCpuContract.map(entry => entry.id)).toEqual(["sp48", "timex", "sp128", "spp3e", "zxnext", "z88", "zx8081", "ht1080z", "tvc", "ep", "sam", "sc", "tec1", "tec1g", "mbc2", "rc2014"]);
  });
});
