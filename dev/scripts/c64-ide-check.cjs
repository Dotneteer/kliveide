/**
 * The C64 in the running IDE (`dev/plans/commodore/IDE_INTEGRATION.md` §9, steps 7a-7c): a Klive 6502
 * assembler project on the C64, created, run and debugged from its source.
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness), creates a C64 project from the
 * default template in a temporary folder and runs it (the template prints two lines and returns to READY:
 * the EMU window's picture is saved to be looked at). Then it replaces the code with a small program, sets a
 * source breakpoint and starts `debug`: the machine boots to READY, the IDE writes the program and types RUN,
 * and the `.basicstart` stub's SYS calls the code. The check follows the execution point in the editor through
 * the breakpoint, Step Into (into a subroutine), Step Over, Step Out (back past the JSR) and a second hit;
 * a breakpoint in the KERNAL's interrupt handler stops the machine there; without breakpoints the program
 * returns to READY. The Execution History lists the 6502's instructions and their register changes, and Step Back,
 * Step Forward, Reverse Continue and Return to Present move the execution point through the past (step 7f). A
 * state file saved while drive 8 loads a directory is loaded after the machine has moved on:
 * the directory still arrives, and the disk's file is untouched (step 7e). Exits 1 on failure.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   node dev/scripts/c64-ide-check.cjs [<a.d64>]                         # any D64 with a directory
 *
 * The pictures go to `C64_IDE_SHOTS` (default `.local/c64-ide-check/`).
 * The disk step clicks the app menu, which macOS gives Klive only while one of its windows is focused (`app-menu.ts`,
 * `templateTransform`): when another app keeps the focus, it fails with "never became available".
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { menu } = require("./doc-shots/guides-helpers.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const SHOTS = process.env.C64_IDE_SHOTS ?? path.join(REPO_ROOT, ".local/c64-ide-check");
/** Any D64 with a directory (step 5); the VICE testprogs' boundary.d64 by default */
const DISK = process.argv[2] ?? path.join(REPO_ROOT, ".local/commodore/vice-testprogs/SID/resid-test/boundary.d64");

