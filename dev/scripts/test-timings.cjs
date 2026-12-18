#!/usr/bin/env node
/*
 * `npm run test:timings`: run the fast tiers (`npm run test:fast`'s projects) with a JSON report and
 * list the files over the fast-tier budget, slowest first.
 *
 * The fast set has to stay within ~3 minutes locally and ~10 on GitHub. A file over the budget moves to `E2E_SLOW_TESTS` in
 * `build/e2e-tests.ts`, or gets cheaper. Times come from a full parallel run, the way the tier
 * actually runs, so they are inflated by contention: the budget is set against that.
 *
 *   npm run test:timings                       run, then report files over 20 s
 *   npm run test:timings -- --budget 15        another budget, in seconds
 *   npm run test:timings -- --report <file>    report on an existing vitest JSON report, no run
 *   npm run test:timings -- --top 30           also list the 30 slowest files
 *
 * `--slow` measures the slow tier (`e2e-slow`, the smoke set) against its own budget instead: it
 * fails when the tier's wall time is over 8 minutes (`--wall <s>` for another) and lists every file,
 * slowest first, warning on any file over 240 s (`--budget`), which alone sets most of the wall time.
 * A file that does not fit is made cheaper or moves to `E2E_ARCHIVED_TESTS` in `build/e2e-tests.ts`.
 *
 *   npm run test:timings -- --slow             run the slow tier, check its wall time
 *   npm run test:timings -- --slow --report <file>   the same on an existing report
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const { REPO_ROOT } = require("./repo-root.cjs");
const root = REPO_ROOT;
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const slow = args.includes("--slow");
const budget = Number(option("--budget", slow ? "240" : "20"));
const wallBudget = Number(option("--wall", "480"));
const top = slow ? Infinity : Number(option("--top", "0"));
let report = option("--report", undefined);
const projects = slow ? ["e2e-slow"] : ["node", "jsdom", "e2e-cores", "e2e-kbasic"];

if (!report) {
  report = path.join(root, "node_modules", ".cache", "klive-tests", slow ? "timings-slow.json" : "timings.json");
  fs.mkdirSync(path.dirname(report), { recursive: true });
  const started = Date.now();
  const result = spawnSync(
    "npx",
    [
      "vitest",
      "run",
      "--config",
      "build/vitest.config.ts",
      ...projects.map((p) => `--project=${p}`),
      "--reporter=dot",
      "--reporter=json",
      `--outputFile.json=${report}`
    ],
    { cwd: root, stdio: "inherit", shell: process.platform === "win32" }
  );
  console.log(`\n[timings] ${slow ? "Slow tier" : "Fast tiers"}: ${((Date.now() - started) / 1000).toFixed(0)} s wall.`);
  if (result.status !== 0) console.log("[timings] Some tests failed; the times below still stand.");
}

const data = JSON.parse(fs.readFileSync(report, "utf8"));
const files = data.testResults
  .map((t) => ({
    file: path.relative(root, t.name).split(path.sep).join("/"),
    seconds: (t.endTime - t.startTime) / 1000
  }))
  .sort((a, b) => b.seconds - a.seconds);
const total = files.reduce((sum, f) => sum + f.seconds, 0);
console.log(`[timings] ${files.length} files, ${total.toFixed(0)} test-seconds.`);

if (slow) process.exit(checkSlowTier());

if (top > 0) {
  console.log(`\n[timings] The ${top} slowest:`);
  for (const f of files.slice(0, top)) console.log(`${f.seconds.toFixed(1).padStart(8)} s  ${f.file}`);
}

// --- The e2e globs, read from the list file's string literals (it is TypeScript; this is not)
const picomatch = require("picomatch");
const e2eGlobs = [...fs.readFileSync(path.join(root, "build", "e2e-tests.ts"), "utf8").matchAll(/^\s*"(test\/[^"]+)",?\s*$/gm)].map(
  (m) => m[1]
);
const isE2E = picomatch(e2eGlobs);

const over = files.filter((f) => f.seconds > budget);
const e2eOver = over.filter((f) => isE2E(f.file));
const unitOver = over.filter((f) => !isE2E(f.file));
if (e2eOver.length === 0) {
  console.log(`[timings] No fast e2e file is over the ${budget} s budget.`);
} else {
  console.log(`\n[timings] Fast e2e files over the ${budget} s budget - move to E2E_SLOW_TESTS in build/e2e-tests.ts, or make cheaper:`);
  for (const f of e2eOver) console.log(`${f.seconds.toFixed(1).padStart(8)} s  ${f.file}`);
}
if (unitOver.length > 0) {
  console.log(`\n[timings] Unit-tier files over the budget (they cannot move; make them cheaper if it grows):`);
  for (const f of unitOver) console.log(`${f.seconds.toFixed(1).padStart(8)} s  ${f.file}`);
}

/**
 * The slow tier's check: its wall time (from the report: first start to last end) against
 * `wallBudget`, every file listed, the ones over `budget` flagged. Exit code 1 when over the wall budget.
 */
function checkSlowTier() {
  const start = Math.min(...data.testResults.map((t) => t.startTime));
  const end = Math.max(...data.testResults.map((t) => t.endTime));
  const wall = (end - start) / 1000;
  console.log(`\n[timings] Slow tier files, slowest first (warning over ${budget} s):`);
  for (const f of files) console.log(`${f.seconds.toFixed(1).padStart(8)} s  ${f.seconds > budget ? "!" : " "} ${f.file}`);
  const heavy = files.filter((f) => f.seconds > budget);
  if (heavy.length > 0) {
    console.log(
      `\n[timings] ${heavy.length} file(s) over ${budget} s: each alone sets most of the tier's wall time. ` +
        "Make it cheaper or move it to E2E_ARCHIVED_TESTS in build/e2e-tests.ts."
    );
  }
  if (wall > wallBudget) {
    console.log(
      `\n[timings] FAIL: the slow tier took ${wall.toFixed(0)} s, over its ${wallBudget} s budget. ` +
        "Make its slowest files cheaper or move them to E2E_ARCHIVED_TESTS in build/e2e-tests.ts."
    );
    return 1;
  }
  console.log(`\n[timings] The slow tier took ${wall.toFixed(0)} s, within its ${wallBudget} s budget.`);
  return 0;
}
