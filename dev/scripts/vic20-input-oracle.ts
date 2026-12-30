import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { INPUT_AT, INPUT_CASES, INPUT_COUNT, inputReading, inputRom, type InputReading, XVIC_INPUTS } from "../../test/harness/vic20/vicInput";
import type { VicChip } from "../../test/harness/vic20/vicProbes";
import { connectMonitor, EXIT, MEMORY_GET, sleep, startXvic, XVIC } from "./vic20-oracle-monitor";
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

const JOYPORT_SET = 0xa2;
/** The joystick port devices of VICE's manual (§6.7.3) */
const JOYPORT_SIMULATION = 37;

async function xvicInputs(chip: VicChip): Promise<Map<string, InputReading>> {
  const rom = join(ORACLE_OUT, "input.rom");
  writeFileSync(rom, inputRom());
  const args = [
    "-default", `-${chip}`, "-memory", "none", "-kernal", rom, "-sounddev", "dummy", "-controlport1device", String(JOYPORT_SIMULATION)
  ];
  const xvic = startXvic(args, "input");
  const found = new Map<string, InputReading>();
  try {
    const monitor = await connectMonitor();
    for (const c of INPUT_CASES.filter((c) => c.chip === chip)) {
      // --- The simulated port takes the lines' levels: a closed switch is a 0
      await monitor.send(JOYPORT_SET, [0, 0, ~c.switches & 0x1f, 0]);
      await monitor.send(EXIT);
      await sleep(400);
      const end = INPUT_AT + INPUT_COUNT - 1;
      const answer = await monitor.send(MEMORY_GET, [0, INPUT_AT, 0, end, 0, 0, 0, 0]);
      found.set(c.name, inputReading(answer.subarray(2)));
    }
    await monitor.quit();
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
