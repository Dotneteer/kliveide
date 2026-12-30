/**
 * The VIC-20 in the running IDE (`dev/plans/commodore/VIC20.md`, step 9d).
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness) on a VIC-20, once per model and RAM
 * expansion: boots it, types a BASIC program on the host's keyboard and runs it. The program makes the border and the
 * screen black, which the canvas shows only when every key of it arrived and it ran; the picture, with the bytes free
 * and what the program prints, goes to `VIC20_SHOTS` (default `.local/vic20-ide-check/`), to be checked by eye. Exits 1
 * on failure. The first machine then plays its low and high voices (step 9f), which the IDE's Audio Mixer must show,
 * and has each device of its control port (step 9g) colour the border: the arrow keys play the joystick, the pointer
 * holds the light pen and the captured mouse turns the paddles. Then a program is SAVEd to a blank tape and loaded back from
 * the .tap that wrote, a cartridge starts itself and is removed (step 9i), and 8K of RAM is fitted in Settings.
 * That machine is then debugged: a KERNAL breakpoint, a step over and back, a drive 8 breakpoint, and a state file loaded into
 * an unexpanded machine (step 9j).
 * Last, projects (step 9k): a new project's template runs, and in each RAM configuration a project's Debug stops at a
 * source breakpoint; Run from Disk and Run as Cartridge do too; File › Open File fits the RAM a .prg needs.
 * And the panels (step 9l): a program clicked in on the virtual keyboard runs and is listed by the BASIC Listing view, the
 * VIC and VIA panels show the machine, the Memory view its partitions, `dis` the KERNAL's names.
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   node dev/scripts/vic20-ide-check.cjs [projects|panels]            # only step 9k's, or 9l's
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { activity, menu, sections, sectionLocator } = require("./doc-shots/guides-helpers.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const SHOTS = process.env.VIC20_SHOTS ?? path.join(REPO_ROOT, ".local/vic20-ide-check");

/** [model, RAM blocks (`VIC20_RAM_*`), bytes free] */
const CASES = [
  ["vic20-pal", 0, 3583],
  ["vic20-pal", 2, 11775],
  ["vic20-ntsc", 0, 3583],
  ["vic20-ntsc", 2, 11775]
];

/** The program, as host key presses: the VIC-20's keyboard by position ([Shift+]code) */
const KEYS = [
  ..."1,0,Space,P,R,I,N,T,Shift+2,K,L,I,V,E,Shift+2,Enter".split(","),
  ..."2,0,Space,P,O,K,E,Space,3,6,8,7,9,Comma,8,Enter".split(","),
  ..."R,U,N,Enter".split(",")
];
/** Volume 15, then the low and the high voice */
const SOUND_KEYS = ["15", "200", "225"].flatMap((value, i) => [
  ..."P,O,K,E,3,6,8,7".split(","), ["8", "4", "6"][i], "Comma", ...value, "Enter"
]);
/** Line 1, which colours the border from the port, for ever; Escape is RUN/STOP */
const portKeys = (address, ...rest) => [
  ..."1,Space,P,O,K,E,3,6,8,7,9,Comma,P,E,E,K,Shift+8".split(","), ...String(address), "Shift+9", ...rest, "Enter",
  ..."2,Space,G,O,T,O,1,Enter,R,U,N,Enter".split(",")
];
const codeOf = (key) => (/^[A-Z]$/.test(key) ? `Key${key}` : /^\d$/.test(key) ? `Digit${key}` : key);

