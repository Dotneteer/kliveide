/**
 * Guides screenshots of the Z80-MBC2 (`docs/content/en/guides/machines/z80-mbc2.mdx`), none of which needs an SD card, so
 * no third-party software is in a picture:
 *
 * - `machines/z80-mbc2/boot-menu.webp` — a new board's terminal with the boot menu, and the strip.
 * - `machines/z80-mbc2/run.webp` — the project template after Run, with a line typed into it.
 * - `machines/z80-mbc2/ios-panel.webp` — the IOS panel of the paused template.
 * - `machines/z80-mbc2/gpio-panel.webp` — the port expander's panel while a program copies port A to port B.
 *
 * The project comes from the default template (`newp mbc2`) in a generated fixture folder, removed afterwards.
 */
const fs = require("fs");
const path = require("path");
const { fixtureProjectFolder } = require("../harness.cjs");
const h = require("../guides-helpers.cjs");
const { step, reportFailures, panelShot } = require("../guides-helpers-shot.cjs");

module.exports = {
  name: "guides-mbc2",
  window: {
    width: 1280,
    height: 820,
    sideBarWidth: "320px",
    sessionSettings: { machineId: "mbc2", modelId: "mbc2" }
  },

  async run(klive) {
    const fixture = fixtureProjectFolder(process.env.DOC_SHOTS_PROJECT || "Mbc2Hello");
    try {
      await klive.cmd(`newp mbc2 ${fixture.name} -p "${fixture.parent}" -o`, 8000);
      const emu = await klive.emu({ width: 860, height: 700 });

      await step(klive, "boot-menu", async () => {
        await klive.cmd("em-start", 2500);
        await h.park(emu);
        await klive.shot(h.ROOT, "en/guides/machines/z80-mbc2/boot-menu.webp", { displayWidth: 760, page: emu });
      });

      await step(klive, "run", async () => {
        await klive.cmd("run", 5000);
        await emu.bringToFront();
        await emu.keyboard.type("Is anybody there?", { delay: 60 });
        await h.sleep(800);
        await h.park(emu);
        await klive.shot(h.ROOT, "en/guides/machines/z80-mbc2/run.webp", { displayWidth: 760, page: emu });
      });

      await step(klive, "ios-panel", async () => {
        await h.focusIde(klive);
        await klive.cmd("em-pause", 1500);
        await h.activity(klive, "Debug");
        await h.sections(klive.ide, ["Z80-MBC2 IOS"]);
        await h.sleep(1200);
        await h.park(klive.ide);
        await panelShot(klive, "Z80-MBC2 IOS", "en/guides/machines/z80-mbc2/ios-panel.webp", { displayWidth: 320 });
      });

      await step(klive, "gpio-panel", async () => {
        const io = (code, value) => `    ld a,${code}\n    out (1),a\n    ld a,${value}\n    out (0),a\n`;
        // --- A line of text, then port A (pull-ups on) copied to port B (outputs)
        fs.writeFileSync(
          path.join(fixture.parent, fixture.name, "code", "code.kz80.asm"),
          `    .model Z80MBC2\n    .org 0\nStart:\n    ld hl,Text\nPrint:\n    ld a,(hl)\n    or a\n    jr z,Setup\n    ld b,a\n    ld a,1\n    out (1),a\n    ld a,b\n    out (0),a\n    inc hl\n    jr Print\nSetup:\n${io(6, 0)}${io(7, 255)}Loop:\n    ld a,81h\n    out (1),a\n    in a,(0)\n    ld b,a\n    ld a,4\n    out (1),a\n    ld a,b\n    out (0),a\n    jr Loop\nText:\n    .defm "Port B shows port A."\n    .defb 13,10,0\n`
        );
        await h.focusIde(klive);
        // --- The machine's items are in the emulator window's menu
        await klive.app.evaluate(({ BrowserWindow }) => {
          const isEmu = (w) => w.webContents.getURL().includes("?emu");
          for (const w of BrowserWindow.getAllWindows()) w.isFocused = () => isEmu(w);
          BrowserWindow.getAllWindows().find(isEmu)?.emit("focus");
        });
        await h.sleep(1000);
        await klive.app.evaluate(({ Menu }) => {
          Menu.getApplicationMenu()?.getMenuItemById("mbc2_module_gpio")?.click();
        });
        await h.sleep(3000);
        await klive.cmd("run", 5000);
        await emu.bringToFront();
        await emu.getByTestId("mbc2-pin-GPA2").click();
        await h.park(emu);
        await h.sleep(500);
        await klive.shot(h.ROOT, "en/guides/machines/z80-mbc2/gpio-panel.webp", { displayWidth: 760, page: emu });
      });
    } finally {
      fixture.cleanup();
    }
    reportFailures();
  }
};
