/**
 * The Z80-MBC2 in the running IDE (`dev/plans/Z80_MBC2_PLAN.md`, milestones b to g): a new project run and debugged
 * without an SD card, the terminal in the emulator window, typing into it on a non-US layout, the board's strip, the
 * Serial Terminal document, IOS's boot menu, the exports, and an SD card: a folder picked in the Machine menu, a system
 * booted from it, a disk read and written; the IOS panel and the I/O log; a program run under CP/M; the port expander's panel and the printer; its CP/M disks in the File Manager and the Disk Explorer. With the board's own
 * card in `.local/z80-mbc2/sd` (`npm run mbc2-sd:fetch`), CP/M 2.2 and CP/M 3 run a file the File Manager copied in, and
 * one CP/M saved is copied out.
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness) with a new Z80-MBC2 project from the
 * default template, which greets and echoes. Exits 1 on failure.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   xvfb-run -a node dev/scripts/mbc2-ide-check.cjs                  # (xvfb-run only without a display)
 *
 * `MBC2_IDE_SHOTS=<folder>` also saves screenshots of both windows.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");
const { activity, sections, sectionLocator } = require("./doc-shots/guides-helpers.cjs");

/*
 * AUTOBOOT.BIN: SDMOUNT, disk 0, track 0; READSECT of sector 0 to 9000h, WRITESECT of it to sector 1, then its first 16
 * characters to the serial line
 */
