import fs from "fs";
import path from "path";
import { execa } from "execa";

import { describeFailure, type ExternalToolSpec } from "../tool-install/external-tool-service";

const PROBE_SOURCE = [
  "  DEVICE ZXSPECTRUM48",
  "  ORG $8000",
  "start:",
  "  ld a, $42",
  "  ret",
  '  SAVEBIN "_probe.bin", start, $0003',
  ""
].join("\n");

const EXPECTED_PROBE_BYTES = [0x3e, 0x42, 0xc9];

/** SJASMPLUS's part of the shared tool setup (`tool-install/external-tool-service.ts`). */
export const SJASMPLUS_TOOL: ExternalToolSpec = {
  name: "SJASMPLUS",
  executable: "sjasmplus",
  releasesUrl: "https://api.github.com/repos/z00m128/sjasmplus/releases",
  folder: "sjasmplus",
  smokeTest: async (executablePath, folder) => {
    const probeFile = path.join(folder, "probe.asm");
    const outputFile = path.join(folder, "_probe.bin");
    fs.writeFileSync(probeFile, PROBE_SOURCE, "utf8");
    const { stdout, stderr, exitCode } = await execa(executablePath, ["--nologo", probeFile], {
      cwd: folder,
      reject: false,
      timeout: 15_000
    });
    const failed = (summary: string) => ({
      stdout,
      stderr,
      error: describeFailure(summary, stdout, stderr, /^SjASMPlus Z80 Cross-Assembler/i)
    });
    if (exitCode !== 0) return failed(`SJASMPLUS exited with code ${exitCode}`);
    if (!fs.existsSync(outputFile)) return failed("SJASMPLUS ran but did not create the test output file");
    const output = Array.from(fs.readFileSync(outputFile));
    const expected = output.length === EXPECTED_PROBE_BYTES.length && output.every((v, i) => v === EXPECTED_PROBE_BYTES[i]);
    return expected ? { stdout, stderr } : failed("SJASMPLUS produced unexpected test output bytes");
  }
};
