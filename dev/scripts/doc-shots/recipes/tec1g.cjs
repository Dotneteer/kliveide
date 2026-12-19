/**
 * The running-app check of the TEC-1G front panel (`dev/plans/TEC1G_PLAN.md`, milestone f): the EMU window shows the
 * panel in place of a screen, with the character LCD, the digits and the keypad. With no MON3 in the settings the chip
 * holds DIAGs alone (D2), so the picture is DIAGs' main menu, which needs no user file and is the same on every
 * machine. It verifies before it photographs:
 * - the panel's SVG and its LCD are there and the canvas is not, and the hex keypad's keys are;
 * - the LCD's pixels change while DIAGs runs its self-tests and then hold still at its menu.
 *
 * Output: `.local/doc-shots/tec1g/panel.png` (staging; the TEC-1G guide has no pictures yet, as the TEC-1's has none).
 */
const h = require("../guides-helpers.cjs");

/** A fingerprint of the LCD's lit pixels */
const lcdPixels = (emu) =>
  emu.evaluate(() =>
    // --- One path per cell holds its lit dots (`FrontPanelView`'s characterLcd)
    Array.from(document.querySelectorAll('[data-character-lcd] path[fill="var(--device-lcd-dot-on)"]'))
      .map((e) => e.getAttribute("d") ?? "")
      .join("|")
  );

module.exports = {
  name: "tec1g",
  window: { width: 1280, height: 900, sessionSettings: { machineId: "tec1g", modelId: "tec1g" } },

  async run(klive) {
    const emu = await klive.emu({ width: 1000, height: 860 });
    const layout = await emu.evaluate(() => ({
      panel: !!document.querySelector('[data-front-panel="tec1g"]'),
      lcd: !!document.querySelector("[data-character-lcd]"),
      canvas: !!document.querySelector("canvas"),
      keys: document.querySelectorAll("[data-key-code]").length
    }));
    if (!layout.panel || !layout.lcd || layout.canvas || layout.keys < 20) {
      throw new Error(`layout: ${JSON.stringify(layout)}`);
    }

    await klive.cmd("em-start", 1000);
    const early = await lcdPixels(emu);
    // --- DIAGs reaches its menu about 12 s of machine time after power-on (test/tec1g-hw/diags.test.ts)
    await h.sleep(15000);
    const menu = await lcdPixels(emu);
    await h.sleep(1000);
    const still = await lcdPixels(emu);
    if (!menu.replace(/\|/g, "")) throw new Error("the LCD shows nothing at DIAGs' menu");
    if (menu === early) throw new Error("the LCD did not change while DIAGs ran");
    if (menu !== still) throw new Error("the LCD does not hold still at DIAGs' menu");
    console.log(`  ✓ panel, LCD and ${layout.keys} keys; DIAGs ran to a steady menu`);
    await h.park(emu);
    await klive.shot(h.ROOT, "tec1g/panel.png", { page: emu });
  }
};
