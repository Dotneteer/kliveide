import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { createC64Session, type C64Session } from "../harness/c64";
import { testDisk } from "../drive-hw/test-disk";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm, output } = require("../../dev/scripts/build-c64-wasm.cjs");

/*
 * Drive 8's lazy drain (`c64.c` `c64DriveSync`; C64.md §11, 8e) changes when the drive's cycles run, never what they
 * do; its fast paths (`DRIVE1541_FAST`, `VIA_FAST`) skip updates that would repeat. This proves it: the core and a
 * reference built without them (the drive drained after every host cycle, every update made) run the
 * same workloads and must agree, frame by frame, on the C64's RAM and picture and on the whole visible drive: its RAM,
 * its CPU, both VIAs and its clock.
 */

const REFERENCE = join(output, "..", "c64-drive-eager-reference.wasm");
let reference: WebAssembly.Module | undefined;
function referenceCore(): WebAssembly.Module {
  if (!reference) {
    buildC64Wasm({
      outputPath: REFERENCE,
      run: (cc: string, args: string[], options: object) =>
        spawnSync(cc, [...args, "-DC64_DRIVE_LAZY=0", "-DDRIVE1541_FAST=0", "-DVIA_FAST=0"], options)
    });
    reference = new WebAssembly.Module(readFileSync(REFERENCE));
  }
  return reference;
}

/* What the two machines must agree on after a frame */
function snapshot(c64: C64Session): Record<string, unknown> {
  const x = c64.x;
  const buffer = (x.memory as WebAssembly.Memory).buffer;
  const via = (n: number) => Array.from({ length: 23 }, (_, f) => x.c64GetViaField(n, f));
  return {
    ram: Array.from(c64.ram),
    pixels: Array.from(new Uint8Array(buffer, x.c64PixelsPtr(), x.c64GetScreenWidth() * x.c64GetScreenHeight())),
    driveRam: Array.from(new Uint8Array(buffer, x.c64DriveRamPtr(), 0x800)),
    driveCpu: ["A", "X", "Y", "S", "P", "Pc", "Cycles"].map((r) => x[`c64GetCpu${r}`](1)),
    driveCycles: x.c64GetDriveCycles(),
    via1: via(0),
    via2: via(1)
  };
}

/* Runs both `frames` frames, comparing every frame; `act` acts on both before a frame */
function compare(fast: C64Session, slow: C64Session, frames: number, act?: (c64: C64Session, frame: number) => void) {
  for (let frame = 0; frame < frames; frame++) {
    act?.(fast, frame);
    act?.(slow, frame);
    fast.runFrames(1);
    slow.runFrames(1);
    const a = snapshot(fast), b = snapshot(slow);
    for (const key of Object.keys(a)) {
      if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) {
        throw new Error(`frame ${frame}: ${key} differs (lazy vs eager)`);
      }
    }
  }
}

const both = () => [createC64Session(), createC64Session(undefined, referenceCore())] as const;

describe("Drive 8's lazy drain runs exactly as the eager drive does", { timeout: 120_000 }, () => {
  // --- The reference build takes a while under the slow tier's load: not on a test's clock
  beforeAll(() => {
    referenceCore();
  }, 180_000);

  it("boots and idles at READY", () => {
    const [fast, slow] = both();
    compare(fast, slow, 400);
  });

  it("reads a directory from a disk, then idles", () => {
    const [fast, slow] = both();
    fast.mountD64(testDisk());
    slow.mountD64(testDisk());
    fast.bootToBasic();
    slow.bootToBasic();
    compare(fast, slow, 500, (c64, frame) => {
      if (frame === 0) c64.typeText('LOAD"$",8\n');
      if (frame === 350) c64.typeText("LIST\n");
    });
    expect(fast.screenText().join("\n")).toContain("BLOCKS FREE");
  });

  it("talks over the error channel", () => {
    const [fast, slow] = both();
    fast.bootToBasic();
    slow.bootToBasic();
    compare(fast, slow, 450, (c64, frame) => {
      if (frame === 0) c64.typeText("10 OPEN 15,8,15:INPUT#15,A,B$,C,D:PRINT A;B$;C;D\n");
      if (frame === 10) c64.typeText("RUN\n");
    });
    expect(fast.screenText().join("\n")).toContain("CBM DOS V2.6 1541");
  });

  it("keeps the bus exact while the C64 reads and drives port A all the time", () => {
    const [fast, slow] = both();
    // --- At $C000: read $DD00 into $C100+X, flip ATN and CLK by X's low bits, so the drive's owed cycles are cut at
    // --- every phase of its loop
    const program = [
      0xa2, 0x00, //             LDX #0
      0xad, 0x00, 0xdd, //       loop: LDA $DD00
      0x9d, 0x00, 0xc1, //       STA $C100,X
      0x8a, 0x29, 0x18, //       TXA / AND #$18
      0x09, 0x03, //             ORA #$03
      0x8d, 0x00, 0xdd, //       STA $DD00
      0xe8, //                   INX
      0x4c, 0x02, 0xc0 //        JMP loop
    ];
    compare(fast, slow, 300, (c64, frame) => {
      if (frame === 160) {
        c64.poke(0xc000, program);
        c64.jump(0xc000);
      }
    });
  });

  it("runs random programs on the drive: both VIAs, their timers and shift registers, the head's lines", () => {
    let seed = 1541;
    const random = (n: number) => {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    const [fast, slow] = both();
    fast.mountD64(testDisk());
    slow.mountD64(testDisk());
    fast.bootToBasic();
    slow.bootToBasic();
    for (let run = 0; run < 60; run++) {
      // --- At $0300 in the drive's RAM: SEI, then a loop of VIA writes and reads (stored at $0500+) and short waits
      const code = [0x78];
      const via = () => 0x18 + 4 * random(2);
      const write = (reg: number, value: number, page = via()) => code.push(0xa9, value, 0x8d, reg, page);
      write(0x0b, random(256));
      write(0x0c, random(256));
      write(0x00, random(256), 0x1c);
      write(0x02, random(256), 0x1c);
      const loop = 0x0300 + code.length;
      for (let i = 2 + random(14); i > 0; i--) {
        const kind = random(8);
        if (kind < 3) write(random(16), random(256));
        else if (kind < 4) write([5, 7, 9][random(3)], random(2)); // a short timer: it runs out inside the loop
        else if (kind < 7) code.push(0xad, random(16), via(), 0x8d, random(256), 0x05);
        else code.push(0xa2, random(120), 0xca, 0xd0, 0xfd);
      }
      code.push(0x4c, loop & 0xff, loop >> 8);
      for (const c64 of [fast, slow]) {
        new Uint8Array(c64.x.memory.buffer, c64.x.c64DriveRamPtr(), 0x800).set(code, 0x300);
        c64.x.c64SetCpuPc(1, 0x300);
      }
      compare(fast, slow, 4);
    }
  });
});
