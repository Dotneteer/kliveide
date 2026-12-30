import { spawn, type ChildProcess } from "node:child_process";
import { connect, type Socket } from "node:net";
import { join } from "node:path";

import { ORACLE_OUT } from "./vic20-picture-oracle";

/*
 * Driving an installed xvic 3.9 through VICE's binary monitor, as its manual describes it (section 13), for the VIC-20's oracle
 * scripts. VICE is run, its code is not read.
 */

export const XVIC = process.env.XVIC ?? "/Applications/vice-arm64-sdl2-3.9/bin/xvic";
const PORT = 16502;
export const MEMORY_GET = 0x01, KEYBOARD_FEED = 0x72, EXIT = 0xaa, QUIT = 0xbb;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Monitor {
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

  /** Ends xvic, its disk written back */
  async quit(): Promise<void> {
    await this.send(QUIT).catch(() => undefined);
    this.socket.destroy();
  }
}

/** Waits for the monitor of an xvic started by `startXvic` */
export async function connectMonitor(): Promise<Monitor> {
  for (let i = 0; i < 50; i++) {
    const socket = await new Promise<Socket | undefined>((resolve) => {
      const s = connect(PORT, "127.0.0.1", () => resolve(s));
      s.on("error", () => resolve(undefined));
    });
    if (socket) return new Monitor(socket);
    await sleep(200);
  }
  throw new Error("xvic's monitor did not start");
}

/** Starts xvic without a window or sound, its binary monitor listening; its log goes to `<name>.log` */
export function startXvic(options: string[], name: string): ChildProcess {
  const args = [...options, "-binarymonitor", "-binarymonitoraddress", `ip4://127.0.0.1:${PORT}`];
  // --- Under `script`: VICE 3.9's logger crashes when its output is not a terminal
  const log = join(ORACLE_OUT, `${name}.log`);
  const all = process.platform === "darwin" ? ["-q", log, XVIC, ...args] : ["-q", "-c", [XVIC, ...args].join(" "), log];
  return spawn("script", all, { env: { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" }, stdio: "ignore" });
}
