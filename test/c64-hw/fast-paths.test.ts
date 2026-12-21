import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createC64Session, createTestRomSession, VIC2_CHIPS, type C64Session } from "../harness/c64";
import { assemblePrg, EFFECTS_FOLDER, startPrg } from "../harness/c64/demoEffects";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm, output } = require("../../dev/scripts/build-c64-wasm.cjs");

/*
 * The core's fast paths (`vic2.c` VIC2_FAST, `cia6526.c` CIA_FAST, `via6522.c` VIA_FAST, `drive1541.c` DRIVE1541_FAST,
 * the SID run in batches, `c64.c` C64_SID_LAZY; the C64 core README, "Speed") skip work that provably changes
 * nothing. This proves it: the core and a reference built with all of them off run the same programs on the 6569
 * and the 8565 and must draw identical pixels, make identical sound samples and hold identical RAM, chip and drive
 * state in every frame. The programs: the
 * boot to READY, the demo effects (`effects/`), a VIC-II stress program that keeps every mode bit rising and
 * falling mid-line with sprites on (the stages unsettled), and a CIA stress program that starts, stops, one-shots
 * and force-loads both timers (timer B counting timer A too) with their interrupts enabled, storing what it reads.
 * Last, random programs on every chip and both SIDs: random sprites, modes, voices and timers, then a loop of random
 * register writes and reads (the collisions, OSC3 and ENV3, the raster, the timers) at changing cycles.
 */

/* The reference: every fast path off, drive 8 and the SID run in every cycle */
const REFERENCE_FLAGS = ["VIC2_FAST", "CIA_FAST", "VIA_FAST", "DRIVE1541_FAST", "C64_SID_LAZY", "C64_DRIVE_LAZY"].map((f) => `-D${f}=0`);

const REFERENCE = join(output, "..", "c64-fast-paths-reference.wasm");
let reference: WebAssembly.Module | undefined;
function referenceCore(): WebAssembly.Module {
  if (!reference) {
    buildC64Wasm({
      outputPath: REFERENCE,
      run: (cc: string, args: string[], options: object) => spawnSync(cc, [...args, ...REFERENCE_FLAGS], options)
    });
    reference = new WebAssembly.Module(readFileSync(REFERENCE));
  }
  return reference;
}

const CHIPS = [["6569", VIC2_CHIPS["6569"]], ["8565", VIC2_CHIPS["8565"]]] as const;

/* The frame's pixels as both cores drew them */
const pixels = (c64: C64Session) => {
  const x = c64.x;
  return new Uint8Array(x.memory.buffer, x.c64PixelsPtr(), x.c64GetScreenWidth() * x.c64GetScreenHeight()).slice();
};

/* The frame's sound samples (the core's own mix), as bytes: identical means bit for bit */
const samples = (c64: C64Session) => {
  const x = c64.x;
  return new Uint8Array(x.memory.buffer, x.c64AudioRawSamplesPtr(), x.c64GetAudioSampleCount() * 16).slice();
};

/* The chips' and the drive's visible state */
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const chipState = (c64: C64Session) => {
  const x = c64.x;
  return JSON.stringify({
    vic: range(0x2f).map((r) => x.c64GetVicRegister(r)),
    sprites: range(8).map((n) => [x.c64GetSpriteMc(n), x.c64GetSpriteMcbase(n)]),
    sid: range(3).map((v) => range(20).map((f) => x.c64GetSidField(v, f))),
    cia: range(2).map((n) => range(24).map((f) => x.c64GetCiaField(n, f))),
    via: range(2).map((n) => range(24).map((f) => x.c64GetViaField(n, f))),
    drive: [x.c64GetDriveCycles(), x.c64GetDrivePc(), x.c64GetDriveHalfTrack()]
  });
};

/* Runs both machines `frames` frames (or both to the debug cartridge's exit), comparing every frame */
function compareFrames(fast: C64Session, slow: C64Session, frames: number, label: string): number {
  for (const c64 of [fast, slow]) c64.x.c64SetAudioSampleRate(44_100, 0.9998);
  let frame = 0;
  for (; frame < frames; frame++) {
    fast.x.c64ExecuteFrame();
    slow.x.c64ExecuteFrame();
    const a = pixels(fast), b = pixels(slow);
    if (!a.every((v, i) => v === b[i])) {
      const at = a.findIndex((v, i) => v !== b[i]);
      throw new Error(`${label}: frame ${frame} differs first at pixel ${at} (${a[at]} fast, ${b[at]} reference)`);
    }
    if (!fast.ram.every((v, i) => v === slow.ram[i])) {
      const at = fast.ram.findIndex((v, i) => v !== slow.ram[i]);
      throw new Error(`${label}: frame ${frame}: RAM differs first at $${at.toString(16)}`);
    }
    const heard = samples(fast), expected = samples(slow);
    if (heard.length !== expected.length || !heard.every((v, i) => v === expected[i])) {
      throw new Error(`${label}: frame ${frame}: the sound samples differ`);
    }
    const state = chipState(fast), wanted = chipState(slow);
    if (state !== wanted) throw new Error(`${label}: frame ${frame}: the chips differ\nfast      ${state}\nreference ${wanted}`);
    if (fast.x.c64GetDebugExit() && slow.x.c64GetDebugExit()) break;
  }
  return frame;
}

