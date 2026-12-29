/**
 * Drive 8 of the C64 or the VIC-20 in the running IDE (`dev/plans/commodore/DRIVE_1541.md` step 6f, `VIC20.md` step 9h).
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness) on the machine with no project, in a
 * throwaway home, with Electron's file dialogs answered by the script. Through the Machine › Disks menu it
 * inserts a D64 and reads its directory, swaps in a second disk (the DOS must notice the swap), saves a
 * program and finds it written back into the .d64, write-protects a disk, inserts a blank disk, formats it
 * and finds its .d64 created, runs a program with Load and Run, and copies files into and out of the
 * mounted disk with the File Manager. On the VIC-20 it also checks the media strip, the drive panel, the drive's sounds in
 * the menu and a `drive8:` breakpoint, which `c64-ide-check.cjs` does for the C64. Exits 1 on failure.
 *
 * The machine is typed at through its keyboard buffer ($0277, count at $C6) with `setmem`. The EMU window's
 * picture at each step is saved to `CBM_DISK_SHOTS` (default `.local/cbm-disk-ide-check/<machine>/`) to be looked at.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   node dev/scripts/cbm-disk-ide-check.cjs [c64|vic20] [a.d64]          # any D64 with a directory
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { activity, focusIde, menu, press, sectionLocator, sections, waitFor } = require("./doc-shots/guides-helpers.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const MACHINE = process.argv[2] === "vic20" ? "vic20" : "c64";
/** The machine's own: its model, and where BASIC keeps a program */
const { modelId, basicStart } = { c64: { modelId: "c64-pal", basicStart: 0x0801 }, vic20: { modelId: "vic20-pal", basicStart: 0x1001 } }[MACHINE];
const SOURCE = process.argv.slice(2).find((a) => /\.d64$/i.test(a)) ?? path.join(REPO_ROOT, ".local/commodore/vice-testprogs/SID/resid-test/boundary.d64");
const SHOTS = process.env.CBM_DISK_SHOTS ?? path.join(REPO_ROOT, ".local/cbm-disk-ide-check", MACHINE);
const D64_SIZE = 174848;

// --- A D64's sector offset (35 tracks)
const SECTORS = (t) => (t <= 17 ? 21 : t <= 24 ? 19 : t <= 30 ? 18 : 17);
function sectorOffset(track, sector) {
  let offset = 0;
  for (let t = 1; t < track; t++) offset += SECTORS(t) * 256;
  return offset + sector * 256;
}

/** A D64's disk name and its files' names and types */
function directory(image) {
  const bam = sectorOffset(18, 0);
  const text = (bytes) => String.fromCharCode(...bytes).replace(/\xa0+$/, "");
  const files = [];
  let [t, s] = [image[bam], image[bam + 1]];
  for (let guard = 0; t && guard < 20; guard++) {
    const at = sectorOffset(t, s);
    for (let e = 0; e < 8; e++) {
      const entry = at + e * 32;
      if (image[entry + 2] & 0x07) files.push({ name: text(image.subarray(entry + 5, entry + 21)), type: image[entry + 2] & 0x07 });
    }
    [t, s] = [image[at], image[at + 1]];
  }
  return { name: text(image.subarray(bam + 0x90, bam + 0xa0)), files };
}

