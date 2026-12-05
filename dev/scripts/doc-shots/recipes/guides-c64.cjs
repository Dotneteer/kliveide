/*
 * Guides screenshots of the Commodore 64 (`docs/content/en/guides/machines/commodore-64.mdx`):
 *
 * - `machines/commodore-64/c64-keyboard.webp` — the EMU window of a PAL C64 at READY with a BASIC line typed,
 *   and the on-screen keyboard under it.
 *
 * The machine boots to READY in about three seconds; the recipe then types a line.
 */
const h = require("../guides-helpers.cjs");
const { step, reportFailures } = require("../guides-helpers-shot.cjs");

const KEYBOARD_BUTTON = 'button[aria-label="Show/Hide keyboard"]';

/** A line of text as host key codes (letters, digits and spaces only), then ENTER */
function keysOf(line) {
  const keys = [];
  for (const ch of line) {
    if (ch === " ") keys.push("Space");
    else if (/[0-9]/.test(ch)) keys.push(`Digit${ch}`);
    else if (/[A-Z]/.test(ch)) keys.push(`Key${ch}`);
    else throw new Error(`The recipe cannot type "${ch}"`);
  }
  keys.push("Enter");
  return keys;
}

module.exports = {
  name: "guides-c64",
  window: {
    width: 1280,
    height: 820,
    sideBarWidth: "320px",
    globalSettings: {
      emuViewOptions: { showMediaInfo: true, showKeyboard: false },
      emuOptions: { keyboardPanelHeight: "330px" }
    },
    sessionSettings: { machineId: "c64", modelId: "c64-pal" }
  },

  async run(klive) {
    let emu = await klive.emu({ width: 820, height: 980 });

    await step(klive, "boot", async () => {
      await klive.cmd("em-start", 2000);
      // --- The KERNAL's memory test, then READY
      await h.sleep(5000);
      emu = await klive.emu({ width: 820, height: 980 });
      await h.press(emu, keysOf("10 PRINT 42"));
      await h.sleep(1000);
    });

    await step(klive, "keyboard", async () => {
      emu = await klive.emu({ width: 820, height: 980 });
      await emu.locator(KEYBOARD_BUTTON).first().click({ force: true });
      await h.sleep(1500);
      await h.park(emu);
      await klive.shot(h.ROOT, "en/guides/machines/commodore-64/c64-keyboard.webp", { displayWidth: 760, page: emu });
      await emu.locator(KEYBOARD_BUTTON).first().click({ force: true });
      await h.sleep(800);
    });

    reportFailures();
  }
};
