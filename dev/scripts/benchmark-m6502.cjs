#!/usr/bin/env node
/*
 * Measures the shared 6502 core on its bare machine (`dev/plans/commodore/CPU_6502_CORE.md` §4, test 5):
 * bus cycles per second, each cycle served from RAM and ticked. Phase 1's exit is above 50 M cycles/s
 * (a C64 at 10x real time needs about 10 M CPU cycles/s, plus everything else).
 *
 *   npm run benchmark:m6502
 *
 * The program is a loop of common work: loads and stores in several addressing modes, ADC, a
 * read-modify-write, a JSR/RTS pair and a branch.
 */
const { readFileSync } = require("node:fs");
const { buildM6502BareWasm } = require("./build-m6502-bare-wasm.cjs");

const CYCLES = 50_000_000;
const RUNS = 5;

// --- $0200: LDX #0
//     loop: LDA $1000,X; ADC #$01; STA $1100,X; INC $10; LDA ($20),Y; JSR sub; INX; BNE loop; JMP $0200
//     sub ($0300): LDY $11; STY $12; RTS
const PROGRAM = [
  0xa2, 0x00, 0xbd, 0x00, 0x10, 0x69, 0x01, 0x9d, 0x00, 0x11, 0xe6, 0x10, 0xb1, 0x20, 0x20, 0x00, 0x03, 0xe8,
  0xd0, 0xf0, 0x4c, 0x00, 0x02
];
const SUB = [0xa4, 0x11, 0x84, 0x12, 0x60];

function main() {
  const { output } = buildM6502BareWasm();
  const instance = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(output)), {});
  const x = instance.exports;
  x.m6502BareInit(0);
  const ram = new Uint8Array(x.memory.buffer, x.m6502BareMemory(), 0x10000);
  ram.set(PROGRAM, 0x0200);
  ram.set(SUB, 0x0300);
  ram[0x20] = 0x00;
  ram[0x21] = 0x40;
  x.m6502BareSetState(0x0200, 0, 0, 0, 0xff, 0x24);
  x.m6502BareRun(1_000_000);
  const rates = [];
  for (let run = 0; run < RUNS; run++) {
    const start = process.hrtime.bigint();
    x.m6502BareRun(CYCLES);
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    rates.push(CYCLES / seconds / 1e6);
  }
  rates.sort((a, b) => a - b);
  const median = rates[Math.floor(rates.length / 2)];
  console.log(`m6502 bare machine: ${median.toFixed(1)} M cycles/s (median of ${RUNS} runs of ${CYCLES / 1e6} M cycles)`);
  console.log(`runs: ${rates.map((rate) => rate.toFixed(1)).join(", ")} M cycles/s`);
  if (median < 50) {
    console.error("Below Phase 1's target of 50 M cycles/s.");
    process.exitCode = 1;
  }
}

main();
