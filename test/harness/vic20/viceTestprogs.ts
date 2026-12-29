import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { isVic20CartProblem, readVic20Cartridge } from "@emu/machines/commodore/vic20/Vic20CartFile";

import { readTestList, testprogId, VICE_TESTPROGS, type TestprogEntry } from "../c64/viceTestprogs";
import { createVic20Session, VIC20_RAM, type Vic20Model, type Vic20Session } from "./session";

/*
 * A driver for VICE's testbench programs on the VIC-20 core (`dev/plans/commodore/VIC20.md` §6): the entries of
 * xvic's test list, and the programs of `VIC20/` whose results real machines' dumps judge. The material is fetched by
 * `npm run cbm-tests:fetch -- vice` into `.local/commodore/vice-testprogs/` and never committed. A test writes its
 * result to the debug cartridge at $910F: $00 pass, $FF fail.
 */

export const XVIC_TESTLIST = "xvic-testlist.txt";

export type Vic20TestprogResult = {
  entry: TestprogEntry;
  id: string;
  outcome: "pass" | "fail" | "timeout" | "skip";
  detail?: string;
};

/** Every entry of xvic's list that ends by itself */
export function readXvicList(): TestprogEntry[] {
  return readTestList("", XVIC_TESTLIST).filter(e => e.type === "exitcode");
}

/** An entry that starts from a cartridge names its file after this */
const MOUNT_CRT = "mountcrt:";

/** The RAM an entry's option asks for */
const RAM_OPTIONS: Record<string, number> = {
  "vic20-unexp": VIC20_RAM.none,
  "vic20-8k": VIC20_RAM.blk1,
  "vic20-32k": VIC20_RAM.k3 | VIC20_RAM.blk1 | VIC20_RAM.blk2 | VIC20_RAM.blk3 | VIC20_RAM.blk5
};

/** The slow boots by model and RAM: 300 frames at most, more than any configuration needs */
function boot(model: Vic20Model, ram: number): Vic20Session {
  return createVic20Session(model, ram).bootToBasic({ maxFrames: 300 });
}

/** An entry's folder: the list's paths start in `testbench/` */
const folderOf = (entry: TestprogEntry) => join(VICE_TESTPROGS, entry.folder.startsWith("./") ? join("testbench", entry.folder) : entry.folder);

/** An entry without a program names its cartridge */
function vic20TestprogId(entry: TestprogEntry): string {
  const cartridge = entry.options.find(o => o.startsWith(MOUNT_CRT));
  return cartridge ? `${entry.folder}/${cartridge.slice(MOUNT_CRT.length)}` : testprogId(entry);
}

export function runXvicTestprog(entry: TestprogEntry): Vic20TestprogResult {
  const id = vic20TestprogId(entry);
  const cartridge = entry.options.find(o => o.startsWith(MOUNT_CRT))?.slice(MOUNT_CRT.length);
  const missing = entry.options.find(o => !(o in RAM_OPTIONS) && o !== "expect:error" && !o.startsWith(MOUNT_CRT));
  if (missing) return { entry, id, outcome: "skip", detail: `option ${missing}` };
  const file = join(folderOf(entry), cartridge ?? entry.program);
  if (!(cartridge ?? entry.program) || !existsSync(file)) return { entry, id, outcome: "skip", detail: "program missing" };

  const ram = RAM_OPTIONS[entry.options.find(o => o in RAM_OPTIONS) ?? "vic20-unexp"];
  let s: Vic20Session;
  if (cartridge) {
    const image = readVic20Cartridge(readFileSync(file), file);
    if (isVic20CartProblem(image)) return { entry, id, outcome: "fail", detail: `cartridge: ${image.problem}` };
    s = createVic20Session("pal", ram).insertCartridge(image).powerOn();
    s.x.vic20SetDebugCart(1);
  } else {
    s = boot("pal", ram);
    s.x.vic20SetDebugCart(1);
    s.autostartPrg(readFileSync(file));
  }
  for (let left = Math.max(0, entry.timeout - s.cycles); left > 0 && !s.x.vic20GetDebugExit(); ) {
    left -= s.x.vic20RunUntilExit(Math.min(left, 5_000_000));
  }
  const exit = s.x.vic20GetDebugExit();
  if (!exit) return { entry, id, outcome: "timeout" };
  const passed = (exit & 0xff) === 0;
  const expected = !entry.options.includes("expect:error");
  return { entry, id, outcome: passed === expected ? "pass" : "fail", detail: passed === expected ? undefined : `exit $${(exit & 0xff).toString(16)}` };
}

