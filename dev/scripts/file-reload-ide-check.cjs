/*
 * Checks in the running IDE that files another program changes are reloaded: the active tab, a
 * background tab, a file closed meanwhile, a floating window, a plain folder; that breakpoints follow
 * their lines, undo works, and Klive's own typing is saved and left alone.
 *
 * Run after `npx electron-vite build --config build/electron.vite.config.ts`:
 *   node dev/scripts/file-reload-ide-check.cjs
 * `RELOAD_IDE_SHOTS=<dir>` writes screenshots.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "reload-ide-"));
  const shots = process.env.RELOAD_IDE_SHOTS;
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };
  const klive = await launchKlive({
    home: path.join(work, "home"),
    height: 820,
    userHome: path.join(work, "user")
  });
  const { app, ide, cmd, sleep } = klive;
  const appProcess = app.process();
  const waitFor = async (predicate, timeout = 8000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const value = await predicate();
      if (value) return value;
      await sleep(100);
    }
    return undefined;
  };
  /** The lines the editor of a window shows, top to bottom */
  const shown = (page = ide) =>
    page.evaluate(() =>
      [...document.querySelectorAll(".monaco-editor .view-lines .view-line")]
        .sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))
        .map((line) => line.textContent.replace(/\u00a0/g, " "))
        .join("\n")
    );
  const shows = async (text, what, page = ide) => {
    const ok = await waitFor(async () => (await shown(page)) === text);
    check(!!ok, ok ? what : `${what} (shown: ${JSON.stringify(await shown(page))})`);
  };
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  const shot = async (name) => shots && (await ide.screenshot({ path: path.join(shots, `reload-${name}.png`) }));
  const breakpointLines = async () => {
    await cmd("cls", 200);
    await cmd("bp-list", 700);
    const text = await ide.evaluate(() => document.body.innerText.replace(/\u00a0/g, " "));
    return [...text.matchAll(/code\.kz80\.asm\]?:(\d+)/g)].map((m) => +m[1]).sort((a, b) => a - b).join();
  };

  try {
    const projects = path.join(work, "projects");
    fs.mkdirSync(projects, { recursive: true });
    await cmd(`newp sp48 reloadcheck -p "${projects}"`, 3000);
    const folder = path.join(projects, "reloadcheck");
    const file = path.join(folder, "code", "code.kz80.asm");
    const other = path.join(folder, "code", "other.kz80.asm");
    const program = ["Start:", "    ld a,1", "    ld b,2", "    ld c,3", "    ret"];
    const text = (...lines) => lines.join("\n");
    fs.writeFileSync(file, text(...program));
    fs.writeFileSync(other, text("Other:", "    ret"));
    await cmd(`open "${folder}"`, 5000);
    await cmd("nav code/code.kz80.asm 3", 1500);
    await shows(text(...program), "the file is open");
    await cmd("bp-set [code/code.kz80.asm]:3", 400);
    await cmd("bp-set [code/code.kz80.asm]:4", 400);
    check((await breakpointLines()) === "3,4", "two breakpoints on neighbouring lines");

    // --- The active tab
    const inserted = [program[0], "    nop", ...program.slice(1)];
    fs.writeFileSync(file, text(...inserted));
    await shows(text(...inserted), "a file written in place is reloaded in the active tab");
    const lines = await breakpointLines();
    check(lines === "4,5", `the breakpoints follow their lines (${lines})`);
    await shot("active");
    const stamp = fs.statSync(file).mtimeMs;
    await sleep(1500);
    check(fs.statSync(file).mtimeMs === stamp, "the reload does not write the file back");

    // --- Undo returns to the text before, and that is an edit: it is saved
    await ide.click(".monaco-editor .view-lines");
    await ide.keyboard.press(`${mod}+z`);
    await shows(text(...program), "undo takes the reloaded change back");
    check(!!(await waitFor(() => fs.readFileSync(file, "utf8") === text(...program))), "...and saves it");
    const undone = await breakpointLines();
    check(undone === "3,4", `...with the breakpoints (${undone})`);

    // --- Klive's own saves
    await ide.click(".monaco-editor .view-lines");
    await ide.keyboard.press(`${mod}+${process.platform === "darwin" ? "ArrowDown" : "End"}`);
    await ide.keyboard.type(" ; typed slowly in the IDE", { delay: 90 });
    const typed = text(...program) + " ; typed slowly in the IDE";
    check(!!(await waitFor(() => fs.readFileSync(file, "utf8") === typed)), "typing is saved");
    await sleep(700);
    await shows(typed, "...and its own saves do not disturb it");

    // --- A background tab, saved by renaming a new file over the old one
    await ide.locator('[class*="_documentTab_"]', { hasText: "code.kz80.asm" }).first().dblclick();
    await cmd("nav code/other.kz80.asm", 1500);
    await shows(text("Other:", "    ret"), "another file is in front");
    fs.writeFileSync(file + ".tmp", text("Renamed:", "    ret"));
    fs.renameSync(file + ".tmp", file);
    await sleep(800);
    await cmd("nav code/code.kz80.asm", 1000);
    await shows(text("Renamed:", "    ret"), "a background tab shows the file saved with a rename");

    // --- Closed, changed, reopened: what the issue reports
    await cmd("nav code/other.kz80.asm", 800);
    const tab = ide.locator('[class*="_documentTab_"]', { hasText: "code.kz80.asm" }).first();
    await tab.click({ button: "right" });
    await ide.getByText("Close", { exact: true }).first().click();
    await sleep(500);
    fs.writeFileSync(file, text("Reopened:", "    ret"));
    await sleep(800);
    await cmd("nav code/code.kz80.asm", 1000);
    await shows(text("Reopened:", "    ret"), "a closed file is read again when it is reopened");

    // --- A floating window
    await ide.locator('[class*="_documentTab_"]', { hasText: "code.kz80.asm" }).first().click({ button: "right" });
    await sleep(300);
    await ide.getByText("Pop Out to Window", { exact: true }).click();
    const float = await waitFor(() => app.windows().find((w) => w.url().includes("?float=")), 15000);
    if (float) {
      await waitFor(() => float.evaluate(() => !!document.querySelector(".monaco-editor .view-line")), 15000);
      fs.writeFileSync(file, text("Floating:", "    ret"));
      await shows(text("Floating:", "    ret"), "a floating window reloads its document", float);
    } else check(false, "the document pops out");

    // --- A plain folder has no project file
    const plain = path.join(work, "plain");
    fs.mkdirSync(plain);
    fs.writeFileSync(path.join(plain, "notes.kz80.asm"), "before");
    await cmd(`open "${plain}"`, 2000);
    // --- Klive offers to make it a project
    await ide.getByRole("button", { name: "Cancel", exact: true }).click({ timeout: 8000 });
    await sleep(500);
    await cmd("nav notes.kz80.asm", 1500);
    await shows("before", "a file of a plain folder is open");
    fs.writeFileSync(path.join(plain, "notes.kz80.asm"), "after");
    await shows("after", "a file of a plain folder is reloaded");
  } catch (err) {
    check(false, `the check ran to its end: ${err.stack}`);
    await shot("failed");
  } finally {
    await Promise.race([klive.close().catch(() => {}), sleep(5000)]);
    if (appProcess.exitCode === null) appProcess.kill("SIGKILL");
    fs.rmSync(work, { recursive: true, force: true });
  }
  if (failures.length > 0) {
    console.log(`\n${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log("\nAll file reload IDE checks passed.");
})();
