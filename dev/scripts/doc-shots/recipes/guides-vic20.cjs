/*
 * Guides screenshots of the VIC-20 (`docs/content/en/guides/machines/vic-20.mdx`):
 *
 * - `machines/vic-20/vic20-keyboard.webp`: the EMU window of a PAL VIC-20 at READY with a BASIC line typed,
 *   and the on-screen keyboard under it.
 * - `machines/vic-20/vic20-vic-panel.webp`: the VIC panel of the Debug activity, the machine paused.
 */
const h = require("../guides-helpers.cjs");
const { step, panelShot, reportFailures } = require("../guides-helpers-shot.cjs");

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
  name: "guides-vic20",
  window: {
    width: 1280,
    height: 820,
    sideBarWidth: "400px",
    globalSettings: {
      emuViewOptions: { showMediaInfo: true, showKeyboard: false },
      emuOptions: { keyboardPanelHeight: "330px" }
    },
    sessionSettings: { machineId: "vic20", modelId: "vic20-pal" }
  },

  async run(klive) {
    let emu = await klive.emu({ width: 820, height: 980 });

    await step(klive, "boot", async () => {
      await klive.cmd("em-start", 2000);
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
      await klive.shot(h.ROOT, "en/guides/machines/vic-20/vic20-keyboard.webp", { displayWidth: 760, page: emu });
      await emu.locator(KEYBOARD_BUTTON).first().click({ force: true });
      await h.sleep(800);
    });

    await step(klive, "vic-panel", async () => {
      await klive.cmd("em-pause", 1500);
      await h.hideEmu(klive);
      await h.focusIde(klive);
      await h.activity(klive, "Debug");
      await h.sections(klive.ide, ["VIC"]);
      await h.park(klive.ide);
      await panelShot(klive, "VIC", "en/guides/machines/vic-20/vic20-vic-panel.webp", { displayWidth: 380, maxHeight: 820 });
    });

    reportFailures();
  }
};
