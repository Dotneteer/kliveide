import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { join } from "node:path";

import { TAP_PLATFORM_VIC20, writeTap } from "../../src/emu/machines/commodore/TapFile";
import { createVic20Session } from "../../test/harness/vic20/session";
import { connectMonitor, EXIT, KEYBOARD_FEED, MEMORY_GET, sleep, startXvic, XVIC } from "./vic20-oracle-monitor";
import { ORACLE_OUT } from "./vic20-picture-oracle";

/*
 * Tapes exchanged with the oracle (`dev/plans/commodore/VIC20.md` step 9i), each recorded by one machine's KERNAL and
 * loaded by the other's from the pulses: a SAVE on Klive plays on xvic (its tape traps off), and a SAVE on xvic plays on Klive.
 * The program is `10 POKE 37135,42`: the debug cartridge's exit, so xvic ends with code 42 when the tape loaded and ran.
 * Local only (VICE is run, its code is not read).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-tape-oracle.ts
 *   The tapes and logs stay in `.local/vic20-oracle/`.
 */

const PROGRAM = "10 POKE37135,42";
const EXIT_CODE = 42;
const TEXT_MONITOR_PORT = 16510;
/** The unexpanded VIC-20's screen, and READY. in its codes */
const SCREEN = 0x1e00;
const READY = "\x12\x05\x01\x04\x19.";
const OPTIONS = ["-default", "-memory", "none", "-sounddev", "dummy", "-warp", "+virtualdev1"];

function saveOnKlive(model: "pal" | "ntsc"): Uint8Array {
  const s = createVic20Session(model).bootToBasic();
  s.typeText(`${PROGRAM}\n`).runFrames(10);
  s.recordTape().command('SAVE"ORACLE"');
  return writeTap(s.recording(), { platform: TAP_PLATFORM_VIC20, video: model === "pal" ? 0 : 1 });
}

/** Whether xvic loads and runs the tape */
function loadsOnXvic(model: "pal" | "ntsc", file: string): boolean {
  const args = [...OPTIONS, `-${model}`, "-debugcart", "-limitcycles", "90000000", "-autostart", file];
  const log = `${file}.log`;
  const all = process.platform === "darwin" ? ["-q", log, XVIC, ...args] : ["-q", "-e", "-c", [XVIC, ...args].join(" "), log];
  const env = { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" };
  return spawnSync("script", all, { env, timeout: 600_000, stdio: "ignore" }).status === EXIT_CODE;
}

/** One command to xvic's text monitor, which has the tape's keys (the binary one has not) */
async function textMonitor(command: string): Promise<void> {
  const socket = await new Promise<Socket>((resolve, reject) => {
    const s = connect(TEXT_MONITOR_PORT, "127.0.0.1", () => resolve(s));
    s.on("error", reject);
  });
  socket.resume();
  socket.write(`${command}\n`);
  await sleep(500);
  socket.write("x\n");
  await sleep(300);
  socket.destroy();
}

async function saveOnXvic(model: "pal" | "ntsc", file: string): Promise<Uint8Array> {
  // --- A blank tape: xvic attaches one with a few pulses on it, not an empty file
  writeFileSync(file, writeTap(new Uint8Array(4).fill(0x30), { platform: TAP_PLATFORM_VIC20, video: model === "pal" ? 0 : 1 }));
  const options = [...OPTIONS, `-${model}`, "-1", file, "-remotemonitor", "-remotemonitoraddress", `ip4://127.0.0.1:${TEXT_MONITOR_PORT}`];
  const xvic = startXvic(options, `tape-save-${model}`);
  try {
    const monitor = await connectMonitor();
    const type = async (text: string) => {
      await monitor.send(KEYBOARD_FEED, [text.length, ...Buffer.from(text, "latin1")]);
      await monitor.send(EXIT);
    };
    await monitor.send(EXIT);
    await sleep(1500); // --- READY
    await type(`${PROGRAM}\r`);
    await sleep(500);
    await textMonitor("tapectrl 4");
    await type('SAVE"ORACLE"\r');
    for (let i = 0; ; i++) {
      if (i > 600) throw new Error("the SAVE did not end");
      await sleep(100);
      const answer = await monitor.send(MEMORY_GET, [0, SCREEN & 0xff, SCREEN >> 8, 0xff, 0x1f, 0, 0, 0]);
      await monitor.send(EXIT);
      // --- The second READY: the first is the power-on's
      if (answer.subarray(2).toString("latin1").split(READY).length === 3) break;
    }
    await textMonitor("tapectrl 0");
    await monitor.quit();
    await sleep(1000);
  } finally {
    xvic.kill();
  }
  return new Uint8Array(readFileSync(file));
}

/** Whether Klive loads and runs the tape */
function loadsOnKlive(model: "pal" | "ntsc", tap: Uint8Array): boolean {
  const s = createVic20Session(model).bootToBasic();
  s.x.vic20SetDebugCart(1);
  s.insertTap(tap).command("LOAD").typeText("RUN\n").runFrames(20);
  return (s.x.vic20GetDebugExit() & 0xff) === EXIT_CODE;
}

async function main(): Promise<void> {
  if (!existsSync(XVIC)) throw new Error(`No xvic at ${XVIC}: set XVIC to an installed VICE 3.9 xvic.`);
  mkdirSync(ORACLE_OUT, { recursive: true });
  let failed = 0;
  const say = (ok: boolean, what: string) => {
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  };
  for (const model of ["pal", "ntsc"] as const) {
    const klive = join(ORACLE_OUT, `tape-klive-${model}.tap`);
    writeFileSync(klive, saveOnKlive(model));
    say(loadsOnXvic(model, klive), `${model}: saved on Klive, loaded and run on xvic`);
    const xvic = join(ORACLE_OUT, `tape-xvic-${model}.tap`);
    rmSync(xvic, { force: true });
    say(loadsOnKlive(model, await saveOnXvic(model, xvic)), `${model}: saved on xvic, loaded and run on Klive`);
  }
  process.exit(failed ? 1 : 0);
}

void main();
