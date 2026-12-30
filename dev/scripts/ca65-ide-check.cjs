/**
 * A ca65 project in the running IDE (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18; for the VIC-20
 * `dev/plans/commodore/VIC20.md` step 9m), with an installed cc65 (Klive finds it on the PATH or in the usual folders).
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness), creates a C64 (or VIC-20) project from the ca65
 * template and runs it (the EMU window's picture is saved to be looked at). Then it replaces the code with a small
 * program, sets a source breakpoint and starts `debug`: the execution point follows the `.s` source through the
 * breakpoint, Step Into, Step Over and Step Out. Settings › Integrations shows the cc65 found with ca65's version and,
 * for this project, the linker configuration row. `expc -f lbl` writes the build's labels in VICE's form;
 * `vice-labels` imports a label file, whose names `dis` then shows, and a change to the file reaches `dis` without a
 * command. On the VIC-20 the template then also runs with 3K and 8K of RAM, where BASIC starts elsewhere, and exports a `.prg`.
 * Exits 1 on failure.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   node dev/scripts/ca65-ide-check.cjs [c64|vic20]
 *
 * The pictures go to `CA65_IDE_SHOTS` (default `.local/ca65-ide-check/<machine>/`).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const SHOTS = process.env.CA65_IDE_SHOTS ?? path.join(REPO_ROOT, `.local/ca65-ide-check/${process.argv[2] ?? "c64"}`);

/** The machine, where its program starts, and RAM for `dis` to read */
const MACHINE = process.argv[2] ?? "c64";
const { START, SPARE, SESSION } = {
  c64: { START: "0801", SPARE: 0xc000, SESSION: {} },
  vic20: { START: "1001", SPARE: 0x1c00, SESSION: { sessionSettings: { machineId: "vic20", modelId: "vic20-pal", config: {} } } }
}[MACHINE];

