/**
 * The VIC-20 in the running IDE (`dev/plans/commodore/VIC20.md`, step 9d).
 *
 * Launches Klive under Playwright's Electron driver (the doc-shots harness) on a VIC-20, once per model and RAM
 * expansion: boots it, types a BASIC program on the host's keyboard and runs it. The program makes the border and the
 * screen black, which the canvas shows only when every key of it arrived and it ran; the picture, with the bytes free
 * and what the program prints, goes to `VIC20_SHOTS` (default `.local/vic20-ide-check/`), to be checked by eye. Exits 1
 * on failure. The first machine then plays its low and high voices (step 9f), which the IDE's Audio Mixer must show,
 * and has each device of its control port (step 9g) colour the border: the arrow keys play the joystick, the pointer
 * holds the light pen and the captured mouse turns the paddles.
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