export type DumpTest = {
  id: string;
  folder: string;
  program: string;
  model: Vic20Model;
  ram: number;
  /** The real machines' dumps: the file, and what to leave out of each */
  dump: string;
  /** Bytes of the dump that hold its header (after the load address) */
  header: number;
  /** Where the program leaves what the dump recorded, and its parts */
  address: number;
  parts: string[];
  /** Parts where this chip's bus reads as Klive's does not (README.md, "The idle bus") */
  otherBus?: string[];
};

const SPLIT = "VIC20/split-tests";
const INTERLACE = "VIC20/vic_interlace/interlace_2021-08-16";
const TIMING = ["$9003", "$9004", "$9100", "$9200"];
const LIGHTPEN = ["$9003", "$9004", "$9006", "$9007"];
const split = (kind: "timing" | "lightpen", dump: string, model: "pal" | "ntsc", otherBus?: string[]): DumpTest => ({
  id: `${SPLIT}/${kind}/${dump}`,
  folder: `${SPLIT}/${kind}`,
  program: model === "pal" ? `${kind}.prg` : `${kind}_ntsc.prg`,
  model,
  ram: VIC20_RAM.none,
  dump: `dumps/${dump}`,
  header: 0x40,
  address: 0x17c0,
  parts: kind === "timing" ? TIMING : LIGHTPEN,
  otherBus
});

/** The programs whose results were dumped from real machines */
export const DUMP_TESTS: DumpTest[] = [
  split("timing", "dump6561e.prg", "pal"),
  split("timing", "dump6561-101.prg", "pal", ["$9100", "$9200"]),
  split("timing", "dump6560-101.prg", "ntsc"),
  split("timing", "dump6560.prg", "ntsc", ["$9100", "$9200"]),
  split("lightpen", "dump6561e.prg", "pal"),
  split("lightpen", "dump6560.prg", "ntsc"),
  ...["9003", "9004"].flatMap(register =>
    [["nolace", "-nolace"], ["top", "lacetop"], ["bot", "lacebot"]].map(([program, dump]) => ({
      id: `${INTERLACE}/dumps/${register}${dump}`,
      folder: INTERLACE,
      program: `test${register}${program}.prg`,
      model: "ntsc" as const,
      ram: VIC20_RAM.k3 | VIC20_RAM.blk1 | VIC20_RAM.blk2 | VIC20_RAM.blk3 | VIC20_RAM.blk5,
      dump: `dumps/${register}${dump}`,
      header: 0,
      address: 0x1800,
      parts: [`$${register}`]
    }))
  )
];

/** Saves are not waited for: the results lie complete once memory has not changed for this long */
const QUIET_FRAMES = 200;
const MAX_FRAMES = 40_000;

/** Runs a program that leaves its scan in memory and compares it with a real machine's dump; each part's result */
export function runDumpTest(test: DumpTest): { part: string; differences: number; first?: string; otherBus: boolean }[] {
  const folder = join(VICE_TESTPROGS, test.folder);
  const dump = readFileSync(join(folder, test.dump)).subarray(2 + test.header);
  const s = boot(test.model, test.ram);
  s.autostartPrg(readFileSync(join(folder, test.program)));
  const from = test.address + test.header;
  const scan = () => s.ram.slice(from, from + dump.length);
  let last = scan();
  let quiet = 0;
  let changed = false;
  for (let frame = 0; frame < MAX_FRAMES && !(changed && quiet >= QUIET_FRAMES); frame += 50, quiet += 50) {
    s.runFrames(50);
    const now = scan();
    if (Buffer.compare(now, last)) {
      changed = true;
      quiet = 0;
    }
    last = now;
  }
  const size = dump.length / test.parts.length;
  return test.parts.map((part, index) => {
    let differences = 0;
    let first: string | undefined;
    for (let i = index * size; i < (index + 1) * size; i++) {
      if (last[i] === dump[i]) continue;
      first ??= `+${(i - index * size).toString(16)}: ${last[i].toString(16)} for ${dump[i].toString(16)}`;
      differences++;
    }
    return { part, differences, first, otherBus: !!test.otherBus?.includes(part) };
  });
}

/** The core's lists beside it: one `<id>` a line that passes, `<id>\t<outcome>: <detail>` that does not */
export const VIC20_PASS_LIST = "xvic-testprogs-pass.txt";
export const VIC20_KNOWN_LIST = "xvic-testprogs-known.txt";