/* A reproducible random program at $E000's test ROM: the setup, then a loop of register writes and reads */
function randomProgram(random: (n: number) => number): number[] {
  const code: number[] = [];
  const sta = (addr: number, value: number) => code.push(0xa9, value, 0x8d, addr & 0xff, addr >> 8);
  const store = (addr: number, to: number) => code.push(0xad, addr & 0xff, addr >> 8, 0x8d, to & 0xff, to >> 8);
  for (let n = 0; n < 8; n++) {
    sta(0xd000 + 2 * n, random(256));
    sta(0xd001 + 2 * n, 30 + random(220));
    sta(0xd027 + n, random(16));
  }
  sta(0xd015, random(4) ? random(256) : 0);
  for (const reg of [0x10, 0x17, 0x1b, 0x1c, 0x1d, 0x18]) sta(0xd000 + reg, random(256));
  for (let reg = 0x20; reg < 0x25; reg++) sta(0xd000 + reg, random(16));
  sta(0xd011, (random(5) ? 0x10 : 0) | random(16) | (random(3) ? 0 : 0x20) | (random(4) ? 0 : 0x40));
  sta(0xd016, random(32));
  for (let reg = 0; reg < 0x19; reg++) sta(0xd400 + reg, random(256));
  for (const reg of [4, 6]) sta(0xdc00 + reg, random(256));
  for (const reg of [5, 7]) sta(0xdc00 + reg, random(3));
  sta(0xdc0e, random(256) & 0xbf);
  sta(0xdc0f, random(128));
  const loop = 0xe000 + code.length;
  const modes = [0x11, 0x16, 0x18, 0x15, 0x17, 0x1b, 0x1c, 0x1d, 0x10, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26];
  const steps: (() => void)[] = [
    () => sta(0xd000 + modes[random(modes.length)], random(256)),
    () => code.push(0xee, modes[random(modes.length)], 0xd0), // INC a mode or colour register
    () => sta(0xd000 + random(17), random(256)),
    () => sta(0xd400 + random(25), random(256)),
    () => store(0xd01e + random(2), 0x2000 + random(256)),
    () => store(0xd41b + random(2), 0x2100 + random(256)),
    () => store(0xdc00 + [4, 5, 6, 7, 13][random(5)], 0x2200 + random(256)),
    () => sta(0xdc00 + [4, 5, 6, 7, 14, 15][random(6)], random(64)),
    () => store(0xd012, 0x2300 + random(256)),
    () => code.push(0xa2, random(200), 0xca, 0xd0, 0xfd) // LDX # / DEX / BNE
  ];
  for (let i = 1 + random(14); i > 0; i--) steps[random(steps.length)]();
  code.push(0x4c, loop & 0xff, loop >> 8);
  return code;
}

