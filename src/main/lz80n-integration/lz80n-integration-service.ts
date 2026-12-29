import fs from "fs";
import path from "path";
import { execa } from "execa";

import { describeFailure, type ExternalToolSpec } from "../tool-install/external-tool-service";
import { LZ80N_MIN_VERSION } from "./lz80n-config";

/**
 * LZ80N's part of the shared tool setup (`tool-install/external-tool-service.ts`). A release also holds manuals and
 * an SD card image; only the `lz80n-<version>-<system>-<processor>` archives hold the compiler.
 */
export const LZ80N_TOOL: ExternalToolSpec = {
  name: "LZ80N",
  executable: "lz80nc",
  releasesUrl: "https://api.github.com/repos/zstarczali/LZ80N/releases",
  folder: "lz80n",
  isToolAsset: (name) => /^lz80n-.+-(windows|macos|linux)-(x64|arm64)\.(zip|tar\.gz)$/i.test(name),
  checksumsFile: "SHA256SUMS.txt",
  versionProblem: (version) =>
    version && isOlder(version.replace(/^v/, ""), LZ80N_MIN_VERSION)
      ? `Klive needs LZ80N ${LZ80N_MIN_VERSION} or later; this is ${version}.`
      : undefined,
  smokeTest: async (executablePath, folder) => {
    const source = path.join(folder, "probe.lz80n");
    const nexFile = path.join(folder, "probe.nex");
    fs.writeFileSync(source, "border(1)\n", "utf8");
    const { stdout, stderr, exitCode } = await execa(executablePath, [source, "-o", nexFile], {
      cwd: folder,
      reject: false,
      timeout: 15_000
    });
    const failed = (summary: string) => ({ stdout, stderr, error: describeFailure(summary, stdout, stderr) });
    if (exitCode !== 0) return failed(`LZ80N exited with code ${exitCode}`);
    if (!fs.existsSync(nexFile)) return failed("LZ80N ran but did not create the test program");
    return fs.readFileSync(nexFile).subarray(0, 4).toString("latin1") === "Next"
      ? { stdout, stderr }
      : failed("LZ80N wrote a test program that is not a .nex file");
  }
};

function isOlder(version: string, minimum: string): boolean {
  const [a, b] = [version, minimum].map((v) => v.split(".").map(Number));
  for (let i = 0; i < b.length; i++) {
    if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) < b[i];
  }
  return false;
}
