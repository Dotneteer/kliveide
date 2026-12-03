import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { artifactNameOf, HEADLESS_MACHINES } from "@common/headless/headlessMachines";
import { MI_C64 } from "@common/machines/constants";
import { findWasmArtifact } from "@main/unit-tests/wasmArtifacts";
import { C64_WASM_ARTIFACT_NAME } from "@emu/machines/commodore/c64/wasm/C64WasmLoader";

import packageJson from "../../package.json";

/*
 * The C64's core in a release build (`dev/plans/commodore/IDE_INTEGRATION.md` §1, Phase 7d): `build:all-wasm`
 * builds it (the release and CI workflows run that), the installer carries it outside the asar where the command
 * line's `findWasmArtifact` looks for it, and the headless machines name it under the loader's artifact name.
 */

describe("C64 core packaging", () => {
  it("is built by build:all-wasm and copied to wasm/commodore/c64", () => {
    expect(packageJson.scripts["build:c64-wasm"]).toBe("node dev/scripts/build-c64-wasm.cjs");
    expect(packageJson.scripts["build:all-wasm"]).toContain("npm run build:c64-wasm");
    expect(packageJson.build.extraResources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: "src/emu/machines/commodore/c64/wasm/dist", to: "wasm/commodore/c64", filter: ["**/*.wasm"] })
      ])
    );
  });

  it("is found in a packaged app's resources, under the loader's name", () => {
    expect(HEADLESS_MACHINES).toContain(MI_C64);
    expect(artifactNameOf(MI_C64)).toBe(C64_WASM_ARTIFACT_NAME);
    const app = mkdtempSync(join(tmpdir(), "klive-c64-pack-"));
    try {
      const resources = join(app, "resources");
      mkdirSync(join(resources, "wasm/commodore/c64"), { recursive: true });
      writeFileSync(join(resources, "wasm/commodore/c64/c64.wasm"), new Uint8Array([0, 0x61, 0x73, 0x6d]));
      expect(findWasmArtifact(C64_WASM_ARTIFACT_NAME, join(app, "nowhere/main"), resources)).toBe(
        join(resources, "wasm/commodore/c64/c64.wasm")
      );
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  });
});