describe("The fast paths run exactly as the reference core does", () => {
  for (const [name, chip] of CHIPS) {
    it(`boots to READY on the ${name}`, () => {
      compareFrames(createC64Session(chip), createC64Session(chip, referenceCore()), 150, `boot ${name}`);
    });

    it(`runs the demo effects on the ${name}`, async () => {
      for (const effect of ["borders-tb", "borders-side", "fld", "linecrunch", "vsp", "fli", "sprite-stretch", "sprite-multiplex"]) {
        const { prg } = await assemblePrg(join(EFFECTS_FOLDER, `${effect}.k6502.asm`));
        const frames = compareFrames(startPrg(prg, chip), startPrg(prg, chip, 0, referenceCore()), 400, `${effect} ${name}`);
        expect(frames).toBeGreaterThan(5);
      }
    });

    it(`keeps every mode bit moving mid-line with sprites on the ${name}`, () => {
      // --- Sprites on at spread positions, then INC $D011 / $D016 / $D018 in a loop (ECM, BMM, MCM, DEN, RSEL,
      // --- CSEL and the scrolls all rise and fall at changing cycles)
      const sta = (addr: number, value: number) => [0xa9, value, 0x8d, addr & 0xff, addr >> 8];
      const setup: number[] = [];
      for (let n = 0; n < 8; n++) setup.push(...sta(0xd000 + 2 * n, 24 + 30 * n), ...sta(0xd001 + 2 * n, 50 + 22 * n));
      setup.push(...sta(0xd015, 0xff), ...sta(0xd01c, 0x55), ...sta(0xd01d, 0x0f), ...sta(0xd017, 0xf0), ...sta(0xd01b, 0x33));
      const loop = 0xe000 + setup.length;
      const program = [...setup, 0xee, 0x11, 0xd0, 0xee, 0x16, 0xd0, 0xee, 0x18, 0xd0, 0x4c, loop & 0xff, loop >> 8];
      compareFrames(createTestRomSession(program, { chip }), createTestRomSession(program, { chip, core: referenceCore() }), 40,
        `mode stress ${name}`);
    });

    it(`keeps the CIA's timers and interrupts exact on the ${name}`, () => {
      // --- CIA1: TA and TB interrupts enabled; for every Y, latches from Y, CRA/CRB from Y's bits (start, one-shot,
      // --- force load, TB counting TA), then the counters and the ICR stored at $2000/$2100/$2200 + Y
      const body = [
        0x98, 0x8d, 0x04, 0xdc, //                    TYA / STA $DC04
        0xa9, 0x00, 0x8d, 0x05, 0xdc, //              LDA #0 / STA $DC05
        0x98, 0x29, 0x19, 0x8d, 0x0e, 0xdc, //        TYA / AND #$19 / STA $DC0E
        0x98, 0x4a, 0x8d, 0x06, 0xdc, //              TYA / LSR / STA $DC06
        0xa9, 0x00, 0x8d, 0x07, 0xdc, //              LDA #0 / STA $DC07
        0x98, 0x4a, 0x29, 0x59, 0x8d, 0x0f, 0xdc, //  TYA / LSR / AND #$59 / STA $DC0F
        0xad, 0x04, 0xdc, 0x99, 0x00, 0x20, //        LDA $DC04 / STA $2000,Y
        0xad, 0x06, 0xdc, 0x99, 0x00, 0x21, //        LDA $DC06 / STA $2100,Y
        0xad, 0x0d, 0xdc, 0x99, 0x00, 0x22, //        LDA $DC0D / STA $2200,Y
        0xc8 //                                       INY
      ];
      const loop = 0xe000 + 7;
      const program = [
        0xa9, 0x83, 0x8d, 0x0d, 0xdc, //              LDA #$83 / STA $DC0D
        0xa0, 0x00, //                                LDY #0
        ...body,
        0xd0, (-(body.length + 2)) & 0xff, //         BNE loop
        0xee, 0x00, 0x23, 0x4c, loop & 0xff, loop >> 8 // INC $2300 / JMP loop
      ];
      compareFrames(createTestRomSession(program, { chip }), createTestRomSession(program, { chip, core: referenceCore() }), 30,
        `CIA stress ${name}`);
    });
  }

  for (const [name, chip] of Object.entries(VIC2_CHIPS)) {
    it(`runs random programs on the ${name}`, () => {
      let seed = 0x64 + chip;
      const random = (n: number) => {
        seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
        return Math.floor((seed / 2 ** 32) * n);
      };
      for (let run = 0; run < 40; run++) {
        const program = randomProgram(random);
        const sid = run & 1;
        const machines = [undefined, referenceCore()].map((core) => {
          const c64 = createTestRomSession(program, { chip, core });
          c64.x.c64SetSidModel(sid);
          return c64;
        });
        compareFrames(machines[0], machines[1], 4, `random ${run} on the ${name}`);
      }
    });
  }

  it("mixes the same with channel gains and taps, in runs cut at any cycle and single steps", () => {
    let seed = 0xc64;
    const random = (n: number) => {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    for (let run = 0; run < 12; run++) {
      const program = randomProgram(random);
      const machines = [undefined, referenceCore()].map((core) => createTestRomSession(program, { core }));
      for (const { x } of machines) {
        x.c64SetSidModel(run & 1);
        x.c64SetAudioSampleRate(44_100, 1);
        x.c64AudioSetTapsEnabled(1);
      }
      for (let step = 0; step < 60; step++) {
        const kind = random(4), cycles = 1 + random(3000), channel = random(4), gain = random(4001);
        const seen = machines.map((c64) => {
          const { x } = c64;
          if (step % 10 === 5) x.c64AudioSetChannelGain(channel, gain);
          if (kind === 0) x.c64ExecuteHostFrame();
          else if (kind === 1) for (let i = 0; i < 20; i++) x.c64ExecuteInstruction();
          else x.c64Run(cycles);
          const count = x.c64GetAudioSampleCount();
          const bytes = (at: number, length: number) => Buffer.from(x.memory.buffer, at, length).toString("hex");
          return {
            raw: bytes(x.c64AudioRawSamplesPtr(), count * 16),
            heard: bytes(x.c64AudioSamplesPtr(), count * 16),
            taps: bytes(x.c64AudioTapsPtr(), count * 2 * x.c64GetAudioChannelCount()),
            peek: x.c64Peek(0xd41b) * 256 + x.c64Peek(0xd41c),
            chips: chipState(c64)
          };
        });
        for (const key of Object.keys(seen[0]) as (keyof (typeof seen)[0])[]) {
          if (seen[0][key] !== seen[1][key]) throw new Error(`run ${run}, step ${step} (kind ${kind}): ${key} differs`);
        }
      }
    }
  });
});
