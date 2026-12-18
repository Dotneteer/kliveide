/**
 * The running-app check of the Southern Cross front panel (`dev/plans/SOUTHERN_CROSS_PLAN.md`, milestone b):
 * the EMU window shows the panel in place of a screen, the monitor's 2000 00 lit, and no keyboard split.
 * It verifies before it photographs:
 * - the panel's SVG is there and the canvas is not;
 * - after the monitor has booted, exactly the lights of "2000 00" show at full brightness;
 * - the panel keeps its lights steady across frames (no flicker under the monitor's scan).
 *
 * Output: `.local/doc-shots/southern-cross/panel.png` (staging only; the guide's pictures come in milestone e).
 */
const h = require("../guides-helpers.cjs");

/** The opacities of the 49 lights, in light order (digit d segment s = d*8+s, HALT = 48) */
const lights = (emu) =>
  emu.evaluate(() => {
    const svg = document.querySelector("[data-front-panel]");
    if (!svg) return null;
    return Array.from(svg.querySelectorAll("[opacity]")).map((e) => Number(e.getAttribute("opacity")));
  });

module.exports = {
  name: "southern-cross",
  window: { width: 1280, height: 820, sessionSettings: { machineId: "scross", modelId: "sc33" } },

  async run(klive) {
    const emu = await klive.emu({ width: 900, height: 760 });
    const layout = await emu.evaluate(() => ({
      panel: !!document.querySelector('[data-front-panel="southernCross"]'),
      canvas: !!document.querySelector("canvas"),
      keys: document.querySelectorAll("[data-key-code]").length
    }));
    if (!layout.panel || layout.canvas || layout.keys !== 21) throw new Error(`layout: ${JSON.stringify(layout)}`);

    await klive.cmd("em-start", 2500);
    // --- SVG order: digits left to right (digit 5 first), then the HALT LED. Full brightness only.
    const font = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
    const expected = [font[2], font[0], font[0], font[0], font[0] | 0x80, font[0] | 0x80]
      .flatMap((p) => [0, 1, 2, 3, 4, 5, 6, 7].map((s) => ((p >> s) & 1 ? 1 : 0)))
      .concat([0]);
    const samples = [];
    for (let i = 0; i < 5; i++) {
      samples.push(await lights(emu));
      await h.sleep(170);
    }
    for (const sample of samples) {
      const shown = sample.map((o) => (o > 0.97 ? 1 : o < 0.03 ? 0 : o));
      if (JSON.stringify(shown) !== JSON.stringify(expected)) {
        throw new Error(`lights: ${JSON.stringify(shown)} expected ${JSON.stringify(expected)}`);
      }
    }
    console.log("  ✓ 2000 00 lit, steady over 5 samples; no canvas; 21 keys");
    await h.park(emu);
    await klive.shot(h.ROOT, "southern-cross/panel.png", { page: emu });
  }
};
