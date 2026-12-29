import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { cbmCoreExportNames } from "@emu/machines/commodore/cbmCore";
import { vic20WasmRequiredExports, VIC20_WASM_ARTIFACT_NAME } from "@emu/machines/commodore/vic20/wasm/Vic20WasmLoader";
import { findWasmArtifact } from "@main/unit-tests/wasmArtifacts";

import packageJson from "../../package.json";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { EXPORTS } = require("../../dev/scripts/build-vic20-wasm.cjs") as { EXPORTS: string[] };

/* The VIC-20's core in a release build, and what its loader requires of it */

describe("VIC-20 core packaging", () => {
  it("is built by build:all-wasm and copied to wasm/commodore/vic20", () => {
    expect(packageJson.scripts["build:vic20-wasm"]).toBe("node dev/scripts/build-vic20-wasm.cjs");
    expect(packageJson.scripts["build:all-wasm"]).toContain("npm run build:vic20-wasm");
    expect(packageJson.build.extraResources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: "src/emu/machines/commodore/vic20/wasm/dist", to: "wasm/commodore/vic20", filter: ["**/*.wasm"] })
      ])
    );
  });

  it("is found in a packaged app's resources, under the loader's name", () => {
    const app = mkdtempSync(join(tmpdir(), "klive-vic20-pack-"));
    try {
      const folder = join(app, "resources/wasm/commodore/vic20");
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "vic20.wasm"), new Uint8Array([0, 0x61, 0x73, 0x6d]));
      expect(findWasmArtifact(VIC20_WASM_ARTIFACT_NAME, join(app, "nowhere/main"), join(app, "resources"))).toBe(join(folder, "vic20.wasm"));
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  });

  it("exports everything the loader requires", () => {
    expect(vic20WasmRequiredExports.filter((name) => !EXPORTS.includes(name))).toEqual([]);
  });

  it("requires every shared export the core has; the sound's and the Datasette's come with steps 9f and 9i", () => {
    const required: readonly string[] = vic20WasmRequiredExports;
    const missing = cbmCoreExportNames.filter((name) => !required.includes(`vic20${name[0].toUpperCase()}${name.slice(1)}`));
    expect(missing.filter((name) => !name.startsWith("tape"))).toEqual(["setAudioSampleRate", "getAudioSampleCount"]);
  });
});
