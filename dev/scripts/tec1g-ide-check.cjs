/**
 * The TEC-1G in the running IDE (`dev/plans/TEC1G_PLAN.md`, milestone f; `dev/ai/tec-1g.md`): a Klive assembler
 * project on the TEC-1G, debugged from its source, and the Serial Terminal.
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness), creates a TEC-1G project from the default
 * template in a temporary folder, replaces its code with a small program, sets a source breakpoint and starts `debug`.
 * Run waits at the monitor's key loop, writes the code, sets the monitor's address and presses its keys. The check
 * follows the execution point through the breakpoint, Step Into, Step Over, Step Out and a second hit, then opens the
 * Serial Terminal. Exits 1 on failure.
 *
 * MON3 is the user's file (D2): with `TEC1G_MON3=<file>` or `.local/tec1g/mon3.rom` the project runs under MON3 and
 * the terminal must show MON3's cold-start banner; without it the project runs under the shipped MON-1B with the NMI
 * jumper on the keypad, and the terminal is only opened.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   xvfb-run -a node dev/scripts/tec1g-ide-check.cjs                  # (xvfb-run only without a display)
 *
 * `TEC1G_IDE_SHOTS=<folder>` also saves a screenshot of the IDE at each stop.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const PROGRAM = [
  "    .model TEC1G", // 1
  "    .org 4000H", // 2
  "Start:", // 3
  "    ld b,3", // 4
  "Loop:", // 5
  "    call Step", // 6
  "    djnz Loop", // 7
  "Done:", // 8
  "    jr Done", // 9
  "Step:", // 10
  "    ld a,b", // 11
  "    ld (Last),a", // 12
  "    ret", // 13
  "Last:", // 14
  "    .defb 0", // 15
  ""
];
const line = (n) => PROGRAM[n - 1];

function mon3Path() {
  const candidates = [process.env.TEC1G_MON3, path.join(REPO_ROOT, ".local", "tec1g", "mon3.rom")];
  return candidates.find((p) => p && fs.existsSync(p));
}

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "tec1g-ide-"));
  const shots = process.env.TEC1G_IDE_SHOTS;
  const mon3 = mon3Path();
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };
  console.log(mon3 ? `MON3: ${mon3}` : "No MON3 image: running under MON-1B with keypad NMI");

  // --- A blank image in the TEC-1G's SD card slot, as a saved session restores it (`appSettings.media`)
  const sdImage = path.join(work, "blank-sd.img");
  fs.writeFileSync(sdImage, Buffer.alloc(4 * 1024 * 1024));
  const klive = await launchKlive({
    home: path.join(work, "home"),
    height: 900,
    userHome: path.join(work, "user"),
    sessionSettings: { media: { tec1gSdCard: sdImage } }
  });
  const { app, ide, cmd, sleep } = klive;
  const emuText = async () => {
    const emu = app.windows().find((w) => w.url().includes("?emu"));
    return (await emu.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
  };
  const executionLine = () =>
    ide.evaluate(() => {
      const deco = document.querySelector('[class*="activeBreakpointLine"]');
      if (!deco) return undefined;
      const top = deco.getBoundingClientRect().top;
      const row = [...document.querySelectorAll(".monaco-editor .view-line")].find(
        (l) => Math.abs(l.getBoundingClientRect().top - top) < 2
      );
      return row?.textContent.replace(/\u00a0/g, " ");
    });
  const waitPaused = async () => {
    const start = Date.now();
    while (Date.now() - start < 30000) {
      const pc = /Paused \(PC: \$([0-9A-F]{4})\)/i.exec(await emuText())?.[1];
      if (pc) return pc;
      await sleep(250);
    }
    return undefined;
  };
  const waitLine = async (expected) => {
    let current;
    const start = Date.now();
    while (Date.now() - start < 10000) {
      current = await executionLine();
      if (current === expected) return current;
      await sleep(300);
    }
    return current;
  };
  const shot = async (name) => shots && (await ide.screenshot({ path: path.join(shots, `tec1g-${name}.png`) }));
  const expectStop = async (lineNo, what) => {
    const pc = await waitPaused();
    const at = await waitLine(line(lineNo));
    check(!!pc && at === line(lineNo), `${what}: paused at $${pc}, execution point on ${JSON.stringify(at)} (line ${lineNo})`);
    await shot(what.replace(/\W+/g, "-").toLowerCase());
  };
  const waitIdeText = async (pattern, ms) => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const text = await ide.evaluate(() => document.body.innerText);
      if (pattern.test(text)) return true;
      await sleep(300);
    }
    return false;
  };

  try {
    const projects = path.join(work, "projects");
    fs.mkdirSync(projects, { recursive: true });
    await cmd(`newp tec1g tec1gcheck -p "${projects}"`, 5000);
    const folder = path.join(projects, "tec1gcheck");
    fs.writeFileSync(path.join(folder, "code", "code.kz80.asm"), PROGRAM.join("\n"));
    // --- The machine's settings live in the project file: MON3 from the user's file, or MON-1B on keypad NMI
    const projectFile = path.join(folder, "klive.project");
    const project = JSON.parse(fs.readFileSync(projectFile, "utf8"));
    project.config = {
      ...project.config,
      ...(mon3 ? { tec1gMon3File: mon3 } : { tec1gRom: "mon1b", tec1gNmi: "keypad" })
    };
    // --- The GPIO SD card (its blank image is in the session's media): its size and sectors come through card 3
    if (mon3) project.config.tec1gCardSd = true;
    fs.writeFileSync(projectFile, JSON.stringify(project, null, 2));
    await cmd(`open "${folder}"`, 8000);

    // --- The Serial Terminal: MON3's cold start sends its banner at 4800 baud
    await cmd("show-serial-terminal", 2000);
    check(await waitIdeText(/4800 baud/, 5000), "the Serial Terminal opens and shows the line's speed");
    if (mon3) {
      await cmd("em-start", 3000);
      check(await waitIdeText(/TEC-1G Connected/, 10000), "the terminal shows MON3's banner");
    }
    await shot("serial-terminal");

    await cmd("nav code/code.kz80.asm", 3000);
    await cmd("bp-set [code/code.kz80.asm]:6", 1200);
    await cmd("debug", 8000);

    await expectStop(6, "the breakpoint in the code");
    await cmd("em-sti", 1000);
    await expectStop(11, "Step Into enters Step");
    await cmd("em-sto", 1000);
    await expectStop(12, "Step Over moves to the next instruction");
    await cmd("em-out", 1000);
    await expectStop(7, "Step Out returns past the CALL");
    await cmd("em-debug", 1000);
    await expectStop(6, "Continue hits the breakpoint again");

    if (mon3) {
      // --- MON3's own code, found by its bytes: `ld hl,MCB / set 7,(hl)` after the cold start's CMD0 found a card
      // --- (mon3.z80 L396-401), and `ld hl,MSG_MBR_BAD`, FATerror2, which only a sector 0 read from the image reaches
      const rom = fs.readFileSync(mon3);
      const set7 = 0xc000 + rom.indexOf(Buffer.from([0x21, 0x88, 0x08, 0xcb, 0xfe])) + 3;
      const message = 0xc000 + rom.indexOf(Buffer.from("MBR Illegal "));
      const mbrError = 0xc000 + rom.indexOf(Buffer.from([0x21, message & 0xff, message >> 8]));
      const hex = (n) => n.toString(16).toUpperCase().padStart(4, "0");
      await cmd("em-stop", 2000);
      await cmd("bp-ea", 1000);
      await cmd(`bp-set $${hex(set7)}`, 1000);
      await cmd(`bp-set $${hex(mbrError)}`, 1000);
      await cmd("em-debug", 3000);
      check((await waitPaused()) === hex(set7), `the SD card: MON3's cold start finds it (paused at $${hex(set7)})`);
      await cmd("em-debug", 3000);
      await sleep(2000);
      // --- Main Menu: + to Drive Access, GO, GO on Catalog: MON3 reads sector 0 and finds no MBR
      const emu = app.windows().find((w) => w.url().includes("?emu"));
      await emu.bringToFront();
      for (const key of ["Equal", "Enter", "Enter"]) {
        await emu.keyboard.down(key);
        await sleep(150);
        await emu.keyboard.up(key);
        await sleep(600);
      }
      check(
        (await waitPaused()) === hex(mbrError),
        `the SD card: Catalog reads sector 0 of the image through the main process (paused at $${hex(mbrError)})`
      );
      await shot("sd-card");
    }
  } catch (err) {
    failures.push(String(err));
    console.log(`FAIL ${err}`);
  } finally {
    await app.close();
  }
  if (failures.length > 0) {
    console.log(`\n${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log("\nAll TEC-1G IDE checks passed.");
})();
