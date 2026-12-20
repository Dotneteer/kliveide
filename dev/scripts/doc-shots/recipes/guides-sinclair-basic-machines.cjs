/**
 * Guides screenshots of `docs/content/en/guides/languages/sinclair-basic-machines`, from the page's own
 * programs (`fixtures/guides/sinclair-basic/`, built and run by `test/sinclair-basic/guide-programs.test.ts`):
 *
 * - `invaders-48k.webp` — `invaders.sbas` running on the 48K;
 * - `plus3-rings.webp` — `plus3.sbas` on the +3, after its screen came back from the M: drive.
 */
const fs = require("fs");
const path = require("path");
const { fixtureProjectFolder } = require("../harness.cjs");
const h = require("../guides-helpers.cjs");

const FIXTURES = path.join(__dirname, "..", "fixtures", "guides", "sinclair-basic");
const FILE = "code/program.sbas";
const OUT = "en/guides/languages/sinclair-basic-machines";

/** Creates a project for `machine` with `program` as its build root, runs it and returns the emulator page */
async function runProgram(klive, fixture, machine, program, settle) {
  await h.projectWithSource(klive, fixture, {
    machine,
    template: "sinclair-basic",
    file: FILE,
    source: fs.readFileSync(path.join(FIXTURES, program), "utf8")
  });
  await klive.cmd("run", 15000);
  const emu = await klive.emu({ width: 820, height: 700 });
  await h.sleep(settle);
  return emu;
}

module.exports = {
  name: "guides-sinclair-basic-machines",
  window: { width: 1280, height: 820, sideBarWidth: "260px", toolPanelHeight: "160px" },

  async run(klive) {
    const invaders = fixtureProjectFolder("SinclairBasicInvaders");
    try {
      const emu = await runProgram(klive, invaders, "sp48", "invaders.sbas", 6000);
      await h.park(emu);
      await klive.shot("canvas", `${OUT}/invaders-48k.webp`, { displayWidth: 520, page: emu });
      await klive.cmd("em-stop", 1500);
    } finally {
      invaders.cleanup();
    }

    const rings = fixtureProjectFolder("SinclairBasicRings");
    try {
      // --- CIRCLE is slow; then a key makes the program load the screen back from M:
      const emu = await runProgram(klive, rings, "spp3e", "plus3.sbas", 12000);
      await emu.keyboard.down("Space");
      await h.sleep(300);
      await emu.keyboard.up("Space");
      await h.sleep(4000);
      await h.park(emu);
      await klive.shot("canvas", `${OUT}/plus3-rings.webp`, { displayWidth: 520, page: emu });
      await klive.cmd("em-stop", 1500);
    } finally {
      rings.cleanup();
    }
  }
};
