/**
 * Guides screenshots of the RC2014 (`docs/content/en/guides/machines/rc2014.mdx`):
 *
 * - `machines/rc2014/monitor.webp` — the Classic II after the start: the Small Computer Monitor's prompt, and the strip.
 * - `machines/rc2014/run.webp` — the project template after Run, with a line typed into it.
 * - `machines/rc2014/serial-panel.webp` — the RC2014 Serial panel of the paused template.
 * - `machines/rc2014/zed.webp` — RomWBW's boot prompt on the Zed Pro. It needs the ROM that
 *   `npm run rc2014-roms:fetch -- --romwbw` gets, and is left out without it.
 *
 * The project comes from the default template (`newp rc2014`) in a generated fixture folder, removed afterwards.
 */
const fs = require("fs");
const path = require("path");
const { REPO_ROOT } = require("../../repo-root.cjs");
const { fixtureProjectFolder } = require("../harness.cjs");
const h = require("../guides-helpers.cjs");
const { step, reportFailures, panelShot } = require("../guides-helpers-shot.cjs");

const ROMWBW = path.join(REPO_ROOT, ".local/rc2014/romwbw/RCZ80_std.rom");

/** The machine's items are in the emulator window's menu */
async function emuMenu(klive, id) {
  await klive.app.evaluate(({ BrowserWindow }) => {
    const isEmu = (w) => w.webContents.getURL().includes("?emu");
    for (const w of BrowserWindow.getAllWindows()) w.isFocused = () => isEmu(w);
    BrowserWindow.getAllWindows().find(isEmu)?.emit("focus");
  });
  await h.sleep(1000);
  const found = await klive.app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    item?.click();
    return !!item;
  }, id);
  if (!found) throw new Error(`No menu item ${id}`);
  await h.sleep(3000);
}

module.exports = {
  name: "guides-rc2014",
  window: {
    width: 1280,
    height: 820,
    sideBarWidth: "320px",
    sessionSettings: { machineId: "rc2014", modelId: "classic2" },
    // --- The Machine type menu lists only favourites
    globalSettings: { emuOptions: { machineFavorites: [{ machineId: "rc2014", modelId: "zedpro" }] } }
  },

  async run(klive) {
    const fixture = fixtureProjectFolder(process.env.DOC_SHOTS_PROJECT || "Rc2014Hello");
    const shot = (emu, name) => klive.shot(h.ROOT, `en/guides/machines/rc2014/${name}.webp`, { displayWidth: 760, page: emu });
    try {
      await klive.cmd(`newp rc2014 ${fixture.name} -p "${fixture.parent}" -o`, 8000);
      const emu = await klive.emu({ width: 860, height: 740 });

      await step(klive, "monitor", async () => {
        await klive.cmd("em-start", 4000);
        await h.park(emu);
        await shot(emu, "monitor");
      });

      await step(klive, "run", async () => {
        await klive.cmd("run", 6000);
        await emu.bringToFront();
        await emu.keyboard.type("Is anybody there?", { delay: 60 });
        await h.sleep(800);
        await h.park(emu);
        await shot(emu, "run");
      });

      await step(klive, "serial-panel", async () => {
        await h.focusIde(klive);
        await klive.cmd("em-pause", 1500);
        await h.activity(klive, "Debug");
        await h.sections(klive.ide, ["RC2014 Serial"]);
        await h.sleep(1200);
        await h.park(klive.ide);
        await panelShot(klive, "RC2014 Serial", "en/guides/machines/rc2014/serial-panel.webp", { displayWidth: 320 });
      });

      if (fs.existsSync(ROMWBW)) {
        await step(klive, "zed", async () => {
          await emuMenu(klive, "machine_rc2014_zedpro");
          await klive.app.evaluate(({ dialog }, file) => {
            dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
          }, ROMWBW);
          await emuMenu(klive, "rc2014_rom_file");
          await h.focusIde(klive);
          await klive.cmd("em-start", 7000);
          await emu.bringToFront();
          await h.park(emu);
          await shot(emu, "zed");
        });
      } else {
        console.log("skip zed.webp: npm run rc2014-roms:fetch -- --romwbw");
      }
    } finally {
      fixture.cleanup();
    }
    reportFailures();
  }
};
