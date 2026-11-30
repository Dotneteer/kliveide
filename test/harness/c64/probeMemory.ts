import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createC64Session } from "./session";
import { chipFor, VICE_TESTPROGS } from "./viceTestprogs";

/*
 * Runs one VICE testbench program to its $D7FF write and compares two RAM areas, as the tests that check a
 * read pattern against a real machine's dump do (CIA/timerbasics: what the program read at $2200 against
 * the dump at $3200):
 *
 *   npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/probeMemory.ts <folder/program> <ours> <theirs> [length]
 *
 * Addresses in hex; prints the bytes that differ.
 */
async function main() {
  const [name, oursHex, theirsHex, lengthText = "100"] = process.argv.slice(2);
  const ours = parseInt(oursHex, 16);
  const theirs = parseInt(theirsHex, 16);
  const length = parseInt(lengthText, 16);
  const c64 = createC64Session(chipFor([]));
  c64.bootToBasic({ maxFrames: 400 });
  c64.x.c64SetDebugCart(1);
  c64.x.c64SetCiaModel(process.env.CIA_NEW ? 1 : 0);
  c64.autostartPrg(readFileSync(join(VICE_TESTPROGS, name)));
  for (let i = 0; i < 40 && !c64.x.c64GetDebugExit(); i++) c64.x.c64RunUntilExit(1_000_000);
  console.log(`exit ${c64.x.c64GetDebugExit().toString(16)}`);
  const hex = (b: number) => b.toString(16).padStart(2, "0");
  const rowOurs: string[] = [];
  const rowTheirs: string[] = [];
  let shown = 0;
  for (let i = 0; i < length; i++) {
    rowOurs.push(hex(c64.ram[ours + i]));
    rowTheirs.push(c64.ram[ours + i] === c64.ram[theirs + i] ? "  " : hex(c64.ram[theirs + i]));
    if (rowOurs.length === 32 || i === length - 1) {
      if (rowTheirs.some(t => t.trim()) || shown < 2) {
        console.log(`${(ours + i - rowOurs.length + 1).toString(16)} ours  ${rowOurs.join(" ")}`);
        console.log(`      dump  ${rowTheirs.join(" ")}`);
      }
      shown++;
      rowOurs.length = 0;
      rowTheirs.length = 0;
    }
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