/** A copy of a D64 under another disk name */
function renamedDisk(image, name) {
  const copy = Uint8Array.from(image);
  const at = sectorOffset(18, 0) + 0x90;
  copy.fill(0xa0, at, at + 16);
  copy.set([...name].map((c) => c.charCodeAt(0)), at);
  return copy;
}

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "cbm-disk-ide-"));
  const userHome = path.join(work, "user");
  const disks = path.join(userHome, "disks");
  fs.mkdirSync(disks, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const source = new Uint8Array(fs.readFileSync(SOURCE));
  const first = path.join(disks, "first.d64");
  const second = path.join(disks, "second.d64");
  const blank = path.join(disks, "formatted.d64");
  fs.writeFileSync(first, source);
  fs.writeFileSync(second, renamedDisk(source.subarray(0, D64_SIZE), "SECOND DISK"));

  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };

  const klive = await launchKlive({
    home: path.join(work, "home"),
    userHome,
    sessionSettings: { machineId: MACHINE, modelId }
  });
  const { app, ide, cmd, sleep } = klive;

  /** The next file dialog's answer, and what message boxes answer */
  const answerDialogs = (open, save) =>
    app.evaluate(
      ({ dialog }, { open, save }) => {
        dialog.showOpenDialog = async () => ({ canceled: !open, filePaths: open ? [open] : [] });
        dialog.showSaveDialog = async () => ({ canceled: !save, filePath: save });
        globalThis.__boxes ??= [];
        dialog.showMessageBox = async (_w, options) => {
          globalThis.__boxes.push((options ?? _w).message);
          return { response: 1 };
        };
      },
      { open, save }
    );

  /** Types at the machine through its keyboard buffer, ten characters at a time */
  const typeLines = async (text) => {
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
    await focusIde(klive);
    console.log(`     picture: ${file}`);
  };

  const shotIde = async (name) => {
    const file = path.join(SHOTS, `${String(++shotNo).padStart(2, "0")}-${name}.png`);
    await ide.screenshot({ path: file });
    console.log(`     picture: ${file}`);
  };

  /** Waits until a file's bytes satisfy `ok` */
  const fileBecomes = async (file, ok, what, timeout = 30000) => {
    try {
      await waitFor(async () => fs.existsSync(file) && ok(new Uint8Array(fs.readFileSync(file))), what, timeout);
      return true;
    } catch {
      return false;
    }
  };

  const checkIdeViews = async () => {
    /** Drive 8's card: beside it, the strip has the machine's Datasette and cartridge port */
    const strip = async () =>
      (await app.windows().find((w) => w.url().includes("?emu")).evaluate(() =>
        [...document.querySelectorAll('[class*="_mediaCard_"]')].map((card) => ({
          text: card.innerText.replace(/\s+/g, " "),
          led: !!card.querySelector('[class*="_ledOn_"]')
        }))
      )).filter((card) => /^8 /.test(card.text.trim()));
    const idle = await strip();
    check(idle.length === 1 && /formatted\.d64.*T\d+/.test(idle[0].text), `the media strip shows drive 8 with its disk and track (${JSON.stringify(idle.map((c) => c.text))})`);
    await typeLines('LOAD"$",8\n');
    let lit = false;
    for (let i = 0; i < 40 && !lit; i++) {
      lit = (await strip())[0]?.led;
      if (!lit) await sleep(150);
    }
    check(lit, "drive 8's LED lights on the strip during LOAD\"$\",8");
    await cmd("em-pause", 1200);
    await activity(klive, "Debug");
    await sections(ide, ["1541 Drive"]);
    const panel = sectionLocator(ide, "1541 Drive");
    const text = (await panel.innerText()).replace(/\s+/g, " ");
    check(/IMG formatted\.d64/.test(text) && /TRK \d+/.test(text) && /PB\b/.test(text), "the drive panel shows the disk's file, the track and VIA 2");
    await panel.screenshot({ path: path.join(SHOTS, "drive-panel.png") });
    // --- A drive8: breakpoint in the idle DOS's loop, and the drive's listing beside the VIC-20's
    await cmd("em-start", 6000);
    await cmd("em-stop", 1500);
    await cmd("bp-set drive8:$ec2d", 1200);
    await cmd("em-debug", 5000);
    await focusIde(klive);
    const body = async () => (await ide.locator("body").innerText()).replace(/\s+/g, " ");
    check(/drive ?8[^A-Za-z]{0,3}\$?EC2D/i.test(await body()), "bp-set takes a drive8: breakpoint");
    const paused = await ide.evaluate(() => document.body.innerText.match(/Paused[^\n]*/i)?.[0]);
    check(!!paused, `Debug stops at the drive's breakpoint (${paused})`);
    await shotIde("drive8-breakpoint");
    await cmd("bp-ea", 800);
    await cmd("em-start", 5000);
    // --- The menu bar is the focused window's: with the IDE in front, wait until the item has the value
    const soundsBecome = async (wanted) => {
      for (let i = 0; i < 20; i++) {
        await focusIde(klive);
        const checked = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("vic20_drive_sounds")?.checked);
        if (checked === wanted) return true;
        await sleep(300);
      }
      return false;
    };
    check(await soundsBecome(false), "Drive Sounds is in the Machine menu, off by default");
    await menu(klive, "vic20_drive_sounds");
    await sleep(1500);
    check(await soundsBecome(true), "Drive Sounds turns on");
  };

  try {
    await cmd("em-start", 4000);

    // --- 1. A disk in drive 8, and its directory
    await answerDialogs(first);
    await menu(klive, `${MACHINE}_insert_disk_8`);
    await sleep(2500); // --- the sensor's insert sequence (1.8 s)
    await typeLines('LOAD"$",8\n');
    await sleep(6000);
    await typeLines("LIST\n");
    await sleep(1500);
    await shotEmu("first-directory");

    // --- 2. A swap: the DOS reads the new disk's directory
    await answerDialogs(second);
    await menu(klive, `${MACHINE}_insert_disk_8`);
    await sleep(4000); // --- out 0.6 s, between 1.2 s, in 1.8 s
    await typeLines('LOAD"$",8\n');
    await sleep(6000);
    await typeLines("LIST\n");
    await sleep(1500);
    await shotEmu("second-directory");

    // --- 3. SAVE, written back into second.d64 when the motor stops
    await typeLines('NEW\n10 PRINT"SAVED IN KLIVE"\nSAVE"KLIVE",8\n');
    const saved = await fileBecomes(second, (img) => directory(img).files.some((f) => f.name === "KLIVE"), "the write-back");
    check(saved, "SAVE on the second disk is written back into second.d64");
    const afterSave = directory(new Uint8Array(fs.readFileSync(second)));
    check(afterSave.name === "SECOND DISK", `second.d64 keeps its name (${afterSave.name})`);
    check(
      directory(new Uint8Array(fs.readFileSync(first))).files.every((f) => f.name !== "KLIVE"),
      "first.d64 is not touched by a write to the second disk"
    );
    await shotEmu("saved");

    // --- 4. Write protect: a SAVE fails with WRITE PROTECT ON, the file stays as it was
    const beforeProtect = fs.readFileSync(second);
    await menu(klive, `${MACHINE}_protect_disk_8`);
    await sleep(500);
    await typeLines('SAVE"NOPE",8\n');
    await sleep(6000);
    // --- INPUT# is a program statement: the error channel is read by a one-line program (26 WRITE PROTECT ON)
    await typeLines('NEW\n10 OPEN1,8,15:INPUT#1,A,B$:PRINTA;B$:CLOSE1\nRUN\n');
    await sleep(3000);
    await shotEmu("write-protected");
    check(Buffer.compare(beforeProtect, fs.readFileSync(second)) === 0, "a write-protected disk's file is not changed");
    await menu(klive, `${MACHINE}_protect_disk_8`);

    // --- 5. A blank disk: nothing is written until it is formatted
    await answerDialogs(undefined, blank);
    await menu(klive, `${MACHINE}_insert_blank_disk_8`);
    await sleep(3000);
    check(!fs.existsSync(blank), "a blank disk's file does not exist before it is formatted");
    await typeLines('OPEN1,8,15,"N:KLIVE BLANK,KB":CLOSE1\n');
    const formatted = await fileBecomes(blank, (img) => img.length === D64_SIZE && directory(img).name === "KLIVE BLANK", "the format", 90000);
    check(formatted, "the formatted blank disk is saved as formatted.d64");
    await shotEmu("formatted");

    // --- 6. Load and Run: the first program on the disk
    await typeLines('NEW\n10 PRINT"LOADED AND RUN"\nSAVE"RUNME",8\n');
    check(
      await fileBecomes(blank, (img) => directory(img).files.some((f) => f.name === "RUNME"), "RUNME on the blank disk"),
      "RUNME is written back into formatted.d64"
    );
    await typeLines("NEW\n");
    await menu(klive, `${MACHINE}_load_run_disk_8`);
    await sleep(9000);
    await shotEmu("load-and-run");

    // --- 7. The File Manager on the disk in drive 8 (the machine stopped): a program in, a program out
    const hello = Buffer.from([0x01, 0x08, 0x1b, 0x08, 0x0a, 0x00, 0x99, 0x22, ...Buffer.from("FROM THE FILE MANAGER"), 0x22, 0x00, 0x00, 0x00]);
    hello.writeUInt16LE(0x0801 + hello.length - 4, 2);
    fs.writeFileSync(path.join(disks, "hello.prg"), hello);
    await cmd("em-stop", 2000);
    await cmd("fm", 2500);
    await focusIde(klive);
    const PANE = (side) => `[data-testid="fm-pane-${side}"]`;
    const ROW = (side, name) => `${PANE(side)} [data-testid="fm-row"]:has-text("${name}")`;
    const rowCount = (side, name) => ide.locator(ROW(side, name)).count();
    await ide.locator('[data-testid="fm-drive-1"]').click();
    await ide.locator('[data-testid="fm-drive-menu"] [role="menuitem"]:has-text("formatted.d64")').first().click();
    await waitFor(async () => (await rowCount(1, "RUNME")) > 0, "the disk in drive 8 in the right pane");
    await ide.locator('[data-testid="fm-drive-0"]').click();
    await ide.locator('[data-testid="fm-drive-menu"] [role="menuitem"]:has-text("second.d64")').first().waitFor({ timeout: 2000 }).catch(() => {});
    await ide.keyboard.press("Escape");
    await ide.locator(`${PANE(0)} [data-testid="fm-row"]`).first().waitFor();
    if ((await rowCount(0, "hello.prg")) === 0) {
      await ide.locator(ROW(0, "disks")).first().dblclick();
      await waitFor(async () => (await rowCount(0, "hello.prg")) > 0, "the disks folder in the left pane");
    }
    await ide.locator(ROW(0, "hello.prg")).first().click();
    await press(ide, ["F5"]);
    await waitFor(async () => (await ide.locator('[data-testid="fm-transfer-dialog"]').count()) > 0, "the copy dialog");
    await shotIde("fm-copy-in");
    await ide.locator('[role="dialog"] button[type="submit"]').click();
    check(
      await fileBecomes(blank, (img) => directory(img).files.some((f) => f.name === "HELLO" && f.type === 2), "HELLO on the disk"),
      "the File Manager copies hello.prg onto the disk in drive 8 as the PRG HELLO"
    );
    await waitFor(async () => (await rowCount(1, "HELLO")) > 0, "HELLO in the right pane");
    await ide.locator(ROW(1, "RUNME")).first().click();
    await press(ide, ["F5"]);
    await waitFor(async () => (await ide.locator('[data-testid="fm-transfer-dialog"]').count()) > 0, "the copy-out dialog");
    await ide.locator('[role="dialog"] button[type="submit"]').click();
    const out = path.join(disks, "RUNME.prg");
    await waitFor(async () => fs.existsSync(out), "RUNME.prg").catch(() => {});
    check(fs.existsSync(out) && fs.readFileSync(out).readUInt16LE(0) === basicStart, `the File Manager copies RUNME out as RUNME.prg, loaded at $${basicStart.toString(16)}`);
    await shotIde("fm-after");
    await ide.keyboard.press("Escape");

    // --- The DOS loads what the File Manager wrote (the machine restarted: the disk goes in at once)
    await cmd("em-start", 5000);
    await shotEmu("restarted");
    await typeLines('LOAD"HELLO",8\n');
    await sleep(6000);
    await typeLines("RUN\n");
    await sleep(1500);
    await shotEmu("fm-program-runs");

    // --- The VIC-20's drive in the IDE's views and its debugger
    if (MACHINE === "vic20") await checkIdeViews();

    // --- 8. Eject: the menu item disappears; no question is asked for a disk a D64 holds
    await menu(klive, `${MACHINE}_eject_disk_8`);
    await sleep(1500);
    const boxes = await app.evaluate(() => globalThis.__boxes ?? []);
    check(boxes.length === 0, `no question for disks that decode as D64 (${boxes.length})`);
    const ejectGone = await app.evaluate(({ Menu }, id) => !Menu.getApplicationMenu()?.getMenuItemById(id), `${MACHINE}_eject_disk_8`);
    check(ejectGone, "Eject is gone from the menu once the drive is empty");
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
  console.log(`\nAll drive 8 IDE checks passed (${MACHINE}).`);
})();
