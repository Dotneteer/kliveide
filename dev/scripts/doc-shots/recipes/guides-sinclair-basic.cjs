/**
 * Guides screenshots of Sinclair BASIC listings (`docs/content/en/guides/languages/sinclair-basic`):
 *
 * - `rom-error.webp` — a listing in the editor with a line the ROM's own syntax check refuses,
 *   marked where the ROM put its error cursor;
 * - `running.webp` — the same program, corrected, after Run: the emulator's screen.
 */
const { fixtureProjectFolder } = require("../harness.cjs");
const h = require("../guides-helpers.cjs");

const FILE = "code/hello.sbas";
const LISTING = (line30) =>
  [
    "# A Sinclair BASIC listing: numbered lines, as typed into the Spectrum",
    "#!name hello",
    "",
    "10 BORDER 1: PAPER 1: INK 7: CLS",
    '20 PRINT AT 10,8;"Hello from Klive!"',
    line30,
    "40 PRINT AT 21,0;\"Press a key\"",
    "50 PAUSE 0: GO TO 10",
    ""
  ].join("\n");
/** The editor line of line 30 */
const ERROR_LINE = 6;
const EDITOR = ".monaco-editor";

module.exports = {
  name: "guides-sinclair-basic",
  window: {
    width: 1280,
    height: 820,
    sideBarWidth: "260px",
    toolPanelHeight: "160px",
    globalSettings: { editorOptions: { allowBackgroundCompile: true } }
  },

  async run(klive) {
    const { ide } = klive;
    const fixture = fixtureProjectFolder(process.env.DOC_SHOTS_PROJECT || "SinclairBasicShots");
    try {
      // --- `FOR i=0 TO 7 BORDER i`: the ROM wants a colon after the FOR statement
      await h.projectWithSource(klive, fixture, {
        machine: "sp48",
        template: "sinclair-basic",
        file: FILE,
        source: LISTING("30 FOR i=0 TO 7 BORDER i: NEXT i")
      });
      await h.showFile(klive, FILE);
      await h.focusIde(klive);
      await h.waitFor(
        async () => (await ide.locator(`${EDITOR} .squiggly-error`).count()) > 0,
        "the ROM's syntax error in the editor",
        30000
      );
      await h.park(ide);
      await klive.shot(EDITOR, "en/guides/languages/sinclair-basic/rom-error.webp", {
        displayWidth: 760,
        crop: { x: 0, y: 0, width: 760, height: 220 },
        markers: { error: { selector: h.lineNumber(ERROR_LINE), x: 3, y: 0.5 } }
      });

      // --- Corrected and run: the program in memory, RUN typed by the machine's own keys
      const fs = require("fs");
      const path = require("path");
      fs.writeFileSync(path.join(fixture.project, FILE), LISTING("30 FOR i=0 TO 7: BORDER i: NEXT i"));
      await klive.cmd("run", 12000);
      const emu = await klive.emu({ width: 820, height: 700 });
      await h.sleep(2500);
      await h.park(emu);
      await klive.shot("canvas", "en/guides/languages/sinclair-basic/running.webp", { displayWidth: 520, page: emu });
      await klive.cmd("em-stop", 1500);
    } finally {
      fixture.cleanup();
    }
  }
};