const PROGRAM = [
  "    .model C64", // 1
  "    .org $0801", // 2
  "    .basicstart", // 3
  "Start:", // 4
  "    ldx #3", // 5
  "Loop:", // 6
  "    jsr Step", // 7
  "    dex", // 8
  "    bne Loop", // 9
  "    rts", // 10
  "Step:", // 11
  "    txa", // 12
  "    sta Last", // 13
  "    rts", // 14
  "Last:", // 15
  "    .defb 0", // 16
  ""
];
const line = (n) => PROGRAM[n - 1];

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "c64-ide-"));
  fs.mkdirSync(SHOTS, { recursive: true });
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };

  // --- Advanced debugging on: the execution history (step 7f)
  const klive = await launchKlive({
    home: path.join(work, "home"),
    height: 900,
    userHome: path.join(work, "user"),
    userSettings: { features: { advancedDebugging: "1" } }
  });
  const { app, ide, cmd, sleep } = klive;
  const emuText = async () => {
    const emu = app.windows().find((w) => w.url().includes("?emu"));
    return (await emu.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
  };
  // --- The text of the editor line carrying the execution-point decoration
  const executionLine = () =>
    ide.evaluate(() => {
      // --- The present's marker, or the past's outlined one (reverse stepping, `MonacoEditor.tsx`)
      const deco = document.querySelector('[class*="activeBreakpointLine"]') ?? document.querySelector('[class*="historyLine"]');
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
  /** Types at the C64 through its keyboard buffer ($0277, count at $C6), ten characters at a time */
  const typeC64 = async (text) => {
    const codes = [...text.replace(/\n/g, "\r")].map((c) => c.charCodeAt(0));
    for (let i = 0; i < codes.length; i += 10) {
      const chunk = codes.slice(i, i + 10);
      for (let k = 0; k < chunk.length; k++) await cmd(`setmem $${(0x277 + k).toString(16)} ${chunk[k]}`, 60);
      await cmd(`setmem $c6 ${chunk.length}`, 60);
      await sleep(500);
    }
  };

  let shotNo = 0;
  const shotEmu = async (name) => {
    const emu = await klive.emu({ width: 900, height: 760 });
    const file = path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-${name}.png`);
    await emu.screenshot({ path: file });
    console.log(`     picture: ${file}`);
  };
  const shotIde = async (name) => {
    const file = path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-${name}.png`);
    await ide.screenshot({ path: file });
    console.log(`     picture: ${file}`);
  };
  const expectStop = async (lineNo, what) => {
    const pc = await waitPaused();
    const at = await waitLine(line(lineNo));
    check(!!pc && at === line(lineNo), `${what}: paused at $${pc}, execution point on ${JSON.stringify(at)} (line ${lineNo})`);
    await shotIde(what.replace(/\W+/g, "-").toLowerCase());
  };

  try {
    const projects = path.join(work, "projects");
    fs.mkdirSync(projects, { recursive: true });
    await cmd(`newp c64 c64check -p "${projects}"`, 5000);
    const folder = path.join(projects, "c64check");
    const code = path.join(folder, "code", "code.k6502.asm");
    check(fs.existsSync(code), "newp c64 creates code/code.k6502.asm from the template");
    await cmd(`open "${folder}"`, 8000);
    await cmd("nav code/code.k6502.asm", 3000);

    // --- 1. The template runs: its message on the screen, back at READY
    await cmd("run", 9000);
    await shotEmu("template-runs");
    check(!/Paused/i.test(await emuText()), "the template runs without stopping");
    await cmd("em-stop", 2000);

    // --- 2. A source breakpoint, Step Into/Over/Out, in a second project written before it is opened (an open
    // --- editor keeps its buffer when the file changes on disk)
    await cmd(`newp c64 c64debug -p "${projects}"`, 5000);
    const debugFolder = path.join(projects, "c64debug");
    fs.writeFileSync(path.join(debugFolder, "code", "code.k6502.asm"), PROGRAM.join("\n"));
    await cmd(`open "${debugFolder}"`, 8000);
    await cmd("nav code/code.k6502.asm", 3000);
    await cmd("bp-set [code/code.k6502.asm]:7", 1200);
    await cmd("debug", 5000);

    await expectStop(7, "the breakpoint in the code");
    await cmd("em-sti", 1000);
    await expectStop(12, "Step Into enters Step");
    await cmd("em-sto", 1000);
    await expectStop(13, "Step Over moves to the next instruction");
    await cmd("em-out", 1000);
    await expectStop(8, "Step Out returns past the JSR");
    await cmd("em-debug", 1000);
    await expectStop(7, "Continue hits the breakpoint again");

    // --- 2b. The execution history (step 7f): the 6502's instructions, the Changes column from its registers
    await cmd("show-history", 2500);
    const historyText = await ide.evaluate(() => document.body.innerText);
    check(/jsr\s+Step/i.test(historyText), "the Execution History lists the program's JSR");
    check(/\bX=0[0-3]\b/.test(historyText), "its Changes column shows the 6502's X register changing");
    await shotIde("execution-history");
    await cmd("hide-history", 1000);

    // --- 2c. Reverse stepping (step 7f): from the second hit back through the loop's end, forward again, back to
    // --- the first hit with Reverse Continue, then the present
    const expectLine = async (lineNo, what) => {
      const at = await waitLine(line(lineNo));
      check(at === line(lineNo), `${what}: execution point on ${JSON.stringify(at)} (line ${lineNo})`);
    };
    await cmd("step-back", 1500);
    await expectLine(9, "Step Back goes to the BNE before the JSR");
    await cmd("step-back", 1500);
    await expectLine(8, "a second Step Back goes to the DEX");
    await shotIde("step-back");
    await cmd("step-forward", 1500);
    await expectLine(9, "Step Forward replays the DEX");
    await cmd("reverse-continue", 3000);
    await expectLine(7, "Reverse Continue stops at the first hit of the breakpoint");
    await cmd("history-present", 2000);
    await expectLine(7, "Return to Present comes back to the second hit");

    // --- 3. A breakpoint in the KERNAL's IRQ handler (901227-03)
    await cmd("bp-ea", 800);
    await cmd("bp-set $ea31", 800);
    await cmd("em-debug", 1000);
    const kernal = await waitPaused();
    check(kernal === "EA31", `a KERNAL breakpoint stops at $EA31 (paused at $${kernal})`);
    await shotIde("kernal-breakpoint");

    // --- 4. Without breakpoints the program runs out and RTS goes back to READY
    await cmd("bp-ea", 800);
    await cmd("em-debug", 3000);
    check(!/Paused/i.test(await emuText()), "the program runs to its end and returns to READY");
    await shotEmu("back-at-ready");

    // --- 5. A state file with drive 8 busy (step 7e): saved mid-LOAD, loaded after the machine moved on; the
    // --- directory still arrives, and the disk's own file is not touched (the state's disk is detached, D11)
    const disk = path.join(work, "disk.d64");
    fs.copyFileSync(DISK, disk);
    const diskBytes = fs.readFileSync(disk);
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, disk);
    await menu(klive, "c64_insert_disk_8");
    await sleep(2500); // --- the sensor's insert sequence (1.8 s)
    await typeC64('LOAD"$",8\n');
    // --- At once: SEARCHING FOR $, the drive's motor on (the directory takes about 1.6 s)
    const stateFile = path.join(work, "busy.kls");
    await cmd(`state-save "${stateFile}"`, 3000);
    check(fs.existsSync(stateFile) && fs.statSync(stateFile).size > 0, "state-save writes a .kls while drive 8 loads");
    await sleep(6000);
    await typeC64('NEW\nPRINT"AFTER THE SAVE"\n');
    await sleep(1000);
    await shotEmu("moved-on");
    // --- -r runs (without it the load debugs, paused at the saved PC)
    await cmd(`state-load "${stateFile}" -r -y`, 4000);
    await sleep(7000); // --- the restored LOAD finishes
    await typeC64("LIST\n");
    await sleep(1500);
    await shotEmu("state-loaded-directory");
    check(!/Paused/i.test(await emuText()), "the loaded state runs on");
    check(Buffer.compare(diskBytes, fs.readFileSync(disk)) === 0, "the disk's file is not changed by the save or the load");
  } catch (err) {
    failures.push(String(err));
    console.log(`FAIL ${err}`);
    await shotIde("failure").catch(() => {});
  } finally {
    await app.close();
  }
  if (failures.length > 0) {
    console.log(`\n${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log("\nAll C64 IDE checks passed.");
})();
