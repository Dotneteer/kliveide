/**
 * The RC2014 in the running IDE (`dev/plans/RC2014_PLAN.md`): the Classic II starts with the Small
 * Computer Monitor, whose self-test sweeps the board strip's LEDs; a ROM file picked in the Machine menu runs, and a program
 * in it echoes what is typed in the emulator window and in the Serial Terminal document; the terminal's size and colour; the
 * I/O log and the disassembly name the serial chip. Then new projects of both templates: Run through the monitor (which Run
 * offers to put back), Debug, Run as the ROM, and the exports. Then the Pro: the page light, the SIO's port B, the clock, and
 * CP/M from a copy of the designer's Compact Flash image; the Serial and Memory panels; and the Zed Pro without a ROM, then with
 * RomWBW, if `npm run rc2014-roms:fetch` has got it.
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness). Exits 1 on failure.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   xvfb-run -a node dev/scripts/rc2014-ide-check.cjs                # (xvfb-run only without a display)
 *
 * `RC2014_IDE_SHOTS=<folder>` also saves screenshots of both windows.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { REPO_ROOT } = require("./repo-root.cjs");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { activity, sections, sectionLocator } = require("./doc-shots/guides-helpers.cjs");

/* `ECHO` of `test/harness/rc2014/programs.ts`: sets the 68B50, says "Klive RC2014" and a prompt, and echoes by polling */
const ECHO = Buffer.from(
  "3100003e03d3803e16d380212f007eb72806cd24002318f6db800f30fbdb81cd240018f447db80e60228fa78d381c9" +
    "4b6c697665205243323031340d0a3e00",
  "hex"
);