const DISK_PROGRAM = [
  0x31, 0x00, 0x80, 0x3e, 0x87, 0xd3, 0x01, 0xdb, 0x00, 0x3e, 0x09, 0xd3, 0x01, 0xaf, 0xd3, 0x00, 0x3e, 0x0a, 0xd3, 0x01,
  0xaf, 0xd3, 0x00, 0xd3, 0x00, 0x3e, 0x0b, 0xd3, 0x01, 0xaf, 0xd3, 0x00, 0x3e, 0x86, 0xd3, 0x01, 0x21, 0x00, 0x90, 0x01,
  0x00, 0x00, 0xed, 0xb2, 0xed, 0xb2, 0x3e, 0x0b, 0xd3, 0x01, 0x3e, 0x01, 0xd3, 0x00, 0x3e, 0x0c, 0xd3, 0x01, 0x21, 0x00,
  0x90, 0x01, 0x00, 0x00, 0xed, 0xb3, 0xed, 0xb3, 0x21, 0x00, 0x90, 0x06, 0x10, 0x3e, 0x01, 0xd3, 0x01, 0x7e, 0xd3, 0x00,
  0x23, 0x10, 0xf6, 0x18, 0xfe
];

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "mbc2-ide-"));
  const shots = process.env.MBC2_IDE_SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };

  const klive = await launchKlive({ home: path.join(work, "home"), height: 900, userHome: path.join(work, "user") });
  const { app, ide, cmd, sleep } = klive;
  try {
    const projects = path.join(work, "projects");
    fs.mkdirSync(projects, { recursive: true });
    await cmd(`newp mbc2 mbc2check -p "${projects}"`, 5000);
    await cmd(`open "${path.join(projects, "mbc2check")}"`, 6000);
    await cmd("show-serial-terminal", 2000);
    await cmd("run", 6000);

    const emu = await klive.emu({ width: 900, height: 760 });
    const shot = async (page, name) => shots && (await page.screenshot({ path: path.join(shots, `mbc2-${name}.png`) }));
    const ideText = async (pattern, ms = 8000) => {
      const start = Date.now();
      let text = "";
      while (Date.now() - start < ms) {
        text = await ide.evaluate(() => document.querySelector("pre[aria-live]")?.textContent ?? "");
        if (pattern.test(text)) return true;
        await sleep(200);
      }
      console.log(`     the Serial Terminal shows ${JSON.stringify(text)}`);
      return false;
    };
    check(
      await ide.evaluate(() => /115200/.test(document.body.innerText)),
      "the Serial Terminal opens and shows the line's speed"
    );
    // --- The lit pixels of the emulator's picture: more text, more of them
    const lit = () =>
      emu.evaluate(() => {
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 120) n++;
        return n / (c.width * c.height);
      });
    const before = await lit();
    check(before > 0.0005, `the terminal shows the program's text (${(before * 100).toFixed(2)} % of the picture is lit)`);
    await shot(emu, "started");

    // --- The key right of the P on a Hungarian keyboard makes `[` with AltGr; KeyZ makes `y` on a German one. The
    // --- events are what Chromium sends for them
    const press = (init) =>
      emu.evaluate((i) => {
        const down = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...i });
        document.body.dispatchEvent(down);
        document.body.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, ...i }));
        return down.defaultPrevented;
      }, init);
    await emu.bringToFront();
    await emu.keyboard.type("Hello", { delay: 40 });
    check(await ideText(/Hello$/), "typing in the emulator window reaches the program, which echoes it");
    await press({ code: "KeyZ", key: "y" });
    await press({ code: "KeyF", key: "[", ctrlKey: true, altKey: true });
    await press({ code: "KeyE", key: "é" });
    check(await ideText(/Helloy\[$/), "a German Y and an AltGr [ arrive as the characters they make, an é is left out");

    // --- The strip: a click on USER does not take the keyboard from the terminal
    const strip = emu.getByTestId("mbc2-board-strip");
    check(await strip.isVisible(), "the board strip is under the screen");
    await strip.getByRole("button", { name: "USER" }).click();
    await emu.keyboard.press("Space");
    await emu.keyboard.press("Enter");
    await emu.keyboard.type("z");
    check(await ideText(/Helloy\[ \nz$/), "Space and Enter are typed even after a click on a board button");
    const glow = await emu.evaluate(() =>
      Number(document.querySelector('[data-testid="mbc2-light-IO_OP"] span span')?.style.opacity ?? 0)
    );
    check(glow > 0, `IO_OP glows while the program polls the line (${glow.toFixed(2)})`);
    await shot(emu, "typed");
    const after = await lit();
    check(after > before, "the typed text is on the screen");

    // --- The Serial Terminal is a second keyboard of the same line
    await ide.bringToFront();
    const input = ide.locator('input[placeholder]').last();
    await input.fill("From the IDE");
    await input.press("Enter");
    check(await ideText(/zFrom the IDE\n/), "a line sent from the Serial Terminal document is echoed");
    await shot(ide, "serial-terminal");

    // --- RESET clears the terminal, and IOS boots the program again
    await emu.bringToFront();
    await strip.getByRole("button", { name: "RESET" }).click();
    check(await ideText(/From the IDE\n[^]*Hello from the Z80-MBC2!\n$/), "RESET boots the program again");
    // --- The picture follows the line by some frames
    const cleared = async () => (await lit()) < after - (after - before) / 2;
    for (let i = 0; i < 15 && !(await cleared()); i++) await sleep(200);
    check(await cleared(), "RESET clears the terminal");
    await shot(emu, "reset");

    // --- Debug: the breakpoint on the program's first instruction, at 0000h, where the Z80 also stands in reset
    await ide.bringToFront();
    await cmd("nav code/code.kz80.asm", 3000);
    const source = fs.readFileSync(path.join(projects, "mbc2check", "code", "code.kz80.asm"), "utf8").split(/\r?\n/);
    const line = source.findIndex((l) => l.startsWith("Start:")) + 2;
    await cmd(`bp-set [code/code.kz80.asm]:${line}`, 1200);
    await cmd("debug", 6000);
    const paused = () => ide.evaluate(() => /Paused/i.test(document.body.innerText));
    check(await paused(), "Debug stops at a breakpoint on the first instruction");
    await shot(ide, "debug");
    await cmd("em-debug", 2500);
    check(!(await paused()), "and goes on without meeting it again");
    await cmd("bp-ea", 800);
    await cmd("show-serial-terminal", 1500);

    // --- IOS's menu, asked for with Shift and RESET; the mode picked is kept in the project (G5)
    await emu.bringToFront();
    await strip.getByRole("button", { name: "RESET" }).click({ modifiers: ["Shift"] });
    check(await ideText(/Your choice: $/), "RESET with Shift opens IOS's menu, as USER held does");
    await shot(emu, "menu");
    await emu.keyboard.type("5");
    check(await ideText(/Send an Intel HEX file:\n$/), "5 starts the Intel HEX loader");
    await sleep(1500);
    const project = fs.readdirSync(path.join(projects, "mbc2check")).find((f) => f.endsWith(".project"));
    check(
      /"mbc2Boot":\s*"iload"/.test(fs.readFileSync(path.join(projects, "mbc2check", project), "utf8")),
      "the mode picked on the terminal is saved with the project"
    );

    // --- The exports: a HEX file iLoad takes, and AUTOBOOT.BIN
    await ide.bringToFront();
    await cmd('expc "mbc2check.hex"', 3000);
    await cmd('expc "AUTOBOOT.BIN" -f bin', 3000);
    const found = (name) => {
      const walk = (dir) =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
      return walk(work).find((f) => path.basename(f) === name);
    };
    const hex = found("mbc2check.hex");
    check(!!hex && /^:10000000/.test(fs.readFileSync(hex, "latin1")), "the project exports as Intel HEX");
    const autoboot = found("AUTOBOOT.BIN");
    check(!!autoboot && fs.readFileSync(autoboot)[0] === 0x31, "and as AUTOBOOT.BIN");
    if (hex) {
      const file = fs.readFileSync(hex, "latin1");
      // --- One paste of the whole file, as a user has it; the paced line loses nothing
      await emu.bringToFront();
      await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), file);
      await emu.keyboard.press(process.platform === "darwin" ? "Meta+V" : "Control+Shift+V");
      check(await ideText(/Loaded, starting\nHello from the Z80-MBC2!\n$/), "the pasted HEX file is loaded and starts");
      await shot(emu, "iload");
    }

    // --- An SD card: a folder with a boot program of this check's own and one disk
    const cardFolder = path.join(work, "card");
    fs.mkdirSync(cardFolder);
    fs.writeFileSync(path.join(cardFolder, "autoboot.bin"), Buffer.from(DISK_PROGRAM));
    const diskFile = path.join(cardFolder, "DS0N00.DSK");
    const disk = Buffer.alloc(64 * 512, 0xe5);
    disk.write("Hi from the disk", 0, "latin1");
    fs.writeFileSync(diskFile, disk);
    // --- The application menu follows the focused window. The check must not depend on what the user of this computer does,
    // --- so the emulator's window is told it has the focus, and the app rebuilds the menu for it
    const focusEmu = () =>
      app.evaluate(({ BrowserWindow }) => {
        const isEmu = (w) => w.webContents.getURL().includes("?emu");
        for (const w of BrowserWindow.getAllWindows()) w.isFocused = () => isEmu(w);
        BrowserWindow.getAllWindows().find(isEmu)?.emit("focus");
      });
    const menu = async (id, ms = 15000) => {
      for (const start = Date.now(); Date.now() - start < ms; await sleep(400)) {
        await focusEmu();
        const done = await app.evaluate(async ({ Menu }, itemId) => {
          const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
          if (!item?.enabled) return false;
          item.click();
          return true;
        }, id);
        if (done) {
          await sleep(1200);
          return true;
        }
      }
      return false;
    };
    const menuLabel = (id) => app.evaluate(({ Menu }, i) => Menu.getApplicationMenu()?.getMenuItemById(i)?.label, id);
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    }, cardFolder);
    check(await menu("mbc2_card_select"), "the Machine menu has the SD card");
    for (let i = 0; i < 20 && (await menuLabel("mbc2_card_now")) !== "card"; i++) {
      await focusEmu();
      await sleep(300);
    }
    const cardLabel = await menuLabel("mbc2_card_now");
    check(cardLabel === "card", `and shows the folder that is in the slot (${cardLabel})`);
    check(
      /mbc2SdFolder/.test(fs.readFileSync(path.join(projects, "mbc2check", project), "utf8")),
      "the card is saved with the project"
    );
    await menu("mbc2_boot_autoboot");
    await emu.bringToFront();
    await strip.getByRole("button", { name: "RESET" }).click();
    check(await ideText(/Loading AUTOBOOT.BIN\nHi from the disk$/), "IOS boots AUTOBOOT.BIN from the card, which reads a disk");
    await sleep(500);
    const written = fs.readFileSync(diskFile);
    check(
      written.length === disk.length && written.subarray(512, 1024).equals(disk.subarray(0, 512)) && written[1024] === 0xe5,
      "a sector the program writes is in the disk's file"
    );
    await shot(emu, "card");

    // --- The debugger's view of IOS (milestone f): the panel, and the log with the operations' names
    await ide.bringToFront();
    await cmd("show-io-log", 1500);
    await activity(klive, "Debug");
    await sections(ide, ["Z80-MBC2 IOS"]);
    await strip.getByRole("button", { name: "RESET" }).click();
    await sleep(1500);
    const iosPanel = (await sectionLocator(ide, "Z80-MBC2 IOS").innerText()).replace(/\s+/g, " ");
    check(/DISK DS0N00\.DSK/.test(iosPanel) && /BAUD 115200/.test(iosPanel), `the IOS panel shows the disk and the line (${iosPanel})`);
    const logText = (await ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    check(/SELDISK/.test(logText) && /READSECT/.test(logText), "the I/O log names the operations");
    await shot(ide, "ios");
    await cmd("hide-io-log", 800);
    fs.writeFileSync(diskFile, disk);
    await menu("mbc2_card_protect");
    await strip.getByRole("button", { name: "RESET" }).click();
    await sleep(1500);
    check(fs.readFileSync(diskFile).equals(disk), "a write-protected card is not written");
    await menu("mbc2_card_protect");

    // --- CP/M disks (milestone e). Its own blank disk always; the board's systems when they are there
    const board = path.join(REPO_ROOT, ".local/z80-mbc2/sd");
    const systems = ["CPM22.BIN", "DS0N00.DSK", "CPMLDR.COM", "DS2N00.DSK"];
    const real = systems.every((n) => fs.existsSync(path.join(board, n)));
    if (real) for (const n of systems) fs.copyFileSync(path.join(board, n), path.join(cardFolder, n));
    const dataDisk = path.join(cardFolder, "DS0N01.DSK");
    fs.writeFileSync(dataDisk, Buffer.alloc(512 * 32 * 512, 0xe5));
    fs.writeFileSync(path.join(cardFolder, "DS3N20.DSK"), Buffer.alloc(1261568));
    const projectFolder = path.join(projects, "mbc2check");
    // --- LD C,9; LD DE,0109h; CALL 5; RET, then the text
    const hello = Buffer.concat([
      Buffer.from([0x0e, 0x09, 0x11, 0x09, 0x01, 0xcd, 0x05, 0x00, 0xc9]),
      Buffer.from("KLIVE WAS HERE\r\n$", "latin1")
    ]);
    fs.writeFileSync(path.join(projectFolder, "khello.com"), hello);
    await ide.bringToFront();
    await cmd(`disk add "${dataDisk}" "${path.join(projectFolder, "khello.com")}"`, 1500);
    check(fs.readFileSync(dataDisk).every((v) => v === 0xe5), "a disk on the card is not edited while the machine runs");
    await cmd("em-stop", 2500);
    await cmd(`disk add "${dataDisk}" "${path.join(projectFolder, "khello.com")}"`, 2000);
    check(fs.readFileSync(dataDisk).includes("KHELLO  COM"), "and is once it is stopped");

    const row = (side, name) => ide.locator(`[data-testid="fm-pane-${side}"] [data-testid="fm-row"]:has-text("${name}")`).first();
    const visible = (locator, ms = 8000) => locator.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
    const chooseDrive = async (side, name) => {
      await ide.locator(`[data-testid="fm-drive-${side}"]`).click();
      await ide.locator(`[data-testid="fm-drive-menu"] [role="menuitem"]:has-text("${name}")`).first().click();
      await sleep(800);
    };
    // --- A long list draws only the rows in view: Page Down until the file is among them
    const findRow = async (side, name) => {
      await ide.locator(`[data-testid="fm-pane-${side}"] [data-testid="fm-row"]`).first().click();
      for (let i = 0; i < 12 && !(await row(side, name).isVisible()); i++) {
        await ide.keyboard.press("PageDown");
        await sleep(250);
      }
      return row(side, name).isVisible();
    };
    const copyRow = async (side, name) => {
      await findRow(side, name);
      await row(side, name).click();
      await ide.keyboard.press("F5");
      await ide.locator('[data-testid="fm-transfer-dialog"]').waitFor({ timeout: 8000 });
      await sleep(400);
      await ide.locator('[role="dialog"] button[type="submit"]').click();
      await sleep(2500);
    };
    await cmd("fm", 2500);
    await chooseDrive(0, "Project:");
    await chooseDrive(1, "SD card");
    check(await visible(row(1, "DS0N01.DSK")), "the stopped machine's SD card is a drive of the File Manager");
    await row(1, "DS3N20.DSK").dblclick();
    check(await visible(ide.getByText(/UCSD Pascal disk/).first()), "a UCSD Pascal disk is refused by its name");
    await shot(ide, "fm-refused");
    await chooseDrive(1, "SD card");
    await row(1, "DS0N01.DSK").dblclick();
    check(await visible(row(1, "KHELLO.COM")), "a CP/M disk opens and shows its files");
    await shot(ide, "fm-cpm");

    if (real) {
      for (const [set, name] of [[0, "CP/M 2.2"], [2, "CP/M 3"]]) {
        const systemDisk = `DS${set}N00.DSK`;
        await ide.bringToFront();
        await cmd("fm", 1500);
        await chooseDrive(1, "SD card");
        await row(1, systemDisk).dblclick();
        await sleep(1500);
        await copyRow(0, "khello.com");
        await shot(ide, `fm-copied-${set}`);
        check(await findRow(1, "KHELLO.COM"), `${name}: the File Manager copies a file to its disk`);
        await menu(`mbc2_disk_set_${set}`);
        await menu("mbc2_boot_os");
        await cmd("show-serial-terminal", 1500);
        await cmd("em-start", 1000);
        check(await ideText(/A>\s*$/, 30000), `${name} boots`);
        await sleep(1500);
        await emu.bringToFront();
        await emu.keyboard.type("khello\n", { delay: 60 });
        check(await ideText(/KLIVE WAS HERE/, 15000), `${name} runs it`);
        await sleep(1000);
        await emu.keyboard.type(set === 0 ? "save 2 kout.com\n" : "pip kout.com=khello.com\n", { delay: 60 });
        check(await ideText(/(save|pip)[^]*A>\s*$/i, 15000), `${name} writes a file`);
        await sleep(1000);
        await ide.bringToFront();
        await cmd("em-stop", 2500);
        await cmd("fm", 1500);
        await chooseDrive(1, "SD card");
        await row(1, systemDisk).dblclick();
        await sleep(1500);
        await copyRow(1, "KOUT.COM");
        const out = path.join(projectFolder, "KOUT.COM");
        check(
          fs.existsSync(out) && fs.readFileSync(out).subarray(0, hello.length).equals(hello),
          `${name}: the file it wrote is copied out`
        );
        fs.rmSync(out, { force: true });
      }
      await shot(ide, "fm-system-disk");
    } else {
      console.log("--   CP/M itself is not checked: the board's card is not in .local/z80-mbc2/sd");
    }

    if (real) {
      // --- Run under CP/M 2.2 (milestone f): the program is KLIVE.COM on Klive's own drive P:
      const before = fs.readdirSync(cardFolder).map((n) => [n, fs.readFileSync(path.join(cardFolder, n))]);
      const codeFile = path.join(projectFolder, "code", "code.kz80.asm");
      const kept = fs.readFileSync(codeFile, "utf8");
      const asCom = ' .model Z80MBC2\n .org 100h\nStart:\n ld de,Text\n ld c,9\n call 5\n ret\nText: .defm "RUN UNDER CPM$"\n';
      fs.writeFileSync(codeFile, asCom);
      await menu("mbc2_run_cpm");
      await ide.bringToFront();
      await cmd("show-serial-terminal", 1500);
      await cmd("run", 8000);
      check(await ideText(/P:KLIVE\s+RUN UNDER CPM\s+A>\s*$/, 30000), "Run starts the program under CP/M 2.2, and it returns to the prompt");
      await shot(emu, "run-cpm");
      await cmd('expc "KLIVE.COM" -f com', 3000);
      const com = found("KLIVE.COM");
      check(!!com && fs.readFileSync(com).subarray(-1).toString() === "$", "the program exports as a CP/M .COM file");
      check(
        before.every(([n, data]) => fs.readFileSync(path.join(cardFolder, n)).equals(data)),
        "and the card's files are as they were"
      );
      fs.writeFileSync(codeFile, kept);
      await menu("mbc2_run_bare");
    }

    // --- The port expander's panel and the printer (milestone g), on the bare board
    const codePath = path.join(projectFolder, "code", "code.kz80.asm");
    const codeBefore = fs.readFileSync(codePath, "utf8");
    const io = (code, value) => ` ld a,${code}\n out (1),a\n ld a,${value}\n out (0),a\n`;
    // --- Port A in with pull-ups, port B out; B shows A
    fs.writeFileSync(
      codePath,
      ` .model Z80MBC2\n .org 0\nStart:\n ld sp,8000h\n${io(6, 0)}${io(7, 255)}Loop:\n ld a,81h\n out (1),a\n in a,(0)\n ld b,a\n ld a,4\n out (1),a\n ld a,b\n out (0),a\n jr Loop\n`
    );
    const panel = emu.getByTestId("mbc2-gpio-panel");
    check((await panel.count()) === 0, "without the port expander there is no panel of its pins");
    await menu("mbc2_module_gpio");
    await sleep(2000);
    await ide.bringToFront();
    await cmd("run", 6000);
    const level = (pin) => emu.getByTestId(`mbc2-pin-${pin}`).locator("span span").first().evaluate((e) => e.style.opacity);
    check(
      (await visible(panel)) && (await level("GPA2")) === "1" && (await level("GPB2")) === "1",
      "the panel shows the port expander's pins"
    );
    await emu.getByTestId("mbc2-pin-GPA2").click();
    await sleep(500);
    check((await level("GPA2")) === "0" && (await level("GPB2")) === "0" && (await level("GPB3")) === "1", "a switch reaches the program, which moves an output");
    await shot(emu, "gpio-panel");
    const box = async (locator) => (await locator.boundingBox()) ?? { x: 0, width: 0 };
    const [picture, pins] = [await box(emu.locator("canvas").first()), await box(panel)];
    check(pins.width > 0 && pins.width <= picture.width, `the panel is no wider than the picture (${pins.width}, ${picture.width})`);
    const text = "KLIVE PRINTS\r\n";
    fs.writeFileSync(
      codePath,
      ` .model Z80MBC2\n .org 0\nStart:\n${io(0x11, 0)}${[...text].map((ch) => io(0x12, ch.charCodeAt(0))).join("")} jr $\n`
    );
    await menu("mbc2_module_printer");
    await sleep(2000);
    await ide.bringToFront();
    await cmd("run", 6000);
    check((await panel.count()) === 0, "the printer adapter takes the panel's place");
    const paper = found("mbc2-printer.txt");
    check(!!paper && fs.readFileSync(paper, "latin1") === text, "the printer's text is in its file");
    await menu("mbc2_module_gpio");
    await sleep(1000);
    fs.writeFileSync(codePath, codeBefore);

    // --- The Disk Explorer on a disk in the project
    fs.copyFileSync(real ? path.join(cardFolder, "DS2N00.DSK") : dataDisk, path.join(projectFolder, "DS2N00.DSK"));
    // --- The project tree takes up new files while the Explorer shows
    await activity(klive, "Explorer");
    await sleep(2000);
    await cmd('nav "DS2N00.DSK"', 3000);
    const cell = ide.getByRole("grid").getByText("KHELLO.COM").first();
    await visible(cell);
    await shot(ide, "explorer");
    check(await visible(cell), "the Disk Explorer lists a CP/M disk's files");
    await cell.click();
    await sleep(600);
    await shot(ide, "explorer-files");
    const started = Date.now();
    await ide.locator('button[title*="ectors"], [aria-label*="ectors"]').first().click();
    await sleep(100);
    const blocks = await ide.locator('button[aria-label^="Track "]').count();
    check(blocks === 2048, `the Layout view shows the disk's 2048 blocks (${blocks}, ${Date.now() - started} ms)`);
    await shot(ide, "explorer-layout");

    await menu("mbc2_boot_autoboot");
    await ide.bringToFront();
    await cmd("show-serial-terminal", 1500);
    await cmd("em-start", 3000);
    await emu.bringToFront();
    await menu("mbc2_card_eject");
    await strip.getByRole("button", { name: "RESET" }).click();
    check(await ideText(/There is no SD card\.[^]*$/), "without the card, IOS says so");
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
  console.log("\nAll Z80-MBC2 IDE checks passed.");
})();