/** Step 9k: [preset, RAM blocks, where BASIC starts], every preset of Settings › Machine */
const RAM_CASES = [
  ["none", 0, 0x1001],
  ["3k", 1, 0x0401],
  ["8k", 2, 0x1201],
  ["16k", 6, 0x1201],
  ["24k", 14, 0x1201],
  ["all", 31, 0x1201]
];
const hex = (n) => `$${n.toString(16).padStart(4, "0")}`;
/** Blackens the border and stays; the breakpoint is on line 6 */
const debugProgram = (start) => [
  "    .model VIC20", // 1
  `    .org ${hex(start)}`, // 2
  "    .basicstart", // 3
  "Start:", // 4
  "    lda #8", // 5
  "    sta $900f", // 6
  "Loop:", // 7
  "    jmp Loop", // 8
  ""
];
const cartridgeProgram = [
  "    .model VIC20", // 1
  "    .org $a000", // 2
  "    .defw Start, Start", // 3
  "    .defb $41, $30, $c3, $c2, $cd", // 4
  "Start:", // 5
  "    lda #8", // 6
  "    sta $900f", // 7
  "Loop:", // 8
  "    jmp Loop", // 9
  ""
];

/** The colour of the emulator screen's top left pixel */
const cornerColour = (emu) =>
  emu.evaluate(() => {
    const canvas = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return [...canvas.getContext("2d").getImageData(4, 4, 1, 1).data].slice(0, 3).join(",");
  });

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const failures = [];
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failures.push(what);
  };
  for (const [modelId, ram, free] of process.argv[2] ? [] : CASES) {
    const name = `${modelId}-${ram ? "8k" : "unexpanded"}`;
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "vic20-ide-"));
    const klive = await launchKlive({
      home: path.join(work, "home"),
      userHome: path.join(work, "user"),
      globalSettings: { emuOptions: { mouseCapture: true } },
      sessionSettings: { machineId: "vic20", modelId, config: ram ? { vic20Ram: ram } : {} }
    });
    const { cmd, sleep } = klive;
    try {
      await cmd("em-start", 2000);
      await sleep(4000);
      const emu = await klive.emu({ width: 900, height: 800 });
      await emu.locator("canvas").first().click({ force: true });
      await emu.screenshot({ path: path.join(SHOTS, `${name}-ready.png`) });
      const border = await cornerColour(emu);
      check(border !== "0,0,0", `${name}: the border at READY is not black (${border})`);
      const type = async (keys) => {
        for (const key of keys) {
          const shifted = key.startsWith("Shift+");
          const code = codeOf(shifted ? key.slice(6) : key);
          if (shifted) await emu.keyboard.down("ShiftLeft");
          await emu.keyboard.down(code);
          await sleep(90);
          await emu.keyboard.up(code);
          if (shifted) await emu.keyboard.up("ShiftLeft");
          await sleep(90);
        }
      };
      await type(KEYS);
      await sleep(800);
      const file = path.join(SHOTS, `${name}.png`);
      await emu.screenshot({ path: file });
      console.log(`     picture: ${file} (it must say ${free} BYTES FREE, then KLIVE after RUN)`);
      check((await cornerColour(emu)) === "0,0,0", `${name}: the typed program ran (black border)`);
      if (modelId === CASES[0][0] && ram === CASES[0][1]) {
        await cmd("show-audio-mixer", 3000);
        await emu.locator("canvas").first().click({ force: true });
        await type(SOUND_KEYS);
        await sleep(1500);
        const strips = await klive.ide.evaluate(() =>
          [...document.querySelectorAll('[data-testid^="audio-mixer-strip-"]')].map((el) => [
            el.getAttribute("data-testid").slice("audio-mixer-strip-".length), el.textContent.replace(/\s+/g, " ")
          ])
        );
        strips.forEach(([id, text]) => console.log(`     mixer: ${id}: ${text}`));
        check(strips.map(([id]) => id).join(",") === "low,middle,high,noise", `${name}: the Audio Mixer lists the VIC's four voices`);
        const heard = strips.filter(([, text]) => !text.includes("−∞")).map(([id]) => id).join(",");
        check(heard === "low,high", `${name}: only the low and the high voice sound (${heard})`);
        const mixer = path.join(SHOTS, `${name}-mixer.png`);
        await klive.ide.screenshot({ path: mixer });
        console.log(`     picture: ${mixer} (the low and the high voice must show a level, the others none)`);

        const canvas = await emu.locator("canvas").first().boundingBox();
        const at = (x, y) => emu.mouse.move(canvas.x + canvas.width * x, canvas.y + canvas.height * y);
        const border = async (wait = 400) => {
          await sleep(wait);
          return cornerColour(emu);
        };
        // --- The joystick: bit 2 of VIA1's port A is up, so the border is purple, and black while it is held
        await type(portKeys(37137, ..."A,N,D,4".split(",")));
        const released = await border();
        await emu.keyboard.down("ArrowUp");
        const up = await border();
        await emu.keyboard.up("ArrowUp");
        check(released !== "0,0,0" && up === "0,0,0" && (await border()) === released, `${name}: the arrow keys play the joystick (${released}; ${up})`);

        // --- The light pen: the border is the line / 32
        await menu(klive, "vic20_port_device_lightpen");
        await type(["Escape", ...portKeys(36871, ..."Slash,1,6".split(","))]);
        await at(0.5, 0.05);
        const top = await border();
        await at(0.5, 0.5);
        const middle = await border();
        await at(0.5, 0.05);
        check(top !== middle && (await border()) === top, `${name}: the light pen follows the pointer (${top}; ${middle})`);

        // --- The paddles: the border is POT X / 32
        // --- The emulator window in front: only a focused one may capture the mouse
        await menu(klive, "vic20_port_device_paddles", { emu: true });
        await type(["Escape", ...portKeys(36872, ..."Slash,3,2".split(","))]);
        const centred = await border();
        await emu.keyboard.press("Control+KeyM");
        await sleep(500);
        const captured = await emu.evaluate(() => !!document.pointerLockElement);
        for (let i = 1; i <= 12; i++) await at(0.5 + i * 0.03, 0.5);
        const turned = await border();
        check(captured && turned !== centred, `${name}: the captured mouse turns the paddles (captured ${captured}; ${centred}; ${turned})`);
        await emu.screenshot({ path: path.join(SHOTS, `${name}-paddles.png`) });
        await emu.keyboard.press("Control+KeyM");
        await type(["Escape"]);

        // --- The Datasette (step 9i): RECORD, SAVE, and the file it writes loaded back; the program blackens the border
        const cards = () =>
          emu.evaluate(() =>
            [...document.querySelectorAll('[class*="_mediaCard_"]')].map((card) => ({
              text: card.innerText.replace(/\s+/g, " "),
              led: !!card.querySelector('[class*="_ledOn_"]')
            }))
          );
        const until = async (done, tries = 80) => {
          for (let i = 0; i < tries; i++) {
            if (await done()) return true;
            await sleep(250);
          }
          return false;
        };
        const choose = (file) =>
          klive.app.evaluate(({ dialog }, chosen) => {
            globalThis.__vic20Errors ??= [];
            dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
            // --- Eject asks first when a file is in the deck: Yes
            dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
            dialog.showErrorBox = (_title, content) => void globalThis.__vic20Errors.push(content);
          }, file);
        const idle = await cards();
        check(
          idle.length === 3 && /\(no tape\)/.test(idle[0].text) && /\(no cartridge\)/.test(idle[2].text),
          `${name}: the media strip has the Datasette, drive 8 and the cartridge port (${JSON.stringify(idle.map((c) => c.text))})`
        );
        await type([..."N,E,W,Enter".split(","), ..."1,Space,P,O,K,E,3,6,8,7,9,Comma,8,Enter".split(",")]);
        await menu(klive, "vic20_record_tape", { emu: true });
        await sleep(1000);
        await type("S,A,V,E,Shift+2,T,Shift+2,Enter".split(","));
        const tapFile = () => {
          const found = fs.readdirSync(work, { recursive: true }).find((f) => path.basename(String(f)) === "t.tap");
          return found && path.join(work, String(found));
        };
        // --- The motor stops after the header and after the data: the whole tape has some 20 000 pulses
        const whole = await until(async () => !!tapFile() && fs.statSync(tapFile()).size > 35_000 && !(await cards())[0].led);
        const tape = whole ? fs.readFileSync(tapFile()) : Buffer.alloc(20);
        check(tape.subarray(0, 12).toString("latin1") === "C64-TAPE-RAW" && tape[13] === 1, `${name}: SAVE writes t.tap, a VIC-20's (${tape.length} bytes)`);
        await menu(klive, "eject_tape", { emu: true });
        await type("N,E,W,Enter".split(","));
        check((await border()) !== "0,0,0", `${name}: the border before loading the tape is not black`);
        await choose(tapFile());
        await menu(klive, "select_tape_file", { emu: true });
        await sleep(1000);
        await menu(klive, "load_tape_program", { emu: true });
        check(await until(async () => (await cornerColour(emu)) === "0,0,0"), `${name}: Load and Run loads the tape, and its program runs`);
        await emu.screenshot({ path: path.join(SHOTS, `${name}-tape.png`) });

        // --- The cartridge (step 9i): an autostart ROM blackens the border; Remove boots BASIC
        const rom = Buffer.alloc(0x2000, 0xff);
        Buffer.from([0x09, 0xa0, 0x09, 0xa0, 0x41, 0x30, 0xc3, 0xc2, 0xcd, 0xa9, 0x08, 0x8d, 0x0f, 0x90, 0x4c, 0x0e, 0xa0]).copy(rom);
        const cartFile = path.join(work, "check-a000.bin");
        fs.writeFileSync(cartFile, rom);
        await menu(klive, "eject_tape", { emu: true });
        await choose(tapFile());
        await menu(klive, "vic20_cart_insert", { emu: true });
        await sleep(1500);
        const refused = await klive.app.evaluate(() => globalThis.__vic20Errors);
        check(refused.length === 1 && /t\.tap/.test(refused[0]), `${name}: a tape is refused as a cartridge (${JSON.stringify(refused)})`);
        await choose(cartFile);
        await menu(klive, "vic20_cart_insert", { emu: true });
        await sleep(4000);
        check(
          /check-a000\.bin/.test((await cards())[2].text) && (await cornerColour(emu)) === "0,0,0",
          `${name}: the cartridge starts itself (${(await cards())[2].text})`
        );
        await emu.screenshot({ path: path.join(SHOTS, `${name}-cartridge.png`) });
        await menu(klive, "vic20_cart_remove", { emu: true });
        await sleep(4000);
        check(
          /\(no cartridge\)/.test((await cards())[2].text) && (await cornerColour(emu)) !== "0,0,0",
          `${name}: without the cartridge BASIC starts`
        );

        // --- Settings › Machine › RAM expansion restarts the machine with the memory
        await menu(klive, "configure_machine", { emu: true, wait: 1500 });
        await emu.getByTestId("settings-select-vic20Ram").click();
        await emu.getByRole("option", { name: "8K", exact: true }).click();
        await sleep(1500);
        const settings = path.join(SHOTS, `${name}-settings.png`);
        await emu.screenshot({ path: settings });
        await emu.keyboard.press("Escape");
        // --- As after any change of the machine's configuration, it waits to be started
        await cmd("em-start", 5000);
        const ram8 = path.join(SHOTS, `${name}-ram8k.png`);
        await emu.screenshot({ path: ram8 });
        console.log(`     pictures: ${settings} (RAM expansion: 8K), ${ram8} (11775 BYTES FREE)`);

        // --- The debugger (step 9j) on the machine with 8K: a breakpoint in the KERNAL's interrupt handler, a step, the
        // --- execution history, and a step back
        const pausedAt = async () => {
          let pc;
          await until(async () => (pc = /Paused \(PC: \$([0-9A-F]{4})\)/i.exec(await emu.evaluate(() => document.body.innerText))?.[1]), 40);
          return pc?.toUpperCase();
        };
        await cmd("em-pause", 1000);
        await cmd("bp-set $eabf", 800);
        await cmd("em-debug", 1500);
        const stopped = await pausedAt();
        await cmd("em-sto", 1500);
        const stepped = await pausedAt();
        check(stopped === "EABF" && stepped === "EAC2", `${name}: a breakpoint in the KERNAL stops, Step Over goes past the JSR (${stopped}, ${stepped})`);
        await cmd("show-history", 2500);
        const history = await klive.ide.evaluate(() => document.body.innerText);
        check(/jsr\s+UDTIM/i.test(history), `${name}: the Execution History names the handler's KERNAL call, jsr UDTIM`);
        // --- "KERNAL :EABF" is wider than a banked machine's label: it must end before the bytes begin
        const overlap = await klive.ide.evaluate(() => {
          const address = [...document.querySelectorAll('[class*="ExecutionHistoryPanel-module"][class*="address"], [class*="_address_"]')]
            .find((el) => el.textContent.includes("KERNAL"));
          const range = document.createRange();
          if (!address?.nextElementSibling) return undefined;
          range.selectNodeContents(address);
          return range.getBoundingClientRect().right - address.nextElementSibling.getBoundingClientRect().left;
        });
        check(overlap <= 0, `${name}: the history's addresses end before their bytes (${overlap})`);
        await cmd("step-back", 2000);
        const back = path.join(SHOTS, `${name}-step-back.png`);
        await klive.ide.screenshot({ path: back });
        console.log(`     picture: ${back} (the history, one step back)`);
        await cmd("history-present", 1500);
        await cmd("hide-history", 1000);
        await cmd("bp-ea", 800);
        await cmd("bp-set drive8:$ec2d", 800);
        await cmd("em-debug", 1500);
        check(!!(await pausedAt()), `${name}: a drive8: breakpoint stops the machine`);
        await cmd("bp-ea", 800);
        await cmd("em-debug", 1500);

        // --- A state file: the RAM expansion is part of it, so an unexpanded machine gets its 8K back
        const state = path.join(work, "ram8k.kls");
        await cmd(`state-save "${state}"`, 3000);
        check(fs.existsSync(state) && fs.statSync(state).size > 0, `${name}: state-save writes a .kls`);
        const ramRow = async (choice) => {
          await menu(klive, "configure_machine", { emu: true, wait: 1500 });
          const row = emu.getByTestId("settings-select-vic20Ram");
          if (choice) {
            await row.click();
            await emu.getByRole("option", { name: choice, exact: true }).click();
            await sleep(1500);
          }
          const text = await row.innerText();
          await emu.keyboard.press("Escape");
          return text.trim();
        };
        const unexpanded = await ramRow("None");
        await cmd("em-start", 5000);
        await cmd(`state-load "${state}" -r -y`, 5000);
        const restored = await ramRow();
        check(!/8K/.test(unexpanded) && restored === "8K", `${name}: loading the state fits its RAM again (${unexpanded}, ${restored})`);
        const loaded = path.join(SHOTS, `${name}-state-loaded.png`);
        await emu.screenshot({ path: loaded });
        console.log(`     picture: ${loaded} (11775 BYTES FREE again)`);
      }
    } catch (e) {
      check(false, `${name}: ${e.message}`);
    } finally {
      await klive.close?.();
      await klive.app?.close?.().catch(() => undefined);
    }
  }
  if (process.argv[2] !== "panels") await checkProjects(check);
  if (process.argv[2] !== "projects") await checkPanels(check);
  if (failures.length) {
    console.log(`\n${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll checks passed");
})();

/** Step 9k: projects in every RAM configuration, Run from disk and as a cartridge, and opening files */
async function checkProjects(check) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vic20-ide-"));
  const klive = await launchKlive({
    home: path.join(work, "home"),
    userHome: path.join(work, "user"),
    sessionSettings: { machineId: "vic20", modelId: "vic20-pal", config: {} }
  });
  const { app, ide, cmd, sleep } = klive;
  try {
    const emu = await klive.emu({ width: 900, height: 800 });
    const emuText = () => emu.evaluate(() => document.body.innerText);
    const ideText = () => ide.evaluate(() => document.body.innerText);
    const until = async (get, tries = 120) => {
      let value;
      for (let i = 0; i < tries && !(value = await get()); i++) await sleep(250);
      return value;
    };
    const pausedAt = () => until(async () => /Paused \(PC: \$([0-9A-F]{4})\)/i.exec(await emuText())?.[1]);
    const black = () => until(async () => (await cornerColour(emu)) === "0,0,0");
    const executionLine = (expected) =>
      until(() =>
        ide.evaluate((wanted) => {
          const deco = document.querySelector('[class*="activeBreakpointLine"]');
          if (!deco) return false;
          const top = deco.getBoundingClientRect().top;
          const row = [...document.querySelectorAll(".monaco-editor .view-line")].find((l) => Math.abs(l.getBoundingClientRect().top - top) < 2);
          return row?.textContent.replace(/\u00a0/g, " ") === wanted;
        }, expected), 40);
    const cards = () =>
      emu.evaluate(() => [...document.querySelectorAll('[class*="_mediaCard_"]')].map((card) => card.innerText.replace(/\s+/g, " ")));
    const shot = async (page, name) => {
      const file = path.join(SHOTS, `project-${name}.png`);
      await page.screenshot({ path: file });
      console.log(`     picture: ${file}`);
    };
    const projects = path.join(work, "projects");
    fs.mkdirSync(projects, { recursive: true });
    const newProject = async (name, source, config) => {
      await cmd(`newp vic20 ${name} -p "${projects}"`, 4000);
      const folder = path.join(projects, name);
      if (source) fs.writeFileSync(path.join(folder, "code", "code.k6502.asm"), source.join("\n"));
      if (config) {
        const file = path.join(folder, "klive.project");
        fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), config }, null, 2));
      }
      await cmd(`open "${folder}"`, 8000);
      await cmd("nav code/code.k6502.asm", 3000);
      return folder;
    };
    const debugTo = async (line, source, what) => {
      await cmd(`bp-set [code/code.k6502.asm]:${line}`, 1200);
      await cmd("debug", 1000);
      const pc = await pausedAt();
      const shown = await executionLine(source[line - 1]);
      check(!!pc && shown, `${what} stops at the source breakpoint (PC $${pc}, line ${line} ${shown ? "shown" : "not shown"})`);
      await cmd("bp-ea", 800);
      await cmd("em-debug", 1000);
      check(await black(), `${what}: the program then runs on`);
      await cmd("em-stop", 1500);
      return pc;
    };

    await newProject("template");
    await cmd("run", 8000);
    check(!/Paused/i.test(await emuText()), "a new project runs");
    await shot(emu, "template");
    await cmd("em-stop", 1500);

    for (const [preset, blocks, start] of RAM_CASES) {
      const source = debugProgram(start);
      await newProject(`ram${preset}`, source, blocks ? { vic20Ram: blocks } : {});
      // --- 12 bytes of BASIC stub, then LDA #
      const pc = await debugTo(6, source, `RAM ${preset}: Debug`);
      check(parseInt(pc, 16) === start + 14, `RAM ${preset}: at ${hex(start + 14)}`);
    }

    // --- The last project needs 8K or more: an unexpanded machine refuses it and says what would fit
    const outDir = path.join(work, "out");
    const prg8 = path.join(outDir, "eight.prg");
    await cmd(`expc "${prg8}" -f prg`, 3000);
    check(fs.existsSync(prg8) && fs.readFileSync(prg8).readUInt16LE(0) === 0x1201, "expc writes the .prg loading at $1201");
    await newProject("refused", debugProgram(0x1201), {});
    await cmd("run", 3000);
    check(/BASIC starts at \$1001/.test(await ideText()), "Run refuses a program for 8K on an unexpanded VIC-20");
    await shot(ide, "refused");

    // --- Run from Disk and Run as Cartridge, project settings
    const disk = debugProgram(0x1001);
    const folder = await newProject("media", disk, {});
    const projectFile = () => fs.readFileSync(path.join(folder, "klive.project"), "utf8");
    await menu(klive, "vic20_run_from_disk");
    await sleep(1500);
    check(/"vic20": \{\s*"runFromDisk": true/.test(projectFile()), "Run from Disk is saved with the project");
    await debugTo(6, disk, "Run from Disk: Debug");
    check(/media-run\.d64/.test((await cards()).join()), "drive 8 holds the build's disk");
    fs.writeFileSync(path.join(folder, "code", "code.k6502.asm"), cartridgeProgram.join("\n"));
    await sleep(2000);
    await menu(klive, "vic20_run_as_cartridge");
    await sleep(1500);
    check(/"vic20": \{\s*"runAsCartridge": true\s*\}/.test(projectFile()), "Run as Cartridge replaces it");
    await debugTo(7, cartridgeProgram, "Run as Cartridge: Debug");
    check(/media-run\.crt/.test((await cards()).join()), "the port holds the build's cartridge");
    await shot(emu, "cartridge");

    // --- File › Open File: a .prg for 8K on the unexpanded machine; then one for $A000, a cartridge
    const errors = () => app.evaluate(() => globalThis.__vic20Errors ?? []);
    const openFile = async (file) => {
      await app.evaluate(({ dialog }, chosen) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
        dialog.showErrorBox = (_title, content) => void (globalThis.__vic20Errors ??= []).push(content);
        dialog.showMessageBox = async (window, options) => {
          (globalThis.__vic20Errors ??= []).push((options ?? window)?.message);
          return { response: 0 };
        };
      }, file);
      await menu(klive, "open_file", { emu: true });
    };
    await cmd("em-stop", 1500);
    await menu(klive, "vic20_cart_remove", { emu: true });
    await cmd("em-start", 4000);
    check((await cornerColour(emu)) !== "0,0,0", "the border before opening the .prg is not black");
    await openFile(prg8);
    check(await black(), "Open File runs a .prg for 8K on an unexpanded VIC-20");
    await menu(klive, "configure_machine", { emu: true, wait: 1500 });
    const ram = (await emu.getByTestId("settings-select-vic20Ram").innerText()).trim();
    await emu.keyboard.press("Escape");
    check(ram === "8K", `and fitted its RAM (${ram})`);
    await cmd("em-stop", 1500);
    const cartPrg = path.join(outDir, "cart.prg");
    const code = [0x09, 0xa0, 0x09, 0xa0, 0x41, 0x30, 0xc3, 0xc2, 0xcd, 0xa9, 0x08, 0x8d, 0x0f, 0x90, 0x4c, 0x0e, 0xa0];
    fs.writeFileSync(cartPrg, Buffer.from([0x00, 0xa0, ...code]));
    await openFile(cartPrg);
    check((await until(async () => /cart\.prg/.test((await cards()).join()))) && (await black()), "a .prg for $A000 goes into the cartridge port and starts");
    const shown = await errors();
    check(shown.length === 0, `no error box (${JSON.stringify(shown)})`);
    await shot(emu, "opened-cartridge");
  } catch (e) {
    check(false, `projects: ${e.stack}`);
  } finally {
    await klive.close?.();
    await klive.app?.close?.().catch(() => undefined);
  }
}

/** Step 9l: the virtual keyboard of both cases, and the views of the machine */
async function checkPanels(check) {
  for (const modelId of ["vic20-pal", "vic1001"]) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "vic20-ide-"));
    const klive = await launchKlive({
      home: path.join(work, "home"),
      userHome: path.join(work, "user"),
      globalSettings: { emuViewOptions: { showKeyboard: false }, emuOptions: { keyboardPanelHeight: "330px" } },
      sessionSettings: { machineId: "vic20", modelId, config: {} }
    });
    const { ide, cmd, sleep } = klive;
    const shot = async (target, name) => {
      const file = path.join(SHOTS, `panels-${modelId}-${name}.png`);
      await target.screenshot({ path: file });
      console.log(`     picture: ${file}`);
    };
    const bodyText = async () => (await ide.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    try {
      await cmd("em-start", 5000);
      let emu = await klive.emu({ width: 1100, height: 1000 });
      await emu.locator('button[aria-label="Show/Hide keyboard"]').first().click({ force: true });
      await sleep(1500);
      emu = await klive.emu({ width: 1100, height: 1000 });
      const keys = await emu.locator("[data-cbm-key]").count();
      check(keys === 66, `${modelId}: the keyboard draws 66 keys (${keys})`);
      const click = async (...marks) => {
        for (const mark of marks) {
          const [name, zone = "main"] = mark.split(":");
          const box = await emu.locator(`[data-cbm-key="${name}"] [data-zone="${zone}"]`).first().boundingBox();
          await emu.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await emu.mouse.down();
          await sleep(120);
          await emu.mouse.up();
          await sleep(180);
        }
      };
      // --- 10 ?"HI<heart><C=+Q's graphic>£ and 20 POKE 36879,8; the VIC-1001 has no C= graphic of its own on Q
      await click("N1", "N0", "Slash:shift", "N2:shift", "H", "I", "S:shift", modelId === "vic1001" ? "Q:shift" : "Q:cbm", "Pound", "N2:shift", "Return");
      await click(..."N2,N0,P,O,K,E,N3,N6,N8,N7,N9,Comma,N8,Return".split(","));
      check((await cornerColour(emu)) !== "0,0,0", `${modelId}: the border before RUN is not black`);
      await click("L", "I", "S", "T", "Return", "R", "U", "N", "Return");
      await sleep(600);
      check((await cornerColour(emu)) === "0,0,0", `${modelId}: the program clicked in on the virtual keyboard ran`);
      await click("N3:ctrl", "W");
      await emu.mouse.move(5, 5);
      await sleep(300);
      await shot(emu, "keyboard");
      await shot(emu.locator("svg:has([data-cbm-key])"), "keyboard-only");
      if (modelId !== "vic20-pal") continue;

      await menu(klive, "show_basic");
      await sleep(2500);
      const listing = await bodyText();
      check(/10 PRINT"HI/.test(listing) && /20 POKE36879,8/.test(listing), "the BASIC Listing view lists the program");
      await shot(ide, "listing");

      await cmd("show-memory", 2000);
      const chips = await bodyText();
      check(["RAM", "BASIC", "KERNAL", "CHAR", "COLOR"].every((chip) => chips.includes(chip)), "the Memory view offers the VIC-20's partitions");
      await cmd("em-pause", 1200);
      for (const [i, b] of [0x20, 0xd2, 0xff].entries()) await cmd(`setmem $${(0x1800 + i).toString(16)} ${b}`, 60);
      await cmd("dis $1800 $1802", 1500);
      check(/jsr\s+CHROUT/i.test(await bodyText()), "`dis` names the KERNAL call: jsr CHROUT");

      await activity(klive, "Debug");
      for (const [title, wanted] of [
        ["VIC", [/6561/, /\$1E00/, /\$8000/]],
        ["VIA", [/Timer 1/i, /\bNMI\b/]]
      ]) {
        await sections(ide, [title]);
        const panel = sectionLocator(ide, title);
        const text = (await panel.innerText()).replace(/\s+/g, " ");
        console.log(`     ${title}: ${text}`);
        check(wanted.every((w) => w.test(text)), `the ${title} panel shows the machine`);
        await shot(panel, title.toLowerCase());
        const wide = await panel.evaluate((p) => [p.scrollWidth, p.clientWidth]);
        console.log(`     ${title}: ${wide[0]} px of content in ${wide[1]}`);
      }
      const via = sectionLocator(ide, "VIA");
      await via.locator('[role="group"] button', { hasText: "VIA 2" }).first().click();
      await sleep(800);
      check(/\bIRQ\b/.test(await via.innerText()), "the VIA panel's selector switches to VIA 2 (its /IRQ line)");
      await shot(via, "via2");
    } catch (e) {
      check(false, `${modelId} panels: ${e.stack}`);
    } finally {
      await klive.close?.();
      await klive.app?.close?.().catch(() => undefined);
    }
  }
}
