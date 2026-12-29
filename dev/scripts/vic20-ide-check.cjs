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
 *
 *   npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
 *   node dev/scripts/vic20-ide-check.cjs
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { launchKlive } = require("./doc-shots/harness.cjs");
const { menu } = require("./doc-shots/guides-helpers.cjs");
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
  for (const [modelId, ram, free] of CASES) {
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
      }
    } catch (e) {
      check(false, `${name}: ${e.message}`);
    } finally {
      await klive.close?.();
      await klive.app?.close?.().catch(() => undefined);
    }
  }
  if (failures.length) {
    console.log(`\n${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll checks passed");
})();
