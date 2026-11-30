import { readTestList, runTestprog } from "./viceTestprogs";

/*
 * Prints one testbench program's rows as colour-index runs, ours above the reference's, to see where a
 * screenshot test differs:
 *
 *   npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/probeViceTestprog.ts <folder/program> <rows...>
 *
 * Rows are the reference's (line = 51 + row - 35 on PAL).
 */
function runs(row: Uint8Array): string {
  const parts: string[] = [];
  let start = 0;
  for (let x = 1; x <= row.length; x++) {
    if (x === row.length || row[x] !== row[start]) {
      parts.push(`${row[start].toString(16)}x${x - start}`);
      start = x;
    }
  }
  return parts.join(" ");
}

async function main() {
  const [name, ...rows] = process.argv.slice(2);
  const entry = readTestList("").find(e => `${e.folder}/${e.program}` === name);
  if (!entry) throw new Error(`no entry ${name}`);
  const result = await runTestprog(entry);
  console.log(result.outcome, result.detail ?? "");
  const p = result.pictures;
  if (!p) return;
  for (const r of rows.map(Number)) {
    console.log(`row ${r} ours: ${runs(p.ours.subarray(r * p.width, (r + 1) * p.width))}`);
    console.log(`row ${r} ref : ${runs(p.reference.subarray(r * p.width, (r + 1) * p.width))}`);
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
