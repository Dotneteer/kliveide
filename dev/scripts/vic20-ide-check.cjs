/**
 * The VIC-20 in the running IDE (`dev/plans/commodore/VIC20.md`, step 9d).
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness) on a VIC-20, once per model and RAM
 * expansion: boots it, types a BASIC program on the host's keyboard and runs it. The program makes the border and the
 * screen black, which the canvas shows only when every key of it arrived and it ran; the picture, with the bytes free
 * and what the program prints, goes to `VIC20_SHOTS` (default `.local/vic20-ide-check/`), to be checked by eye. Exits 1
 * on failure.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   node dev/scripts/vic20-ide-check.cjs
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const SHOTS = process.env.VIC20_SHOTS ?? path.join(REPO_ROOT, ".local/vic20-ide-check");

/** [model, RAM blocks (`VIC20_RAM_*`), bytes free] */
const CASES = [
  ["vic20-pal", 0, 3583],
  ["vic20-pal", 2, 11775],
  ["vic20-ntsc", 0, 3583],
  ["vic20-ntsc", 2, 11775]
];

/** The program, as host key presses: the VIC-20's keyboard by position ([Shift+]code) */
const KEYS = [
  ..."1,0,Space,P,R,I,N,T,Shift+2,K,L,I,V,E,Shift+2,Enter".split(","),
  ..."2,0,Space,P,O,K,E,Space,3,6,8,7,9,Comma,8,Enter".split(","),
  ..."R,U,N,Enter".split(",")
];
const codeOf = (key) => (/^[A-Z]$/.test(key) ? `Key${key}` : /^\d$/.test(key) ? `Digit${key}` : key);

/** The colour of the emulator screen's top left pixel */
const cornerColour = (emu) =>
  emu.evaluate(() => {
    const canvas = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return [...canvas.getContext("2d").getImageData(4, 4, 1, 1).data].slice(0, 3).join(",");
  });

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };
  for (const [modelId, ram, free] of CASES) {
    const name = `${modelId}-${ram ? "8k" : "unexpanded"}`;
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "vic20-ide-"));
    const klive = await launchKlive({
      home: path.join(work, "home"),
      userHome: path.join(work, "user"),
      globalSettings: {},
      sessionSettings: { machineId: "vic20", modelId, config: ram ? { vic20Ram: ram } : {} }
    });
    const { cmd, sleep } = klive;
    try {
      await cmd("em-start", 2000);
      await sleep(4000);
      const emu = await klive.emu({ width: 900, height: 800 });
      await emu.locator("canvas").first().click({ force: true });
      await emu.screenshot({ path: path.join(SHOTS, `${name}-ready.png`) });
      const border = await cornerColour(emu);
      check(border !== "0,0,0", `${name}: the border at READY is not black (${border})`);
      for (const key of KEYS) {
        const shifted = key.startsWith("Shift+");
        const code = codeOf(shifted ? key.slice(6) : key);
        if (shifted) await emu.keyboard.down("ShiftLeft");
        await emu.keyboard.down(code);
        await sleep(90);
        await emu.keyboard.up(code);
        if (shifted) await emu.keyboard.up("ShiftLeft");
        await sleep(90);
      }
      await sleep(800);
      const file = path.join(SHOTS, `${name}.png`);
      await emu.screenshot({ path: file });
      console.log(`     picture: ${file} (it must say ${free} BYTES FREE, then KLIVE after RUN)`);
      check((await cornerColour(emu)) === "0,0,0", `${name}: the typed program ran (black border)`);
    } catch (e) {
      check(false, `${name}: ${e.message}`);
    } finally {
      await klive.close?.();
      await klive.app?.close?.().catch(() => undefined);
    }
  }
  if (failures.length) {
    console.log(`\n${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll checks passed");
})();
