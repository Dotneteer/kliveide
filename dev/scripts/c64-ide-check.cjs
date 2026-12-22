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
 * the directory still arrives, and the disk's file is untouched (step 7e). The 6502 CPU panel's selector makes
 * drive 8 the debug target; a drive8: breakpoint stops it, Step Into steps it, and the Disassembly and Memory
 * views show its address space (step 7g). The Memory view offers the C64's partitions (the BASIC ROM's bytes read
 * through PETSCII), `dis` names KERNAL calls (`jsr CHROUT`), the BASIC Listing view lists a typed program, and
 * the 6502 editor completes KERNAL names (step 7h). The VIC-II panel shows the text screen's mode, bank and
 * pointers and the eight sprites, and follows the running machine (step 7i). The CIA panel shows CIA 1's timers and
 * the time of day and switches to CIA 2; the SID panel shows the chip and its voices (step 7j). The media strip's
 * drive 8 card lights its LED and shows the track during a LOAD, and the 1541 Drive panel shows the disk, the
 * head and both VIAs; the Machine menu's Drive Sounds item is off by default and turns on (step 7k). The disk
 * workflow (step 7l): `expc` writes a PRG and a D64, the Disk Explorer opens the D64 (its PRG, the 1541's tracks),
 * Machine › Disks › Run from Disk is a project setting under which Debug loads the program through drive 8 and stops
 * at a source breakpoint, `klive.rundisk` runs it from disk once, and File › Open File loads and starts a .prg and puts
 * a .d64 into drive 8. The Datasette (step 7m): `expc -f tap` writes a TAP, File › Open File puts it in the deck and
 * loads it with fast load (the media strip's motor lamp and counter), Machine › Tape › Record records a SAVE to
 * SavedFiles/<name>.tap, and Eject empties the deck. A .crt goes into the cartridge port through Open File and boots
 * (step 7n), a file that is no cartridge is refused, and Remove power-cycles into BASIC. An EasyFlash that writes its
 * flash has the bytes in its .crt, and Run as Cartridge runs and debugs the build from the port. Exits 1 on failure.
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
const { activity, menu, sections, sectionLocator } = require("./doc-shots/guides-helpers.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");
const { registerTsRuntime } = require("./lib/ts-runtime.cjs");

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

/** An 8K cartridge that starts itself (step 5g): the program of the assembler reference's Run as Cartridge section */
const CARTRIDGE_PROGRAM = [
  "    .model C64", // 1
  "    .org $8000", // 2
  "    .defw Start", // 3
  "    .defw Start", // 4
  "    .defb $c3, $c2, $cd, $38, $30", // 5
  "Start:", // 6
  "    sei", // 7
  "    jsr $ff84", // 8
  "    jsr $ff87", // 9
  "    jsr $ff8a", // 10
  "    jsr $ff81", // 11
  "    cli", // 12
  "    lda #2", // 13
  "    sta $d020", // 14
  "Loop:", // 15
  "    jmp Loop", // 16
  ""
];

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
  /**
   * A checkbox menu item's state, read as `menu()` clicks: macOS gives Klive its own application menu only while one
   * of its windows is focused, so the IDE window is focused and the item polled for (undefined when it never shows)
   */
  const menuChecked = async (id) => {
    for (let i = 0; i < 40; i++) {
      const checked = await app.evaluate(({ app: electronApp, BrowserWindow, Menu }, itemId) => {
        const win = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes("?emu"));
        if (win && !win.isFocused()) {
          electronApp.focus({ steal: true });
          win.show();
          win.focus();
        }
        return Menu.getApplicationMenu()?.getMenuItemById(itemId)?.checked;
      }, id);
      if (checked !== undefined) return checked;
      await sleep(400);
    }
    return undefined;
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

    // --- 4b. Drive 8's debugger (step 7g): the 6502 CPU panel's selector makes the drive the debug target and
    // --- shows its registers; a drive8: breakpoint at its PC stops the machine there; Step Into steps the drive;
    // --- the Disassembly and Memory views show drive 8's address space
    await activity(klive, "Debug");
    await sections(ide, ["6502 CPU", "Breakpoints"]);
    // --- Every open sidebar panel's text: the CPU panel and the Breakpoints panel are separate panels
    const sideText = async () =>
      (await ide.locator('[class*="_sideBarPanel_"]').allInnerTexts()).join(" ").replace(/\s+/g, " ");
    const panelPc = async () => /\bPC \$?([0-9A-F]{4})\b/i.exec(await sideText())?.[1];
    const cpuButton = (name) =>
      ide.locator('[role="group"][aria-label="Processor"] button', { hasText: name }).first();
    // --- The open document's own selector (the Disassembly or Memory view), not the CPU panel's
    const docCpuButton = async (name) => {
      const clicked = await ide.evaluate((text) => {
        const groups = [...document.querySelectorAll('[role="group"][aria-label="Processor"]')].filter(
          (g) => !g.closest('[class*="_sideBarPanel_"]') && g.offsetParent !== null
        );
        const button = groups.flatMap((g) => [...g.querySelectorAll("button")]).find((b) => b.innerText.trim() === text);
        button?.click();
        return !!button;
      }, name);
      if (!clicked) throw new Error(`no document CPU button "${name}"`);
    };
    // --- An address cell outside the sidebar whose whole text is the address (the listing's own row)
    const docShowsAddress = (hex) =>
      ide.evaluate(
        (text) =>
          [...document.querySelectorAll("span, div")].some(
            (el) =>
              el.childElementCount === 0 &&
              el.textContent.trim() === text &&
              !el.closest('[class*="_sideBarPanel_"]') &&
              el.offsetParent !== null
          ),
        hex
      );
    await cmd("em-pause", 1500);
    const c64Pc = await panelPc();
    await cpuButton("Drive 8").click();
    await sleep(800);
    const drivePc = await panelPc();
    check(!!drivePc && drivePc !== c64Pc, `the CPU panel shows drive 8's PC ($${drivePc}; the C64's: $${c64Pc})`);
    await cmd(`bp-set drive8:$${drivePc}`, 1000);
    check(/DRIVE8:\$/.test(await sideText()), "the Breakpoints panel lists the drive8: breakpoint");
    await cmd("em-debug", 1500);
    const atDrive = await waitPaused();
    const stoppedPc = await panelPc();
    check(!!atDrive && stoppedPc === drivePc, `a drive8: breakpoint stops the machine at the drive's $${drivePc} (panel: $${stoppedPc})`);
    await shotIde("drive8-breakpoint");
    await cmd(`bp-del drive8:$${drivePc}`, 800);
    await cmd("em-sti", 1200);
    const stepped = await panelPc();
    check(!!stepped && stepped !== drivePc, `Step Into steps drive 8 ($${drivePc} -> $${stepped})`);
    await cmd("show-disass", 2500);
    await docCpuButton("Drive 8");
    await sleep(1500);
    check(await docShowsAddress(stepped), `the Disassembly view lists drive 8's code at $${stepped}`);
    await shotIde("drive8-disassembly");
    await cmd("show-memory", 2500);
    await docCpuButton("Drive 8");
    await sleep(1500);
    // --- The drive's memory is read-only, and says so
    check(/read-only/i.test(await ide.evaluate(() => document.body.innerText)), "the Memory view shows drive 8's memory, read-only");
    await shotIde("drive8-memory");
    // --- Back to the computer, running
    await cpuButton("Computer").click();
    await sleep(500);
    await cmd("em-debug", 1500);
    check(!/Paused/i.test(await emuText()), "with the computer as the target again, the machine runs on");

    // --- 4c. Memory and labels (step 7h): the partition chips, the BASIC ROM's own bytes in PETSCII, the KERNAL's
    // --- jump-table names in `dis`, the BASIC Listing view, and code completion in the 6502 editor
    const bodyText = async () => (await ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    /** Clicks a button outside the sidebar whose text is `text`, a count badge aside (a partition chip) */
    const docButton = async (text) => {
      const clicked = await ide.evaluate((wanted) => {
        const button = [...document.querySelectorAll("button")].find(
          (b) => b.innerText.replace(/\s+\d+\s*$/, "").trim() === wanted && !b.closest('[class*="_sideBarPanel_"]') && b.offsetParent !== null
        );
        button?.click();
        return !!button;
      }, text);
      if (!clicked) throw new Error(`no button "${text}"`);
    };
    await cmd("show-memory", 2000);
    await docCpuButton("Computer");
    await sleep(800);
    await docButton("BASIC");
    await sleep(1500);
    // --- $A004 holds "CBMBASIC": the Chars column reads it through PETSCII
    const memoryText = await bodyText();
    check(["RAM", "KERNAL", "CHAR", "COLOR"].every((chip) => memoryText.includes(chip)), "the Memory view offers the C64's partitions");
    check(/CBMBASIC/.test(memoryText.replace(/\s+/g, "")), "the BASIC ROM partition shows its own bytes, \"CBMBASIC\" in the Chars column");
    await shotIde("basic-rom-partition");
    // --- `jsr $FFD2` at $C000 lists as `jsr CHROUT`, and the jump table's own row is labelled
    await cmd("em-pause", 1200);
    for (const [i, b] of [0x20, 0xd2, 0xff].entries()) await cmd(`setmem $${(0xc000 + i).toString(16)} ${b}`, 60);
    await cmd("dis $c000 $c002", 1500);
    check(/jsr\s+CHROUT/i.test(await bodyText()), "`dis` names the KERNAL call: jsr CHROUT");
    await cmd("dis $ffd2 $ffd4", 1500);
    check(/CHROUT:?\s/.test(await bodyText()), "`dis` labels the jump table's CHROUT row");
    await shotIde("kernal-names");
    // --- A two-line program, listed by the BASIC Listing view as LIST would
    await cmd("em-debug", 1000);
    await typeC64('10 PRINT"HI";\n20 GOTO 10\n');
    await sleep(1000);
    await menu(klive, "show_basic");
    await sleep(2500);
    const listing = await bodyText();
    check(/10 PRINT"HI";/.test(listing) && /20 GOTO 10/.test(listing), "the BASIC Listing view lists the typed program");
    await shotIde("basic-listing");

    // --- 4d. The VIC-II panel (step 7i): the power-on text screen's mode and pointers, the eight sprite rows, and
    // --- the frame counter moving on after the machine ran
    await cmd("em-pause", 1200);
    await activity(klive, "Debug");
    await sections(ide, ["VIC-II"]);
    const vic = sectionLocator(ide, "VIC-II");
    const vicText = async () => (await vic.innerText()).replace(/\s+/g, " ");
    const vicBefore = await vicText();
    check(/CHIP 6569/.test(vicBefore) && /MODE Standard text/.test(vicBefore), "the VIC-II panel shows the 6569 in standard text mode");
    check(
      /SCRN \$0400/.test(vicBefore) && /CHAR \$1000 \(ROM\)/.test(vicBefore) && /BANK 0 \(\$0000\)/.test(vicBefore),
      "the VIC-II panel shows bank 0, the screen at $0400 and the character ROM"
    );
    check((await vic.locator('[class*="_spriteRow_"]').count()) === 8, "the VIC-II panel lists the eight sprites");
    // --- The sprite list (the panel's own layout) is no wider than the sidebar; the two-up register rows are the
    // --- shared register panels' width (2 x (--measure-label + --measure-value)) and scroll as theirs do
    const spriteFit = await vic.evaluate((panel) => {
      const list = panel.querySelector('[class*="_spriteList_"]');
      const rows = [...list.querySelectorAll('[class*="_spriteRow_"]')];
      const right = Math.max(...rows.flatMap((r) => [...r.children].map((c) => c.getBoundingClientRect().right)));
      return { right: Math.round(right - panel.getBoundingClientRect().left), width: panel.clientWidth };
    });
    check(spriteFit.right <= spriteFit.width, `the sprite list fits the sidebar (${spriteFit.right} <= ${spriteFit.width} px)`);
    await vic.screenshot({ path: path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-vic-panel.png`) });
    await vic.locator('[class*="_spriteList_"]').scrollIntoViewIfNeeded();
    await vic.screenshot({ path: path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-vic-sprites.png`) });
    const framesOf = (text) => Number(/FRM (\d+)/.exec(text)?.[1] ?? NaN);
    await cmd("em-debug", 1000);
    await cmd("em-pause", 1200);
    const vicAfter = await vicText();
    check(framesOf(vicAfter) > framesOf(vicBefore), `the VIC-II panel follows the machine (frames ${framesOf(vicBefore)} -> ${framesOf(vicAfter)})`);

    // --- 4e. The CIA and SID panels (step 7j): CIA 1's timer A (the KERNAL's interrupt), the selector switching to
    // --- CIA 2 (the /NMI line); the SID's chip and its three voices
    await sections(ide, ["CIA"]);
    const cia = sectionLocator(ide, "CIA");
    const ciaText = async () => (await cia.innerText()).replace(/\s+/g, " ");
    const cia1Text = await ciaText();
    check(/CHIP 6526/.test(cia1Text) && /Timer A/i.test(cia1Text) && /\bIRQ\b/.test(cia1Text), "the CIA panel shows CIA 1 with its timers and /IRQ");
    check(/SRC system clock/.test(cia1Text) && /TIME \d+:\d\d:\d\d\.\d [AP]M/.test(cia1Text), "the CIA panel shows what timer A counts and the time of day");
    await cia.screenshot({ path: path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-cia-panel.png`) });
    await cia.locator('[role="group"] button', { hasText: "CIA 2" }).first().click();
    await sleep(800);
    check(/\bNMI\b/.test(await ciaText()), "the CIA panel's selector switches to CIA 2 (its /NMI line)");
    await sections(ide, ["SID"]);
    const sid = sectionLocator(ide, "SID");
    const sidText = (await sid.innerText()).replace(/\s+/g, " ");
    check(/CHIP (6581|8580)/.test(sidText) && /Voice 3/.test(sidText) && /HZ [\d.]+ Hz/.test(sidText), "the SID panel shows the chip and its three voices");
    await sid.screenshot({ path: path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-sid-panel.png`) });
    await cmd("em-debug", 800);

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

    // --- 5b. Drive 8 on the media strip and in the drive panel (step 7k): during a LOAD the card's LED lights and
    // --- shows the track; paused there, the panel shows the disk's file, the motor, the head and VIA 1 / VIA 2
    const emuPage = app.windows().find((w) => w.url().includes("?emu"));
    const stripCards = () =>
      emuPage.evaluate(() =>
        [...document.querySelectorAll('[class*="_mediaCard_"]')].map((card) => ({
          text: card.innerText.replace(/\s+/g, " "),
          led: !!card.querySelector('[class*="_ledOn_"]')
        }))
      );
    // --- The Datasette's card comes first (step 7m), then drive 8's, then the cartridge's (step 7n; a card's title is
    // --- its tooltip, not its text)
    const tapeCard = async () => (await stripCards())[0];
    const driveCard = async () => (await stripCards())[1];
    const cartCard = async () => (await stripCards())[2];
    const idle = await stripCards();
    check(
      idle.length === 3 &&
        /\(no tape\)/.test(idle[0].text) &&
        idle[1].text.includes("disk.d64") &&
        /T\d+(\.5)?/.test(idle[1].text) &&
        /\(no cartridge\)/.test(idle[2].text),
      `the media strip shows the Datasette's card, drive 8's with the disk and the track, then the empty cartridge port (${JSON.stringify(idle.map((c) => c.text))})`
    );
    await typeC64('LOAD"$",8\n');
    let lit;
    for (let i = 0; i < 40 && !lit; i++) {
      lit = (await driveCard())?.led;
      if (!lit) await sleep(150);
    }
    check(!!lit, "drive 8's LED lights on the media strip during LOAD\"$\",8");
    await cmd("em-pause", 1200);
    const busy = (await driveCard())?.text ?? "";
    check(/T18\b/.test(busy), `the strip shows the directory's track, 18 (${busy})`);
    await shotEmu("drive-strip-busy");
    await activity(klive, "Debug");
    await sections(ide, ["1541 Drive"]);
    const drivePanel = sectionLocator(ide, "1541 Drive");
    const driveText = async () => (await drivePanel.innerText()).replace(/\s+/g, " ");
    const driveBusy = await driveText();
    check(
      /IMG disk\.d64/.test(driveBusy) && /TRK 18\b/.test(driveBusy) && /DS 2\b/.test(driveBusy),
      "the drive panel shows the disk's file, track 18 and its density"
    );
    check(/PB\b/.test(driveBusy) && /Timer 1/i.test(driveBusy), "the drive panel shows VIA 2's ports and timers");
    await drivePanel.screenshot({ path: path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-drive-panel.png`) });
    await drivePanel.locator('[role="group"] button', { hasText: "VIA 1" }).first().click();
    await sleep(800);
    await drivePanel.locator('[role="group"]').first().scrollIntoViewIfNeeded();
    await drivePanel.screenshot({ path: path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-drive-via1.png`) });
    const via1Text = await driveText();
    check(/ORB/.test(via1Text) && /Handshake/i.test(via1Text), "the drive panel's selector switches to VIA 1");
    await cmd("em-start", 1500);
    // --- 5c. The drive's motor and head sounds (step 7k part 2): off by default, a Machine menu checkbox
    const soundsChecked = () => menuChecked("c64_drive_sounds");
    check((await soundsChecked()) === false, "the Drive Sounds item is in the Machine menu, off by default");
    await menu(klive, "c64_drive_sounds");
    await sleep(1500);
    check((await soundsChecked()) === true, "Drive Sounds turns on from the Machine menu");
    await menu(klive, "c64_drive_sounds");
    await sleep(1000);

    // --- 5d. The disk workflow (step 7l): the PRG and D64 exports, the D64 in the Disk Explorer, Run from disk (the
    // --- project setting, Debug through the drive to a source breakpoint, klive.rundisk) and File › Open File
    await cmd("em-stop", 2000);
    const outDir = path.join(work, "out");
    const prgOut = path.join(outDir, "check.prg");
    const d64Out = path.join(outDir, "check.d64");
    await cmd(`expc "${prgOut}" -f prg`, 4000);
    await cmd(`expc "${d64Out}" -n CHECK -f d64`, 4000);
    const prg = fs.existsSync(prgOut) ? fs.readFileSync(prgOut) : Buffer.alloc(0);
    check(prg.length > 12 && prg[0] === 0x01 && prg[1] === 0x08, `expc -f prg writes a PRG loading at $0801 (${prg.length} bytes)`);
    const d64 = fs.existsSync(d64Out) ? fs.readFileSync(d64Out) : Buffer.alloc(0);
    check(d64.length === 174848 && d64.includes(prg), "expc -f d64 writes a 35-track D64 with the PRG on it");
    // --- Written into the project by expc; the project tree is rebuilt only while the Explorer shows, and nav
    // --- finds a file only in that tree
    await activity(klive, "Explorer");
    await cmd(`expc "${path.join(debugFolder, "check.d64")}" -n CHECK -f d64`, 4000);
    let explorer = "";
    for (let i = 0; i < 5 && !/CBM DOS/.test(explorer); i++) {
      await cmd(`nav "${path.join(debugFolder, "check.d64")}"`, 3000);
      explorer = await bodyText();
    }
    check(/CBM DOS/.test(explorer) && /CHECK/.test(explorer) && /\bPRG\b/.test(explorer), "the Disk Explorer opens the D64: CBM DOS, the CHECK file as a PRG");
    await shotIde("disk-explorer-d64");
    await ide.locator('button[title*="Layout" i], [aria-label*="Layout" i]').first().click().catch(() => {});
    await sleep(1000);
    await shotIde("disk-explorer-d64-layout");
    await activity(klive, "Debug");

    const fromDiskChecked = () => menuChecked("c64_run_from_disk");
    check((await fromDiskChecked()) === false, "Machine › Disks › Run from Disk is there, off by default");
    await menu(klive, "c64_run_from_disk");
    await sleep(1500);
    const projectFile = fs.readFileSync(path.join(debugFolder, "klive.project"), "utf8");
    check((await fromDiskChecked()) === true && /"runFromDisk": true/.test(projectFile), "Run from Disk turns on and is saved with the project");
    await cmd("nav code/code.k6502.asm", 2000);
    await cmd("bp-set [code/code.k6502.asm]:12", 1200);
    await cmd("debug", 3000);
    // --- The breakpoint stops only once the drive has loaded the program: nothing was written into RAM
    await expectStop(12, "Debug from disk stops at the breakpoint after LOAD\"*\",8,1");
    const strip = (await driveCard())?.text ?? "";
    check(/c64debug-run\.d64/.test(strip), `drive 8 holds the build's disk, c64debug-run.d64 (${strip})`);
    check(/Drive 8 holds .*c64debug-run\.d64/.test(await bodyText()), "Debug says which disk drive 8 loads from");
    await cmd("bp-ea", 800);
    await cmd("em-stop", 2000);
    await menu(klive, "c64_run_from_disk");
    await sleep(1500);
    check((await fromDiskChecked()) === false, "Run from Disk turns off again");

    await cmd("klive.rundisk", 2500);
    let loading;
    for (let i = 0; i < 40 && !loading; i++) {
      loading = (await driveCard())?.led;
      if (!loading) await sleep(150);
    }
    check(!!loading, "klive.rundisk loads through drive 8 (its LED lights)");
    await sleep(6000);
    await shotEmu("run-from-disk");
    check(!/Paused/i.test(await emuText()), "the program loaded from disk runs");

    // --- File › Open File: a .prg is loaded and started, a .d64 goes into drive 8; no error box
    await app.evaluate(({ dialog }, file) => {
      globalThis.__c64CheckErrors = [];
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showMessageBox = async (_w, options) => {
        globalThis.__c64CheckErrors.push((options ?? _w)?.message);
        return { response: 0 };
      };
    }, prgOut);
    await menu(klive, "open_file", { emu: true });
    await sleep(5000);
    await cmd("outp emu", 1500);
    check(/check\.prg loaded at \$0801 and started/.test(await bodyText()), "File › Open File loads a .prg at its address and starts it");
    // --- The Output tab hides the command prompt: back to Commands
    await ide.getByText(/^Commands$/i).first().click();
    await sleep(800);
    await shotEmu("open-prg");
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, d64Out);
    await menu(klive, "open_file", { emu: true });
    await sleep(3000);
    const opened = (await driveCard())?.text ?? "";
    check(/check\.d64/.test(opened), `File › Open File puts a .d64 into drive 8 (${opened})`);
    const errors = await app.evaluate(() => globalThis.__c64CheckErrors);
    check(errors.length === 0, `no error box while opening them (${JSON.stringify(errors)})`);
    await sleep(6000);
    await shotEmu("open-d64");

    // --- 5e. The Datasette (step 7m): `expc -f tap`; File › Open File puts the .tap in the deck and Load and Run
    // --- plays it (the motor lamp, the counter, fast load, C= after FOUND); Machine › Tape › Record holds RECORD &
    // --- PLAY on a blank, a SAVE becomes SavedFiles/<name>.tap, and Eject empties the deck
    await cmd("em-stop", 2000);
    const tapOut = path.join(outDir, "check.tap");
    await cmd(`expc "${tapOut}" -n CHECK -f tap`, 4000);
    const tapBytes = fs.existsSync(tapOut) ? fs.readFileSync(tapOut) : Buffer.alloc(0);
    check(
      tapBytes.length > 20 && tapBytes.subarray(0, 12).toString("latin1") === "C64-TAPE-RAW" && tapBytes[12] === 1,
      `expc -f tap writes a version 1 TAP (${tapBytes.length} bytes)`
    );
    await app.evaluate(({ dialog }, file) => {
      globalThis.__c64CheckErrors = [];
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, tapOut);
    await menu(klive, "open_file", { emu: true });
    let moving;
    for (let i = 0; i < 60 && !moving; i++) {
      moving = (await tapeCard())?.led;
      if (!moving) await sleep(150);
    }
    const playing = (await tapeCard())?.text ?? "";
    check(!!moving && /check\.tap/.test(playing), `File › Open File puts a .tap in the Datasette and LOAD runs its motor (${playing})`);
    check(/\d:\d\d \/ 0:1\d/.test(playing), `the Datasette's card shows the counter and the tape's length (${playing})`);
    await shotEmu("tape-loading");
    // --- About 14 s of tape: fast load and the C= after FOUND play it in a few seconds
    let tapeDone = "";
    const loadStart = Date.now();
    for (let i = 0; i < 60; i++) {
      const card = await tapeCard();
      tapeDone = card?.text ?? "";
      const [, now, total] = /(\d+:\d\d) \/ (\d+:\d\d)/.exec(tapeDone) ?? [];
      const secs = (t) => (t ? Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]) : 0);
      if (!card?.led && now && secs(now) >= secs(total) - 2) break;
      await sleep(250);
    }
    const loadSeconds = (Date.now() - loadStart) / 1000;
    check(loadSeconds < 10, `Load and Run plays the whole tape in ${loadSeconds.toFixed(1)} s and stops the motor (${tapeDone})`);
    await sleep(1500);
    await shotEmu("tape-loaded");
    check(!/Paused/i.test(await emuText()), "the program loaded from tape runs");
    await cmd("outp emu", 1500);
    check(/check\.tap in the Datasette: LOAD and RUN/.test(await bodyText()), "the Output says the .tap went in the Datasette");
    await ide.getByText(/^Commands$/i).first().click();
    await sleep(800);

    const savedTap = path.join(debugFolder, "SavedFiles", "rec.tap");
    await menu(klive, "c64_record_tape", { emu: true });
    await sleep(1500);
    const blank = (await tapeCard())?.text ?? "";
    // --- RECORD held at READY runs the motor (the KERNAL's interrupt), as on the machine: the counter may have moved
    check(/Blank tape/.test(blank) && /\d:\d\d/.test(blank), `Machine › Tape › Record holds RECORD & PLAY on a blank tape (${blank})`);
    await typeC64('SAVE"REC"\n');
    let recordingLamp;
    for (let i = 0; i < 60 && !recordingLamp; i++) {
      recordingLamp = (await tapeCard())?.led;
      if (!recordingLamp) await sleep(150);
    }
    check(!!recordingLamp, "SAVE runs the Datasette's motor while it records");
    await shotEmu("tape-recording");
    for (let i = 0; i < 120 && !fs.existsSync(savedTap); i++) await sleep(250);
    // --- The header's stop writes a first .tap; the data's stop the whole file
    let recorded = Buffer.alloc(0);
    for (let i = 0; i < 120; i++) {
      recorded = fs.existsSync(savedTap) ? fs.readFileSync(savedTap) : Buffer.alloc(0);
      if (recorded.length > 0.8 * tapBytes.length && !(await tapeCard())?.led) break;
      await sleep(250);
    }
    check(
      recorded.subarray(0, 12).toString("latin1") === "C64-TAPE-RAW" && recorded.length > 0.8 * tapBytes.length,
      `the SAVE is written to SavedFiles/rec.tap, named after the program (${recorded.length} bytes; the export ${tapBytes.length})`
    );
    await menu(klive, "eject_tape", { emu: true });
    await sleep(1500);
    const ejected = (await tapeCard())?.text ?? "";
    check(/\(no tape\)/.test(ejected) && !/\d:\d\d/.test(ejected), `Eject empties the Datasette (${ejected})`);
    const tapeErrors = await app.evaluate(() => globalThis.__c64CheckErrors);
    check(tapeErrors.length === 0, `no error box in the tape workflow (${JSON.stringify(tapeErrors)})`);

    // --- 5f. The cartridge port (step 7n, D-7.17): File › Open File puts a .crt in and powers the stopped C64 on with
    // --- it (CBM80: the border goes red, then a loop at $800E); a file that is no cartridge is refused with the reason;
    // --- Machine › Cartridge › Remove empties the port and the machine power-cycles into BASIC
    await cmd("em-stop", 2000);
    const crtOut = path.join(outDir, "check.crt");
    {
      const rom = Buffer.alloc(0x2000, 0xff);
      Buffer.from([0x09, 0x80, 0x09, 0x80, 0xc3, 0xc2, 0xcd, 0x38, 0x30, 0xa9, 0x02, 0x8d, 0x20, 0xd0, 0x4c, 0x0e, 0x80]).copy(rom);
      const header = Buffer.alloc(0x40);
      header.write("C64 CARTRIDGE   ", 0, "latin1");
      header.writeUInt32BE(0x40, 0x10);
      header.writeUInt16BE(0x0100, 0x14);
      // --- EXROM low, GAME high: an 8K cartridge
      header[0x18] = 0;
      header[0x19] = 1;
      header.write("CHECK", 0x20, "latin1");
      const chipHeader = Buffer.alloc(0x10);
      chipHeader.write("CHIP", 0, "latin1");
      chipHeader.writeUInt32BE(0x2010, 4);
      chipHeader.writeUInt16BE(0x8000, 0x0c);
      chipHeader.writeUInt16BE(0x2000, 0x0e);
      fs.writeFileSync(crtOut, Buffer.concat([header, chipHeader, rom]));
    }
    await app.evaluate(({ dialog }, file) => {
      globalThis.__c64CheckErrors = [];
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showErrorBox = (_title, content) => {
        globalThis.__c64CheckErrors.push(content);
      };
    }, crtOut);
    await menu(klive, "open_file", { emu: true });
    let inserted = "";
    for (let i = 0; i < 40 && !/check\.crt/.test(inserted); i++) {
      inserted = (await cartCard())?.text ?? "";
      if (!/check\.crt/.test(inserted)) await sleep(250);
    }
    check(/check\.crt/.test(inserted), `File › Open File puts a .crt into the cartridge port (${inserted})`);
    await sleep(1500);
    await shotEmu("cartridge-running");
    await cmd("em-pause", 1200);
    const cartPc = await waitPaused();
    check(
      !!cartPc && parseInt(cartPc, 16) >= 0x800e && parseInt(cartPc, 16) <= 0x8010,
      `the C64 starts with the cartridge: its loop at $800E (PC $${cartPc})`
    );
    await cmd("outp emu", 1500);
    check(/Cartridge .*check\.crt inserted/.test(await bodyText()), "the Output says the cartridge went in");
    await ide.getByText(/^Commands$/i).first().click();
    await sleep(800);
    check((await app.evaluate(() => globalThis.__c64CheckErrors)).length === 0, "no error box while inserting the cartridge");
    // --- A tape is no cartridge: refused with the reason, the cartridge stays in
    const notCrt = path.join(outDir, "check-not.crt");
    fs.copyFileSync(tapOut, notCrt);
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, notCrt);
    await menu(klive, "c64_cart_insert", { emu: true });
    await sleep(2000);
    const refused = await app.evaluate(() => globalThis.__c64CheckErrors);
    check(
      refused.length === 1 && /not a Commodore 64 cartridge/.test(refused[0] ?? ""),
      `Machine › Cartridge › Insert refuses a file that is no cartridge, with the reason (${JSON.stringify(refused)})`
    );
    check(/check\.crt/.test((await cartCard())?.text ?? ""), "the refused file leaves the cartridge in");
    await menu(klive, "c64_cart_remove", { emu: true });
    let removed = "";
    for (let i = 0; i < 40 && !/\(no cartridge\)/.test(removed); i++) {
      removed = (await cartCard())?.text ?? "";
      if (!/\(no cartridge\)/.test(removed)) await sleep(250);
    }
    check(/\(no cartridge\)/.test(removed), `Machine › Cartridge › Remove empties the port (${removed})`);
    await sleep(3000);
    await cmd("em-pause", 1200);
    const basicPc = await waitPaused();
    check(
      !!basicPc && (parseInt(basicPc, 16) < 0x8000 || parseInt(basicPc, 16) >= 0xa000),
      `the C64 power-cycles without it (PC $${basicPc})`
    );
    await shotEmu("cartridge-removed");

    // --- 5f2. An EasyFlash that writes its own flash (`test/harness/c64/easyflash-writer.ts`): the bytes reach its .crt
    registerTsRuntime();
    const { easyFlashWriter, WRITTEN, ERASED_BANK } = require(path.join(REPO_ROOT, "test/harness/c64/easyflash-writer.ts"));
    const { readCrt, writeCrt } = require(path.join(REPO_ROOT, "src/emu/machines/commodore/CrtFile.ts"));
    const flashFile = path.join(outDir, "flash.crt");
    fs.writeFileSync(flashFile, writeCrt(await easyFlashWriter()));
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, flashFile);
    await cmd("em-stop", 2000);
    await menu(klive, "c64_cart_insert", { emu: true });
    await sleep(2000);
    await cmd("em-start", 5000);
    const flashBank = (bank, address) =>
      readCrt(new Uint8Array(fs.readFileSync(flashFile))).chips?.find((c) => c.bank === bank && c.address === address)?.data;
    const savedLow = flashBank(WRITTEN.bank, 0x8000);
    const savedHigh = flashBank(ERASED_BANK, 0xa000);
    check(
      savedLow?.[WRITTEN.offset] === 0 && !!savedHigh?.every((b) => b === 0xff),
      "what a program writes to an EasyFlash is in its .crt while the machine still runs"
    );
    await menu(klive, "c64_cart_remove", { emu: true });
    await sleep(2500);

    // --- 5g. Run as cartridge: a project setting under which Debug starts the build from the expansion port and stops
    // --- at a source breakpoint, klive.runcart, the refusal of a build outside the cartridge's addresses, and a plain
    // --- Run afterwards, which takes the build's cartridge out
    await cmd("em-stop", 2000);
    const mainSource = path.join(debugFolder, "code", "code.k6502.asm");
    const savedSource = fs.readFileSync(mainSource, "utf8");
    const asCartridgeChecked = () => menuChecked("c64_run_as_cartridge");
    check((await asCartridgeChecked()) === false, "Machine › Cartridge › Run as Cartridge is there, off by default");
    await cmd("klive.runcart", 4000);
    check(/\$0801/.test(await bodyText()), "klive.runcart refuses a build outside the cartridge's addresses");
    check(/\(no cartridge\)/.test((await cartCard())?.text ?? ""), "and leaves the port empty");
    fs.writeFileSync(mainSource, CARTRIDGE_PROGRAM.join("\n"));
    await sleep(2000);
    await menu(klive, "c64_run_from_disk");
    await sleep(1200);
    await menu(klive, "c64_run_as_cartridge");
    await sleep(1500);
    check(
      (await asCartridgeChecked()) === true && (await menuChecked("c64_run_from_disk")) === false,
      "Run as Cartridge turns on, and turns Run from Disk off"
    );
    check(
      /"runAsCartridge": true/.test(fs.readFileSync(path.join(debugFolder, "klive.project"), "utf8")),
      "Run as Cartridge is saved with the project"
    );
    await cmd("nav code/code.k6502.asm", 2000);
    await cmd("bp-set [code/code.k6502.asm]:14", 1200);
    await cmd("debug", 3000);
    const cartStop = await waitPaused();
    const cartLine = await waitLine(CARTRIDGE_PROGRAM[13]);
    check(
      cartLine === CARTRIDGE_PROGRAM[13] && !!cartStop && parseInt(cartStop, 16) >= 0x8000 && parseInt(cartStop, 16) < 0xa000,
      `Debug as cartridge stops at the breakpoint in the cartridge's ROM (PC $${cartStop}, ${JSON.stringify(cartLine)})`
    );
    check(/c64debug-run\.crt/.test((await cartCard())?.text ?? ""), "the port holds the build's cartridge, c64debug-run.crt");
    await shotIde("run-as-cartridge");
    await cmd("bp-ea", 800);
    await cmd("em-stop", 2000);
    await menu(klive, "c64_run_as_cartridge");
    await sleep(1500);
    await cmd("klive.runcart", 5000);
    await shotEmu("run-as-cartridge");
    await cmd("em-pause", 1200);
    const runCartPc = await waitPaused();
    check(
      !!runCartPc && parseInt(runCartPc, 16) >= 0x8000 && parseInt(runCartPc, 16) < 0xa000,
      `klive.runcart runs the cartridge's loop (PC $${runCartPc})`
    );
    fs.writeFileSync(mainSource, savedSource);
    await sleep(2000);
    await cmd("run", 9000);
    check(/\(no cartridge\)/.test((await cartCard())?.text ?? ""), "a plain Run takes the build's cartridge out");
    await shotEmu("run-after-cartridge");
    await cmd("em-pause", 1200);
    const afterPc = await waitPaused();
    check(
      !!afterPc && (parseInt(afterPc, 16) < 0x8000 || parseInt(afterPc, 16) >= 0xa000),
      `and starts the program through BASIC (PC $${afterPc})`
    );

    // --- 6. Completion (step 7h): "CHRO" offers CHROUT with its address; the editor is read-only while the machine runs
    await cmd("em-stop", 2000);
    await cmd("nav code/code.k6502.asm", 2000);
    await ide.locator(".monaco-editor .view-line").nth(9).click();
    await ide.keyboard.press("End");
    await ide.keyboard.press("Enter");
    await ide.keyboard.type("    jsr CHRO");
    await ide.keyboard.press("Control+Space");
    await sleep(1500);
    const suggest = await ide.evaluate(() => document.querySelector(".suggest-widget")?.innerText ?? "");
    check(/CHROUT/.test(suggest) && /\$FFD2/.test(suggest), `the 6502 editor completes CHROUT with its address (${JSON.stringify(suggest.slice(0, 80))})`);
    await shotIde("completion");
    await ide.keyboard.press("Escape");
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
