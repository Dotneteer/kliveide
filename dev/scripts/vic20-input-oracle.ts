import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { join } from "node:path";

import { INPUT_AT, INPUT_CASES, INPUT_COUNT, inputReading, inputRom, type InputReading, XVIC_INPUTS } from "../../test/harness/vic20/vicInput";
import type { VicChip } from "../../test/harness/vic20/vicProbes";
import { ORACLE_OUT } from "./vic20-picture-oracle";

/*
 * The control port on the oracle (`dev/plans/commodore/VIC20.md` step 9g): runs the input test ROM on xvic 3.9 and holds
 * the switches of its simulated joystick through VICE's binary monitor, as its manual describes it (§13). What the ROM read
 * goes to `test/vic20-hw/xvic-references/input.json`, which `test/vic20-hw/input.test.ts` compares Klive with. Local only: it
 * needs an installed xvic and never runs in CI (VICE is run, its code is not read).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-input-oracle.ts
 *   COMPARE=1 leaves input.json alone.
 */

const XVIC = process.env.XVIC ?? "/Applications/vice-arm64-sdl2-3.9/bin/xvic";
const PORT = 16502;
const MEMORY_GET = 0x01, JOYPORT_SET = 0xa2, EXIT = 0xaa, QUIT = 0xbb;
/** The joystick port devices of VICE's manual (§6.7.3) */
const JOYPORT_SIMULATION = 37;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class Monitor {
  private received = Buffer.alloc(0);
  private nextId = 1;
  private readonly waiting = new Map<number, (body: Buffer) => void>();

  constructor(private readonly socket: Socket) {
    socket.on("data", (data) => {
      this.received = Buffer.concat([this.received, data]);
      while (this.received.length >= 12) {
        const length = this.received.readUInt32LE(2);
        if (this.received.length < 12 + length) return;
        const [error, id] = [this.received[7], this.received.readUInt32LE(8)];
        const body = this.received.subarray(12, 12 + length);
        this.received = this.received.subarray(12 + length);
        if (error) throw new Error(`xvic's monitor refused a command: error ${error}`);
        this.waiting.get(id)?.(body);
        this.waiting.delete(id);
      }
    });
  }

  send(command: number, body: number[] = []): Promise<Buffer> {
    const id = this.nextId++;
    const header = Buffer.alloc(11);
    header[0] = header[1] = 2;
    header.writeUInt32LE(body.length, 2);
    header.writeUInt32LE(id, 6);
    header[10] = command;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`xvic's monitor did not answer command ${command}`)), 10_000);
      this.waiting.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      this.socket.write(Buffer.concat([header, Buffer.from(body)]));
    });
  }
}

async function connected(): Promise<Socket> {
  for (let i = 0; i < 50; i++) {
    const socket = await new Promise<Socket | undefined>((resolve) => {
      const s = connect(PORT, "127.0.0.1", () => resolve(s));
      s.on("error", () => resolve(undefined));
    });
    if (socket) return socket;
    await sleep(200);
  }
  throw new Error("xvic's monitor did not start");
}

async function xvicInputs(chip: VicChip): Promise<Map<string, InputReading>> {
  const rom = join(ORACLE_OUT, "input.rom");
  writeFileSync(rom, inputRom());
  const args = [
    "-default", `-${chip}`, "-memory", "none", "-kernal", rom, "-sounddev", "dummy", "-controlport1device", String(JOYPORT_SIMULATION),
    "-binarymonitor", "-binarymonitoraddress", `ip4://127.0.0.1:${PORT}`
  ];
  // --- Under `script`: VICE 3.9's logger crashes when its output is not a terminal
  const log = join(ORACLE_OUT, "input.log");
  const all = process.platform === "darwin" ? ["-q", log, XVIC, ...args] : ["-q", "-c", [XVIC, ...args].join(" "), log];
  const xvic = spawn("script", all, { env: { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" }, stdio: "ignore" });
  const found = new Map<string, InputReading>();
  try {
    const socket = await connected();
    const monitor = new Monitor(socket);
    for (const c of INPUT_CASES.filter((c) => c.chip === chip)) {
      // --- The simulated port takes the lines' levels: a closed switch is a 0
      await monitor.send(JOYPORT_SET, [0, 0, ~c.switches & 0x1f, 0]);
      await monitor.send(EXIT);
      await sleep(400);
      const end = INPUT_AT + INPUT_COUNT - 1;
      const answer = await monitor.send(MEMORY_GET, [0, INPUT_AT, 0, end, 0, 0, 0, 0]);
      found.set(c.name, inputReading(answer.subarray(2)));
    }
    await monitor.send(QUIT).catch(() => undefined);
    socket.destroy();
  } finally {
    xvic.kill();
  }
  return found;
}

async function main(): Promise<void> {
  if (!existsSync(XVIC)) throw new Error(`No xvic at ${XVIC}: set XVIC to an installed VICE 3.9 xvic.`);
  mkdirSync(ORACLE_OUT, { recursive: true });
  const all = [...(await xvicInputs("pal")), ...(await xvicInputs("ntsc"))];
  for (const [name, reading] of all) {
    console.log(name.padEnd(20), Object.entries(reading).map(([k, v]) => `${k} ${v.toString(16).padStart(2, "0")}`).join("  "));
  }
  if (process.env.COMPARE) return;
  writeFileSync(XVIC_INPUTS, `{\n${all.map(([name, r]) => `  ${JSON.stringify(name)}: ${JSON.stringify(r)}`).join(",\n")}\n}\n`);
}

void main();
