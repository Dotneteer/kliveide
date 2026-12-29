import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { M6502Assembler } from "../../src/main/m6502-compiler/m6502-assembler";
import { cbmTargetOfMachine, type CbmProgramFormat } from "../../src/renderer/appIde/utils/cbm-code";
import { XVIC } from "./vic20-oracle-monitor";
import { ORACLE_OUT } from "./vic20-picture-oracle";

/*
 * Klive's VIC-20 exports on the oracle (`dev/plans/commodore/VIC20.md` step 9k): a program that ends xvic with exit code 42
 * through its debug cartridge, exported as every file Export Code writes, started by xvic. Local only (VICE is run, its code is not read).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-export-oracle.ts
 */

const EXIT_CODE = 42;
const EXIT = `  lda #${EXIT_CODE}\n  sta $910f\nLoop:\n  jmp Loop\n`;
const programAt = (start: string) => `  .model VIC20\n  .org ${start}\n  .basicstart\n${EXIT}`;
const CARTRIDGE = `  .model VIC20\n  .org $a000\n  .defw Begin, Begin\n  .defb $41, $30, $c3, $c2, $cd\nBegin:\n${EXIT}`;

const CASES: { name: string; source: string; format: CbmProgramFormat; memory: string }[] = [
  ...(["prg", "d64", "tap"] as const).flatMap((format) => [
    { name: "none", source: programAt("$1001"), format, memory: "none" },
    { name: "3k", source: programAt("$0401"), format, memory: "3k" },
    { name: "8k", source: programAt("$1201"), format, memory: "8k" }
  ]),
  { name: "cartridge", source: CARTRIDGE, format: "crt", memory: "none" }
];

async function main(): Promise<void> {
  mkdirSync(ORACLE_OUT, { recursive: true });
  const env = { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" };
  let failed = 0;
  for (const { name, source, format, memory } of CASES) {
    const output = await new M6502Assembler().compile(source);
    if (output.errors.length) throw new Error(output.errors[0].message);
    const file = cbmTargetOfMachine("vic20")!.exportFile(format, output, name);
    if ("error" in file) throw new Error(file.error);
    const path = join(ORACLE_OUT, `export-${name}.${format}`);
    writeFileSync(path, file.data);
    const start = format === "crt" ? ["-cartcrt", path] : ["-autostartprgmode", "1", "-autostart", path];
    const args = ["-default", "-memory", memory, "-sounddev", "dummy", "-warp", "-debugcart", "-limitcycles", "90000000", ...start];
    const all = process.platform === "darwin" ? ["-q", `${path}.log`, XVIC, ...args] : ["-q", "-e", "-c", [XVIC, ...args].join(" "), `${path}.log`];
    const status = spawnSync("script", all, { env, timeout: 600_000, stdio: "ignore" }).status;
    if (status !== EXIT_CODE) failed++;
    console.log(`${status === EXIT_CODE ? "ok  " : "FAIL"} ${name}.${format} (exit code ${status})`);
  }
  if (failed) process.exitCode = 1;
}

void main();
