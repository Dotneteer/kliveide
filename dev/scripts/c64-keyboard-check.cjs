/**
 * The C64's virtual keyboard in the running IDE (`dev/plans/commodore/IDE_INTEGRATION.md` step 7p, D-7.19).
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness) on a C64, boots it to READY and shows
 * the on-screen keyboard. It clicks a line in through the keyboard - letters on their caps, a quote through the
 * shifted legend of 2, a heart through SHIFT's graphic on S and a pound sign - and RETURN, then reads the line back
 * with LIST: the picture shows whether the zones sent the right keys (the unit test,
 * `test/controls/C64Keyboard.test.tsx`, pins which keys each zone presses). SHIFT LOCK is clicked on and off around a
 * letter (SHIFT+A is the spade in the start-up set). The picture (the screen and the keyboard) goes to
 * `C64_KEYBOARD_SHOTS` (default `.local/c64-keyboard-check/`). Exits 1 on failure.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   node dev/scripts/c64-keyboard-check.cjs
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const SHOTS = process.env.C64_KEYBOARD_SHOTS ?? path.join(REPO_ROOT, ".local/c64-keyboard-check");
const KEYBOARD_BUTTON = 'button[aria-label="Show/Hide keyboard"]';

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "c64-kbd-"));
  fs.mkdirSync(SHOTS, { recursive: true });
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };

  const klive = await launchKlive({
    home: path.join(work, "home"),
    userHome: path.join(work, "user"),
    globalSettings: {
      emuViewOptions: { showMediaInfo: true, showKeyboard: false },
      emuOptions: { keyboardPanelHeight: "330px" }
    },
    sessionSettings: { machineId: "c64", modelId: "c64-pal" }
  });
  const { cmd, sleep } = klive;
  try {
    await cmd("em-start", 2000);
    await sleep(4000);
    let emu = await klive.emu({ width: 1100, height: 1000 });
    await emu.locator(KEYBOARD_BUTTON).first().click({ force: true });
    await sleep(1500);
    emu = await klive.emu({ width: 1100, height: 1000 });

    const keys = await emu.locator("[data-c64-key]").count();
    check(keys === 66, `the keyboard draws 66 keys (65 codes, the left SHIFT twice): ${keys}`);
    if (keys !== 66)
      throw new Error(
        `no keyboard: ${(await emu.evaluate(() => document.body.innerText)).slice(0, 200)}`
      );

    /** Clicks a zone of a key and waits for the machine to take it */
    const click = async (name, zone = "main", index = 0) => {
      const target = emu
        .locator(`[data-c64-key="${name}"]`)
        .nth(index)
        .locator(`[data-zone="${zone}"]`)
        .first();
      const box = await target.boundingBox();
      await emu.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await emu.mouse.down();
      await sleep(120);
      await emu.mouse.up();
      await sleep(180);
    };
    // --- 10 "♥£" then RETURN: the line goes into BASIC's program, which LIST shows
    for (const k of ["N1", "N0"]) await click(k);
    await click("N2", "shift"); // "
    await click("S", "shift"); // the heart (SHIFT+S)
    await click("Pound"); // £
    await click("N2", "shift"); // "
    await click("Return");
    // --- SHIFT LOCK on, a letter (a graphic), off again, then LIST
    await click("LShift", "lock", 0);
    await click("A");
    await click("LShift", "lock", 0);
    await click("Return");
    for (const k of ["L", "I", "S", "T"]) await click(k);
    await click("Return");
    await sleep(800);
    const file = path.join(SHOTS, "01-keyboard.png");
    await emu.screenshot({ path: file });
    console.log(`     picture: ${file}`);
  } catch (e) {
    check(false, `the run: ${e.message}`);
  } finally {
    await klive.close?.();
    await klive.app?.close?.().catch(() => undefined);
  }
  if (failures.length) {
    console.log(`\n${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll checks passed");
})();