const PROGRAM = [
  '        .segment "CODE"', // 1
  "start:  ldx #3", // 2
  "loop:   jsr step", // 3
  "        dex", // 4
  "        bne loop", // 5
  "        rts", // 6
  "step:   txa", // 7
  "        sta last", // 8
  "        rts", // 9
  "last:   .byte 0", // 10
  ""
];
const line = (n) => PROGRAM[n - 1];

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ca65-ide-"));
  fs.mkdirSync(SHOTS, { recursive: true });
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };

  const klive = await launchKlive({ home: path.join(work, "home"), height: 900, userHome: path.join(work, "user"), ...SESSION });
  const { app, ide, cmd, sleep } = klive;
  const emuText = async () => {
    const emu = app.windows().find((w) => w.url().includes("?emu"));
    return (await emu.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
  };
  const ideText = async () => (await ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
  const executionLine = () =>
    ide.evaluate(() => {
      const deco = document.querySelector('[class*="activeBreakpointLine"]');
      if (!deco) return undefined;
      const top = deco.getBoundingClientRect().top;
      const row = [...document.querySelectorAll(".monaco-editor .view-line")].find(
        (l) => Math.abs(l.getBoundingClientRect().top - top) < 2
      );
      return row?.textContent.replace(/ /g, " ");
    });
  const waitPaused = async () => {
    for (const start = Date.now(); Date.now() - start < 30000; await sleep(250)) {
      const pc = /Paused \(PC: \$([0-9A-F]{4})\)/i.exec(await emuText())?.[1];
      if (pc) return pc;
    }
    return undefined;
  };
  const waitLine = async (expected) => {
    let current;
    for (const start = Date.now(); Date.now() - start < 10000; await sleep(300)) {
      current = await executionLine();
      if (current === expected) return current;
    }
    return current;
  };
  let shotNo = 0;
  const shot = async (page, name) => {
    const file = path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-${name}.png`);
    await page.screenshot({ path: file });
    console.log(`     picture: ${file}`);
  };
  const expectStop = async (lineNo, what) => {
    const pc = await waitPaused();
    const at = await waitLine(line(lineNo));
    check(!!pc && at === line(lineNo), `${what}: paused at $${pc}, execution point on ${JSON.stringify(at)} (line ${lineNo})`);
    await shot(ide, what.replace(/\W+/g, "-").toLowerCase());
  };
  /** The output of a command, read from the command pane's text after it ran */
  const disText = async (command) => {
    await cmd(command, 1500);
    return ideText();
  };

  try {
    const projects = path.join(work, "projects");
    fs.mkdirSync(projects, { recursive: true });

    // --- 1. The ca65 template builds and runs: its message on the screen
    await cmd(`newp ${MACHINE} ca65check ca65 -p "${projects}"`, 5000);
    const folder = path.join(projects, "ca65check");
    check(fs.existsSync(path.join(folder, "code", "main.s")), "newp ... ca65 creates code/main.s from the template");
    await cmd(`open "${folder}"`, 8000);
    await cmd("nav code/main.s", 3000);
    await cmd("run", 10000);
    check(!/No compiler is registered|Error:/.test(await ideText()), "run builds the .s build root with no error");
    await shot(await klive.emu({ width: 900, height: 760 }), "template-runs");
    check(!/Paused/i.test(await emuText()), "the template runs without stopping");
    await cmd("em-stop", 2000);

    // --- 2. Source-level debugging of a .s file
    await cmd(`newp ${MACHINE} ca65debug ca65 -p "${projects}"`, 5000);
    const debugFolder = path.join(projects, "ca65debug");
    fs.writeFileSync(path.join(debugFolder, "code", "main.s"), PROGRAM.join("\n"));
    await cmd(`open "${debugFolder}"`, 8000);
    await cmd("nav code/main.s", 3000);
    await cmd("bp-set [code/main.s]:3", 1200);
    await cmd("debug", 6000);
    await expectStop(3, "the breakpoint in the .s source");
    await cmd("em-sti", 1000);
    await expectStop(7, "Step Into enters step");
    await cmd("em-sto", 1000);
    await expectStop(8, "Step Over moves to the next instruction");
    await cmd("em-out", 1000);
    await expectStop(4, "Step Out returns past the JSR");
    await cmd("bp-ea", 800);
    await cmd("em-stop", 2000);

    // --- 3. Settings › Integrations: the cc65 found, ca65's version, and the project's linker configuration
    await app.evaluate(({ app: electronApp, BrowserWindow }) => {
      electronApp.focus({ steal: true });
      const win = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes("?emu"));
      win?.show();
      win?.focus();
    });
    await sleep(500);
    await cmd("settings integrations", 2500);
    const cc65Row = (await ide.getByTestId("settings-row-cc65").textContent()) ?? "";
    check(/ca65 V\d/.test(cc65Row), `the cc65 row shows ca65's version (${cc65Row.replace(/\s+/g, " ").trim()})`);
    const cfgRow = (await ide.getByTestId("settings-row-ca65LinkerConfig").count()) > 0;
    check(cfgRow, "the project shows the linker configuration row");
    await shot(ide, "settings-integrations");
    await ide.keyboard.press("Escape");
    await sleep(500);

    // --- 4. The .lbl export: the build's labels in VICE's form
    const lblFile = path.join(work, "debug.lbl");
    await cmd(`expc "${lblFile}" -f lbl`, 4000);
    const exported = fs.existsSync(lblFile) ? fs.readFileSync(lblFile, "utf8") : "";
    check(new RegExp(`^al C:${START} \\.start$`, "m").test(exported) && /^al C:[0-9A-F]{4} \.step$/m.test(exported), "expc -f lbl writes .start where the program starts, and step");

    // --- 5. Imported VICE labels: `vice-labels` adds a file, `dis` names its addresses, and a change is followed
    fs.writeFileSync(path.join(debugFolder, "ext.lbl"), "al C:c100 .ext_routine\n");
    await cmd("vice-labels ext.lbl", 2000);
    const project = JSON.parse(fs.readFileSync(path.join(debugFolder, "klive.project"), "utf8"));
    check(JSON.stringify(project.settings?.c64?.labelFiles) === '["ext.lbl"]', "vice-labels writes c64.labelFiles into the project");
    // --- jsr $c100 in spare RAM
    const at = (n) => `$${(SPARE + n).toString(16)}`;
    for (const [i, b] of ["$20", "$00", "$c1"].entries()) await cmd(`setmem ${at(i)} ${b}`, 300);
    check(/jsr\s+ext_routine/i.test(await disText(`dis ${at(0)} ${at(2)}`)), "dis names the imported label: jsr ext_routine");
    fs.writeFileSync(path.join(debugFolder, "ext.lbl"), "al C:c100 .renamed\n");
    await sleep(2000);
    check(/jsr\s+renamed/i.test(await disText(`dis ${at(0)} ${at(2)}`)), "a change to the label file reaches dis: jsr renamed");
    await shot(ide, "imported-labels");

    // --- 6. The VIC-20's template follows the RAM expansion: one source, linked where BASIC starts
    for (const [name, vic20Ram, start] of MACHINE === "vic20" ? [["ram3k", 1, 0x0401], ["ram8k", 2, 0x1201]] : []) {
      await cmd(`newp vic20 ${name} ca65 -p "${projects}"`, 5000);
      const file = path.join(projects, name, "klive.project");
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), config: { vic20Ram } }, null, 2));
      await cmd(`open "${path.join(projects, name)}"`, 8000);
      await cmd("run", 10000);
      await shot(await klive.emu({ width: 900, height: 760 }), `template-${name}`);
      const prg = path.join(work, `${name}.prg`);
      await cmd(`expc "${prg}" -f prg`, 4000);
      const at = fs.existsSync(prg) ? fs.readFileSync(prg).readUInt16LE(0) : 0;
      check(at === start, `${name}: the template's .prg loads at $${at.toString(16)}`);
      await cmd("em-stop", 2000);
    }
  } catch (err) {
    check(false, `the check ran to its end (${err.message})`);
  } finally {
    await klive.close().catch(() => undefined);
    fs.rmSync(work, { recursive: true, force: true });
  }
  console.log(failures.length ? `\n${failures.length} check(s) failed` : "\nAll checks passed");
  process.exit(failures.length ? 1 : 0);
})();