/** The file names in the directory of drive B: of a card image */
function cardFiles (file) {
  const bytes = fs.readFileSync(file).subarray(8 << 20, (8 << 20) + 0x4000);
  const names = [];
  for (let at = 0; at < bytes.length; at += 32) {
    if (bytes[at] < 16) names.push(`${bytes.toString("latin1", at + 1, at + 9).trim()}.${bytes.toString("latin1", at + 9, at + 12).trim()}`);
  }
  return names;
}

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "rc2014-ide-"));
  const shots = process.env.RC2014_IDE_SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };
  const romFile = path.join(work, "echo.bin");
  fs.writeFileSync(romFile, ECHO);
  const largeFile = path.join(work, "large.bin");
  fs.writeFileSync(largeFile, Buffer.alloc(65537));

  const klive = await launchKlive({
    home: path.join(work, "home"),
    height: 900,
    userHome: path.join(work, "user"),
    // --- The Machine type menu lists only favourites
    globalSettings: { emuOptions: { machineFavorites: ["classic2", "pro", "zedpro", "zed2"].map((modelId) => ({ machineId: "rc2014", modelId })) } }
  });
  const { app, ide, cmd, sleep } = klive;
  try {
    const emu = await klive.emu({ width: 900, height: 760 });
    const shot = async (page, name) => shots && (await page.screenshot({ path: path.join(shots, `rc2014-${name}.png`) }));
    const until = async (condition, ms = 8000) => {
      for (const start = Date.now(); Date.now() - start < ms; await sleep(200)) if (await condition()) return true;
      return false;
    };
    // --- The application menu follows the focused window; the emulator's is told it has the focus (`mbc2-ide-check.cjs`)
    const focusEmu = () =>
      app.evaluate(({ BrowserWindow }) => {
        const isEmu = (w) => w.webContents.getURL().includes("?emu");
        for (const w of BrowserWindow.getAllWindows()) w.isFocused = () => isEmu(w);
        BrowserWindow.getAllWindows().find(isEmu)?.emit("focus");
      });
    const menu = (id) =>
      until(async () => {
        await focusEmu();
        return app.evaluate(async ({ Menu }, itemId) => {
          const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
          if (!item?.enabled) return false;
          item.click();
          return true;
        }, id);
      }, 15000).then(async (done) => (await sleep(1200), done));
    const canvas = () =>
      emu.evaluate(() => {
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let red = 0;
        let green = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 1] > 120 && d[i] < 120) green++;
          if (d[i] > 180 && d[i + 1] > 90) red++;
        }
        return { width: c.width, height: c.height, red, green };
      });
    const romName = async () => (await emu.getByTestId("rc2014-rom-name").innerText()).replace(/\s+/g, " ");
    const led = (bit) =>
      emu.evaluate((b) => Number(document.querySelector(`[data-testid="rc2014-led-${b}"] > span`)?.style.opacity ?? 0), bit);
    const ideText = async (pattern) => {
      let text = "";
      const found = await until(async () => {
        text = await ide.evaluate(() => document.querySelector("pre[aria-live]")?.textContent ?? "");
        return pattern.test(text);
      });
      if (!found) console.log(`     the Serial Terminal shows ${JSON.stringify(text)}`);
      return found;
    };

    const panel = async (title) => {
      await activity(klive, "Debug");
      await sections(ide, [title]);
      await sleep(1000);
      return (await sectionLocator(ide, title).innerText()).replace(/\s+/g, " ");
    };

    // --- The monitor
    check(await menu("machine_rc2014_classic2"), "the machine menu has the RC2014 Classic II");
    await ide.bringToFront();
    // --- The IDE takes the new machine a moment later, and closes its documents then
    await sleep(3000);
    await cmd("show-serial-terminal", 2000);
    await cmd("em-start", 2500);
    check(await ideText(/Small Computer Monitor - RC2014[\s\S]*\*$/), "it starts with the monitor, which shows its prompt");
    check(/ROM Small Computer Monitor/.test(await romName()), "the strip names the ROM");
    await emu.bringToFront();
    const swept = emu.evaluate(async () => {
      const seen = new Set();
      for (const start = Date.now(); Date.now() - start < 3000; await new Promise((r) => setTimeout(r, 5))) {
        for (let b = 0; b < 8; b++) {
          const glow = document.querySelector(`[data-testid="rc2014-led-${b}"] > span`);
          if (Number(glow?.style.opacity) > 0.2) seen.add(b);
        }
      }
      return seen.size;
    });
    await emu.getByText("RESET", { exact: true }).click();
    check((await swept) === 8, `RESET starts the self-test, which sweeps the eight LEDs (${await swept})`);
    await shot(emu, "monitor");
    await emu.getByTestId("rc2014-button-0").click({ modifiers: ["Shift"] });
    await emu.keyboard.type("I 0\n", { delay: 60 });
    check(await ideText(/01\s*\*?$/), "Shift+click holds a button, and the monitor reads it at port 0");
    await shot(emu, "button");
    await emu.getByTestId("rc2014-button-0").click({ modifiers: ["Shift"] });
    await emu.keyboard.type("O 0 A5\n", { delay: 60 });
    check(await until(async () => (await led(7)) > 0.9 && (await led(6)) < 0.1 && (await led(0)) > 0.9), "its O command lights the LEDs");
    await shot(emu, "leds");

    // --- A file that does not fit, then the echo program
    await app.evaluate(({ dialog }, file) => {
      global.rc2014Shown = [];
      dialog.showMessageBox = async (options) => (global.rc2014Shown.push(options), { response: 0 });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, largeFile);
    await menu("rc2014_rom_file");
    const said = await app.evaluate(() => global.rc2014Shown.map((o) => o.message).join("|"));
    check(/65537 bytes/.test(said) && /Monitor/.test(await romName()), `a file too large for the socket is refused (${said})`);
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, romFile);
    await menu("rc2014_rom_file");
    check(await until(async () => /Bank 0/.test(await romName())), "the strip shows the bank of the user's chip");

    await ide.bringToFront();
    await cmd("em-stop", 1500);
    await cmd("em-start", 1500);
    check(await ideText(/Klive RC2014\n>$/), "the ROM program runs and its text is on the serial line");
    check(await ide.evaluate(() => /115200/.test(document.body.innerText)), "the Serial Terminal shows the speed the program set");

    // --- Typing, in both windows
    await emu.bringToFront();
    await emu.keyboard.type("Hello", { delay: 40 });
    check(await ideText(/>Hello$/), "typing in the emulator window reaches the program, which echoes it");
    check((await canvas()).green > 300, "the text is on the machine's screen");
    await shot(emu, "typed");
    await ide.bringToFront();
    const input = ide.locator("input[placeholder]").last();
    await input.fill(" from the IDE");
    await input.press("Enter");
    check(await ideText(/>Hello from the IDE/), "a line sent from the Serial Terminal document is echoed");

    // --- The log and the disassembly
    await cmd("show-io-log", 1500);
    await emu.bringToFront();
    await emu.keyboard.type("x");
    await sleep(800);
    const log = (await ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    check(/ACIA STATUS/.test(log) && /TDRE/.test(log), "the I/O log names the serial chip's register and its bits");
    await shot(ide, "io-log");
    await ide.bringToFront();
    await cmd("em-pause", 1500);
    await cmd("show-disass", 2500);
    const listing = (await ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    check(/ACIA DATA: sends a character/.test(listing), "the disassembly names the serial chip's registers");
    await shot(ide, "disassembly");
    await cmd("em-start", 1000);

    // --- The terminal's settings
    await menu("rc2014_terminal_amber");
    check(await until(async () => (await canvas()).red > 300), "the terminal glows in amber");
    await menu("rc2014_terminal_30");
    check(await until(async () => (await canvas()).height > 384), "the terminal has 30 rows");
    await shot(emu, "amber-30");

    // --- A new project, run through the monitor
    const projects = path.join(work, "projects");
    fs.mkdirSync(projects);
    await ide.bringToFront();
    await cmd(`newp rc2014 rc2014check -p "${projects}"`, 5000);
    await cmd(`open "${path.join(projects, "rc2014check")}"`, 6000);
    await cmd("show-serial-terminal", 1500);
    await cmd("run", 6000);
    check(await ideText(/Hello from the RC2014!/), "a new project runs");
    await emu.bringToFront();
    await emu.keyboard.type("typed\n", { delay: 60 });
    check(await ideText(/typed\s*\*$/), "the program echoes, and Enter goes back to the monitor");
    await shot(emu, "project");

    // --- With another ROM, Run offers the monitor (the check's dialog says yes)
    await menu("rc2014_rom_file");
    check(await until(async () => /Bank 0/.test(await romName())), "the project takes a ROM file");
    await ide.bringToFront();
    await cmd("run", 6000);
    const asked = await app.evaluate(() => global.rc2014Shown.map((o) => o.title).join("|"));
    check(/Small Computer Monitor Needed/.test(asked), "Run asks before it puts the monitor back");
    check(/Small Computer Monitor/.test(await romName()) && (await ideText(/Hello from the RC2014!/)), "and then starts the program");

    // --- Debug: a breakpoint in the program
    await cmd("bp-set $8000", 1000);
    await cmd("debug", 6000);
    const stopped = (await ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    check(/Paused/i.test(stopped) && !/Hello from the RC2014![^*]*$/.test(stopped), "Debug stops at a breakpoint in the program");
    await shot(ide, "debug");
    await cmd("bp-ea", 500);
    await cmd("em-stop", 1000);

    // --- The exports
    const written = (name) => {
      const found = fs.readdirSync(work, { recursive: true }).map(String).find((f) => path.basename(f) === name);
      return found && fs.readFileSync(path.join(work, found));
    };
    await cmd("expc \"check.hex\"", 3000);
    check(/^:..8000/.test(String(written("check.hex") ?? "")), "the program exports as Intel HEX");
    await cmd("expc \"check.bin\" -f bin", 3000);
    check(!written("check.bin"), "a RAM program does not export as a ROM image");

    // --- The other template: the program is the ROM
    await cmd(`newp rc2014 romcheck rom -p "${projects}"`, 5000);
    await cmd(`open "${path.join(projects, "romcheck")}"`, 6000);
    await cmd("show-serial-terminal", 1500);
    await cmd("run", 5000);
    check(await ideText(/Hello from your own ROM!/), "a program for 0000h runs as the ROM");
    check(/Your Program/.test(await romName()), "the strip says so");
    await emu.bringToFront();
    await emu.keyboard.type("U");
    check(await until(async () => (await led(6)) > 0.9 && (await led(7)) < 0.1 && (await led(0)) > 0.9), "the typed character is on the LEDs");
    await shot(emu, "rom-program");
    await ide.bringToFront();
    await cmd("expc \"rom.bin\" -f bin -bank 3", 3000);
    const chip = written("rom.bin");
    check(chip?.length === 0x10000 && chip[0] === 0xff && chip[0x6000] === 0x31, "it exports as a 64K chip, in the bank asked for");

    // --- Without the module
    await menu("rc2014_digital_io");
    check(await until(async () => !(await emu.getByTestId("rc2014-digital-io").isVisible())), "the module's row goes with it");
    await menu("rc2014_digital_io");

    // --- The Pro: its page register, its clock and the SIO's second port
    check(await menu("machine_rc2014_pro"), "the machine menu has the RC2014 Pro");
    await ide.bringToFront();
    await sleep(3000);
    await cmd("show-serial-terminal", 2000);
    await cmd("em-start", 2500);
    check(await ideText(/Small Computer Monitor - RC2014[\s\S]*\*$/), "the same monitor runs on the Pro's SIO/2");
    const ramLight = () =>
      emu.evaluate(() => Number(document.querySelector('[data-testid="rc2014-light-RAM"] [style*="opacity"]')?.style.opacity ?? -1));
    check((await ramLight()) === 0, "the strip has the RAM light, dark while the ROM is in");
    await emu.bringToFront();
    await emu.keyboard.type("O 83 42\n", { delay: 60 });
    await ide.bringToFront();
    await ide.getByLabel("Serial port").click();
    await ide.getByText("Port B", { exact: true }).last().click();
    check(await ideText(/^B$/), "the Serial Terminal shows port B's own text");
    await shot(ide, "port-b");
    await shot(emu, "pro");
    await menu("rc2014_clock_3686400");
    await sleep(2500);
    await cmd("em-start", 2500);
    check(await until(() => ide.evaluate(() => /57600/.test(document.body.innerText))), "at half the clock the line runs at 57600 baud");

    // --- CP/M from a copy of the designer's card, where the user has fetched it
    const local = path.join(REPO_ROOT, ".local/rc2014");
    if (fs.existsSync(path.join(local, "cards/cpm-sio.img"))) {
      const card = path.join(work, "cpm-sio.img");
      fs.copyFileSync(path.join(local, "cards/cpm-sio.img"), card);
      const open = (file) => app.evaluate(({ dialog }, f) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })), file);
      const type = async (text) => (await emu.bringToFront(), await emu.keyboard.type(text, { delay: 60 }));
      await open(path.join(local, "roms/24886009.BIN"));
      await menu("rc2014_rom_file");
      await sleep(2500);
      // --- A chip Klive knows is listed by its software, so the item is found by its name
      const loader = await app.evaluate(({ Menu }) => {
        const banks = Menu.getApplicationMenu().getMenuItemById("rc2014_rom_bank").submenu.items;
        return banks.find((i) => /CP\/M/.test(i.label))?.id;
      });
      await menu(loader);
      await menu("rc2014_clock_7372800");
      await ide.bringToFront();
      await ide.getByLabel("Serial port").click();
      await ide.getByText("Port A", { exact: true }).last().click();
      await open(card);
      await cmd("em-stop", 1500);
      check(await menu("rc2014_cf_select"), "the Pro takes a card image");
      await cmd("em-start", 2500);
      check(await ideText(/Press \[SPACE\]/), "the CP/M loader is in the ROM");
      await type(" ");
      await sleep(500);
      await type("X");
      await sleep(500);
      await type("Y");
      check(await ideText(/A>$/), "CP/M starts from the card");
      await type("DIR C:\n");
      check(await ideText(/PIP {6}COM[\s\S]*A>$/), "it lists the card's files");
      await type("C:PIP B:COPY.COM=C:DUMP.COM\n");
      await sleep(4000);
      check(!fs.readFileSync(card).equals(fs.readFileSync(path.join(local, "cards/cpm-sio.img"))), "a file it writes is in the image");
      // --- A file goes into the card from the IDE, while the machine is stopped, and runs in CP/M; one of CP/M's comes out
      const tiny = path.join(work, "tiny.com");
      // --- LD DE,text / LD C,9 / JP 5 (print a string)
      fs.writeFileSync(tiny, Buffer.from("1108010e09c305004b6c697665206f6e2061206361726424", "hex"));
      const add = `disk add "${card}" "${tiny}" -drive B`;
      await cmd(add, 1500);
      check(!cardFiles(card).includes("TINY.COM"), "the card is not changed while the machine runs");
      await cmd("em-stop", 1500);
      await cmd(add, 1500);
      check(cardFiles(card).includes("TINY.COM"), "a file goes into drive B:");
      await cmd(`disk get "${card}" COPY.COM "${path.join(work, "copy.com")}" -drive B`, 1500);
      check(fs.existsSync(path.join(work, "copy.com")) && fs.statSync(path.join(work, "copy.com")).size > 0, "the file CP/M wrote comes out");
      await cmd("em-start", 2500);
      await type(" ");
      await sleep(500);
      await type("X");
      await sleep(500);
      await type("Y");
      await ideText(/A>$/);
      await type("B:TINY\n");
      check(await ideText(/Klive on a card/), "the file the IDE put there runs in CP/M");
      // --- Run under CP/M (milestone g): the program is KLIVE.COM on a drive that is not on the card
      const codeFile = path.join(projects, "romcheck", "code", "code.kz80.asm");
      const kept = fs.readFileSync(codeFile, "utf8");
      const before = fs.readFileSync(card);
      fs.writeFileSync(codeFile, ' .model RC2014\n .org 100h\nStart:\n ld de,Text\n ld c,9\n call 5\n ret\nText: .defm "RUN UNDER CPM$"\n');
      check(await menu("rc2014_run_cpm"), "the Pro can run programs under CP/M");
      await ide.bringToFront();
      await cmd("run", 8000);
      check(await ideText(/P:KLIVE\s+RUN UNDER CPM\s+A>\s*$/), "Run starts the program under CP/M, and it returns to the prompt");
      check(fs.readFileSync(card).equals(before), "and the card is as it was");
      await cmd("bp-set $0100", 1000);
      await cmd("debug", 9000);
      check(await until(() => ide.evaluate(() => /Paused/i.test(document.body.innerText)), 15000), "Debug stops at a breakpoint in it");
      await cmd("bp-ea", 500);
      await cmd("em-stop", 1500);
      fs.writeFileSync(codeFile, kept);
      await menu("rc2014_run_monitor");
      await cmd("em-start", 2500);
      await type(" ");
      await sleep(500);
      await type("X");
      await sleep(500);
      await type("Y");
      await ideText(/A>$/);
      await type("B:TINY\n");
      await ideText(/Klive on a card/);
      await shot(emu, "cpm");
      await shot(ide, "cpm-ide");
      // --- The panels
      await ide.bringToFront();
      check(/68B50|SIO\/2/.test(await panel("RC2014 Serial")), "the Serial panel names the chip");
      const [serial, memory] = [await panel("RC2014 Serial"), await panel("RC2014 Memory")];
      check(/WR4 C4 \/64, parity N, stop 1/.test(serial) && /BAUD 115200/.test(serial), `the Serial panel has the registers in words (${serial})`);
      check(/0000 L/.test(memory) && /8000 H/.test(memory) && /STAT 50 DSC RDY/.test(memory), `the Memory panel has the map and the card (${memory})`);
      await shot(ide, "panels");
    } else {
      console.log("skip CP/M: no card image (npm run rc2014-roms:fetch)");
    }

    // --- The Zed Pro: nothing runs without the user's RomWBW, and Klive says where to get it
    check(await menu("machine_rc2014_zedpro"), "the machine menu has the RC2014 Zed Pro");
    await sleep(3000);
    check(/RomWBW/.test(await emu.evaluate(() => document.body.innerText)), "without a ROM the Zed Pro says what it needs");
    await shot(emu, "zed-empty");
    const romwbw = path.join(REPO_ROOT, ".local/rc2014/romwbw/RCZ80_std.rom");
    if (fs.existsSync(romwbw)) {
      await app.evaluate(({ dialog }, f) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })), romwbw);
      await menu("rc2014_rom_file");
      await ide.bringToFront();
      await sleep(2500);
      await cmd("show-serial-terminal", 2000);
      await cmd("em-start", 4000);
      check(await ideText(/Boot \[H=Help\]: $/), "RomWBW starts and shows its menu");
      check(!/Download RomWBW/.test(await emu.evaluate(() => document.body.innerText)), "the message is gone");
      const memory = await panel("RC2014 Memory");
      check(/PG0 [0-9A-F]{2} PG1/.test(memory) && /C000 M31/.test(memory), `the Memory panel has the four windows (${memory})`);
      await shot(emu, "zed");
      await shot(ide, "zed-ide");

      // --- The Zed II: a 16C550, the clock and the sound module, the flash chip into a file, and a slice of a RomWBW card
      check(await menu("machine_rc2014_zed2"), "the machine menu has the RC2014 Zed II");
      await sleep(3000);
      await menu("rc2014_rom_file");
      await menu("rc2014_rtc");
      await menu("rc2014_sound_rev5");
      await sleep(2000);
      const saved = path.join(work, "saved.rom");
      const card = path.join(work, "romwbw.img");
      fs.copyFileSync(path.join(REPO_ROOT, ".local/rc2014/romwbw/hd1k_combo.img"), card);
      const hello = path.join(work, "hello.com");
      // --- LD DE,text / LD C,9 / JP 5 (print a string)
      fs.writeFileSync(hello, Buffer.from("1108010e09c305004b6c697665206f6e206120736c69636524", "hex"));
      await ide.bringToFront();
      await cmd("em-stop", 1500);
      await app.evaluate(({ dialog }, [f, s]) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: s });
      }, [card, saved]);
      check(await menu("rc2014_cf_select"), "the Zed II takes a RomWBW card");
      await ide.bringToFront();
      await cmd(`disk add "${card}" "${hello}" -slice 1`, 2000);
      await cmd("show-serial-terminal", 2000);
      await cmd("em-start", 4000);
      check(await ideText(/UART0: IO=0x80 16550C[\s\S]*Boot \[H=Help\]: $/), "RomWBW finds the 16C550");
      check(await ideText(/DSRTC: MODE=STD IO=0xC0 \w{3} 20\d\d-/), "and the clock module, with a date");
      const uart = await panel("RC2014 Serial");
      check(/CHIP 16C550/.test(uart) && /LCR 03/.test(uart) && /BAUD 115200/.test(uart), `the Serial panel has the 16C550 in words (${uart})`);
      await shot(ide, "zed2-ide");
      await menu("rc2014_rom_save");
      check(await until(() => fs.existsSync(saved) && fs.readFileSync(saved).equals(fs.readFileSync(romwbw))), "the ROM chip is saved as it is");
      await emu.bringToFront();
      await emu.keyboard.type("C\n", { delay: 60 });
      await ideText(/B>$/);
      await emu.keyboard.type("D:HELLO\n", { delay: 60 });
      check(await ideText(/Klive on a slice/), "the file the IDE put on slice 1 runs in CP/M");
      // --- RomWBW's own player looks for the sound module; its tunes are in user area 3
      await emu.keyboard.type("C:\nB:PIP C:ATTACK.PT3=C:ATTACK.PT3[G3]\n", { delay: 60 });
      await sleep(3000);
      await emu.keyboard.type("TUNE ATTACK.PT3\n", { delay: 60 });
      check(await ideText(/Sound Module[\s\S]*Playing/), "RomWBW's player finds the sound module and plays");
      await shot(emu, "zed2");
      await ide.bringToFront();
      await cmd("em-stop", 1500);
    } else {
      console.log("skip RomWBW: no ROM (npm run rc2014-roms:fetch)");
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
  console.log("\nAll RC2014 IDE checks passed.");
})();
