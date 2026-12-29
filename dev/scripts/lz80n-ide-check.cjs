/*
 * LZ80N in the running IDE (`dev/plans/LZ80N_INTEGRATION_PLAN.md`): launches the built Klive under
 * Playwright (`dev/scripts/doc-shots/harness.cjs`) with a throwaway home, and checks, part by part:
 *
 *   setup   - lz80n-setup opens the LZ80N Integration dialog, which reports the configured compiler, and the
 *             Settings dialog lists it (screenshots);
 *   nosetup - with no compiler configured, a build says so, and its Set up LZ80N... link opens the dialog;
 *   errors  - an error in an included file is reported, and a click on it opens that file;
 *   run     - the template builds, exports the .nex lz80nc wrote byte for byte, and Run has NextZXOS load it
 *             (screenshot: the squares of 1 to 10); Debug runs it with the warning that it has no debug information.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts
 *   LZ80NC=<path of lz80nc> node dev/scripts/lz80n-ide-check.cjs [setup|nosetup|errors|run ...]
 *
 * The run part needs the default Next model's base card (`npm run next-sd:fetch`, or LZ80N_IDE_CARD). Output goes to
 * `.local/lz80n-ide-check/` (git-ignored). Local only: it needs the compiler.
 */
const fs = require("node:fs");
const path = require("node:path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");
const { defaultNextCard, defaultNextModel } = require("./next-sd/cards.cjs");

const LZ80NC = process.env.LZ80NC;
const OUT = path.join(REPO_ROOT, ".local", "lz80n-ide-check");
const NEXT_CARD = defaultNextCard(process.env.LZ80N_IDE_CARD);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (ok, label) => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
};

async function session(name, { configured = true, card = false } = {}) {
  const out = path.join(OUT, name);
  fs.rmSync(out, { recursive: true, force: true });
  const projects = path.join(out, "projects");
  const userHome = path.join(out, "home");
  fs.mkdirSync(projects, { recursive: true });
  fs.mkdirSync(path.join(userHome, "Klive"), { recursive: true });
  if (card) fs.copyFileSync(NEXT_CARD, path.join(userHome, "Klive", defaultNextModel().workingCopy));
  const k = await launchKlive({
    home: path.join(out, "klive"),
    userHome,
    userSettings: configured ? { lz80n: { executablePath: LZ80NC } } : {}
  });
  const text = async () => (await k.ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
  const waitText = async (pattern, ms = 30000) => {
    for (let t = Date.now(); Date.now() - t < ms; await sleep(500)) if (pattern.test(await text())) return true;
    return false;
  };
  const project = async () => {
    await k.cmd(`newp zxnext lzcheck lz80n -p "${projects}"`, 5000);
    const folder = path.join(projects, "lzcheck");
    await k.cmd(`open "${folder}"`, 8000);
    await sleep(4000);
    await k.cmd("nav code/main.lz80n", 3000);
    return folder;
  };
  const close = async () => {
    const done = await Promise.race([k.close().then(() => true), sleep(20000).then(() => false)]);
    if (!done) k.app.process().kill("SIGKILL");
  };
  const shot = (file) => k.ide.screenshot({ path: path.join(out, file) });
  return { k, out, text, waitText, project, close, shot };
}

const PARTS = {
  async setup(s) {
    await s.k.cmd("lz80n-setup", 3000);
    check(/LZ80N Integration/i.test(await s.text()), "lz80n-setup opens the dialog");
    check(await s.waitText(/The configured executable passed its test/i), "the dialog reports a working compiler");
    await s.shot("dialog.png");
    await s.k.ide.getByText("Online release").click();
    check(await s.waitText(/~?\/lz80n\b/, 3000), "the online source offers a default folder");
    await sleep(5000);
    await s.shot("online.png");
    await s.k.ide.keyboard.press("Escape");
    await sleep(800);
    await s.k.cmd("settings integrations", 2500);
    await s.shot("settings.png");
  },

  async nosetup(s) {
    await s.project();
    await s.k.cmd("compile", 5000);
    check(/Set up LZ80N\.\.\./.test(await s.text()), "a build without a compiler offers the setup link");
    await s.k.ide.getByText("Set up LZ80N...").last().click();
    check(await s.waitText(/LZ80N Integration/i, 8000), "the link opens the dialog");
    await s.shot("dialog.png");
  },

  async errors(s) {
    const folder = await s.project();
    fs.writeFileSync(path.join(folder, "code", "part.lz80n"), "function twice(byte x) -> word\n    return x + missing\nend\n");
    fs.writeFileSync(path.join(folder, "code", "main.lz80n"), 'include "part.lz80n"\n\nprint(twice(2))\n');
    await s.k.cmd("compile", 8000);
    const text = await s.text();
    check(/part\.lz80n/.test(text) && /missing/.test(text), "an error in an included file is reported");
    await s.shot("errors.png");
    // --- The message's own link in the Build output, not the Explorer's node
    await s.k.ide.getByText(/part\.lz80n \(2:\d+\)$/).last().click({ position: { x: 40, y: 8 } });
    check(await s.waitText(/return x \+ missing/, 8000), "a click on it opens the included file");
    await s.shot("navigated.png");
  },

  async run(s) {
    const folder = await s.project();
    await s.shot("editor.png");
    const exported = path.join(s.out, "export.nex");
    await s.k.cmd(`expc "${exported}" -f nex`, 10000);
    const built = path.join(folder, "_klive", "lz80n", "build", "main.nex");
    check(
      fs.existsSync(exported) && fs.existsSync(built) && fs.readFileSync(exported).equals(fs.readFileSync(built)),
      "Export writes the .nex lz80nc wrote, byte for byte"
    );
    await s.k.cmd("run", 5000);
    const emu = await s.k.emu();
    // --- The first Run boots NextZXOS from a fresh card before .nexload
    await sleep(Number(process.env.LZ80N_BOOT_MS || 90000));
    await emu.screenshot({ path: path.join(s.out, "running.png") });
    await s.shot("run-ide.png");
    await s.k.cmd("em-stop", 2000);
    await s.k.cmd("debug", 15000);
    check(/no debug information|debug info/i.test(await s.text()), "Debug says the program has no debug information");
    await s.shot("debug-ide.png");
    console.log(`Check by eye: ${path.join(s.out, "running.png")} shows the squares of 1 to 10`);
  }
};

(async () => {
  if (!LZ80NC || !fs.existsSync(LZ80NC)) throw new Error("Set LZ80NC to the path of lz80nc.");
  const parts = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PARTS);
  for (const part of parts) {
    if (!PARTS[part]) throw new Error(`No part ${part}; the parts are ${Object.keys(PARTS).join(", ")}`);
    if (part === "run" && !NEXT_CARD) {
      console.log("SKIP run: no NextZXOS SD card (npm run next-sd:fetch, or LZ80N_IDE_CARD)");
      continue;
    }
    const s = await session(part, { configured: part !== "nosetup", card: part === "run" });
    try {
      await PARTS[part](s);
    } catch (error) {
      check(false, `${part} stopped: ${error.message}`);
      await s.shot("failure.png").catch(() => {});
    } finally {
      await s.close();
    }
  }
  const failed = results.filter((ok) => !ok).length;
  console.log(`${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
