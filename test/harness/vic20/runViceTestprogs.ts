import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { VICE_TESTPROGS } from "../c64/viceTestprogs";
import { DUMP_TESTS, readXvicList, runDumpTest, runXvicTestprog, VIC20_KNOWN_LIST, VIC20_PASS_LIST } from "./viceTestprogs";

/*
 * Runs VICE's testbench programs on the VIC-20 core (`viceTestprogs.ts`) and reports to `.local/vic20-testprogs/`:
 *
 *   npx tsx --tsconfig build/tsconfig.node.json test/harness/vic20/runViceTestprogs.ts [filter]
 *
 * Fetch the material first: `npm run cbm-tests:fetch -- vice`. With `PIN=1` (and no filter) the core's pass and known
 * lists are rewritten, which `test/vic20-hw/vice-testprogs.test.ts` pins: review each changed result first.
 */

const CORE = join(__dirname, "../../../src/emu/machines/commodore/vic20/wasm");
const filter = process.argv[2] ?? "";
const lines: string[] = [];
const say = (line: string) => {
  lines.push(line);
  console.log(line);
};

const results = readXvicList().filter(e => `${e.folder}/${e.program}`.includes(filter)).map(entry => {
  const started = Date.now();
  const result = runXvicTestprog(entry);
  say(`${result.outcome.padEnd(7)} ${result.id}${result.detail ? `  (${result.detail})` : ""}  ${Date.now() - started} ms`);
  return result;
});
for (const test of DUMP_TESTS.filter(t => t.id.includes(filter))) {
  const started = Date.now();
  const parts = runDumpTest(test);
  say(`dump    ${test.id}  ${parts.map(p => `${p.part}: ${p.differences || "ok"}${p.first ? ` (${p.first})` : ""}${p.otherBus ? " [other bus]" : ""}`).join(", ")}  ${Date.now() - started} ms`);
}
const count = (outcome: string) => results.filter(r => r.outcome === outcome).length;
say(`${results.length} entries: ${count("pass")} pass, ${count("fail")} fail, ${count("timeout")} timeout, ${count("skip")} skip`);

const out = join(VICE_TESTPROGS, "../../vic20-testprogs");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "report.txt"), lines.join("\n") + "\n");

if (process.env.PIN && !filter) {
  const rewrite = "# PIN=1 npx tsx --tsconfig build/tsconfig.node.json test/harness/vic20/runViceTestprogs.ts rewrites it.";
  writeFileSync(
    join(CORE, VIC20_PASS_LIST),
    ["# The entries of xvic's test list that pass on the VIC-20 core. It only grows.", rewrite, ...results.filter(r => r.outcome === "pass").map(r => r.id)].join("\n") + "\n"
  );
  writeFileSync(
    join(CORE, VIC20_KNOWN_LIST),
    [
      "# The entries of xvic's test list the VIC-20 core does not pass, with their exact result.", rewrite,
      ...results.filter(r => r.outcome !== "pass").map(r => `${r.id}\t${r.outcome}: ${r.detail ?? ""}`)
    ].join("\n") + "\n"
  );
}
