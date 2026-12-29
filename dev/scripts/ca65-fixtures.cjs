/*
 * Regenerates the ca65/ld65 fixtures in `test/ca65/fixtures/` (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o,
 * D-7.18; `dev/plans/commodore/VIC20.md` step 9m): each folder's `main.s` is assembled with ca65 and linked with ld65 as Klive's
 * build runs them (debug info; the C64 target with `c64-asm.cfg` or the folder's `raw.cfg`, or the VIC-20 target with the
 * folder's `vic20.cfg`, the configuration Klive writes, pinned by `test/ca65/ca65-target.test.ts`), and what they write is kept beside it:
 *
 *   main.bin, main.dbg, main.lbl   a build that links
 *   messages.txt                   what the failing step printed (stdout, then stderr), and `step: ca65|ld65`
 *
 * Tests read these; CI never runs cc65. Two things are normalized so a rerun only changes what cc65 changed: the
 * `.dbg` file's `mtime` values become 0, and its library path becomes the library's file name. Needs an installed
 * cc65 (`CC65_BIN`, else ca65 and ld65 on the PATH).
 *
 * Usage: npm run ca65:fixtures
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const { REPO_ROOT: ROOT } = require("./repo-root.cjs");
const FIXTURES = path.join(ROOT, "test/ca65/fixtures");
const tool = (name) => (process.env.CC65_BIN ? path.join(process.env.CC65_BIN, name) : name);

function run(name, args, cwd) {
  const result = spawnSync(tool(name), args, { cwd, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
  if (result.error) {
    console.error(`Cannot run ${name}: ${result.error.message}. Install cc65 or set CC65_BIN.`);
    process.exit(2);
  }
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}` };
}

for (const name of fs.readdirSync(FIXTURES).sort()) {
  const dir = path.join(FIXTURES, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const file of ["main.o", "main.bin", "main.dbg", "main.lbl", "messages.txt"]) fs.rmSync(path.join(dir, file), { force: true });
  const has = (file) => fs.existsSync(path.join(dir, file));
  const target = has("vic20.cfg") ? "vic20" : "c64";
  const config = target === "vic20" ? "vic20.cfg" : has("raw.cfg") ? "raw.cfg" : "c64-asm.cfg";
  const assembled = run("ca65", ["-t", target, "-g", "-o", "main.o", "main.s"], dir);
  let failed = assembled.ok ? undefined : { step: "ca65", output: assembled.output };
  if (!failed) {
    const linked = run("ld65", ["-C", config, "-o", "main.bin", "--dbgfile", "main.dbg", "-Ln", "main.lbl", "main.o", `${target}.lib`], dir);
    if (!linked.ok) failed = { step: "ld65", output: `${assembled.output}${linked.output}` };
  }
  fs.rmSync(path.join(dir, "main.o"), { force: true });
  if (failed) {
    fs.writeFileSync(path.join(dir, "messages.txt"), `step: ${failed.step}\n${failed.output}`);
    console.log(`${name}: ${failed.step} failed (messages.txt)`);
    continue;
  }
  const dbgFile = path.join(dir, "main.dbg");
  const dbg = fs
    .readFileSync(dbgFile, "utf8")
    .replace(/mtime=0x[0-9A-Fa-f]+/g, "mtime=0x00000000")
    .replace(/^(lib\tid=\d+,name=")([^"]*)"/gm, (_, head, lib) => `${head}${path.basename(lib)}"`);
  fs.writeFileSync(dbgFile, dbg);
  console.log(`${name}: built (${fs.statSync(path.join(dir, "main.bin")).size} bytes)`);
}
