import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import { g64ToGcr } from "../../../src/emu/machines/commodore/G64File";
import { p64ToGcr } from "../../../src/emu/machines/commodore/P64File";
import { type C64Session, createC64Session, VIC2_CHIPS } from "./session";

/*
 * A driver for VICE's testbench programs (`dev/plans/commodore/COMMODORE_PLAN.md` §5, D16), run on the C64
 * core: the material is fetched by `npm run cbm-tests:fetch -- vice` into `.local/commodore/vice-testprogs/`
 * and never committed. Klive's own code, written from the testbench's documented interface
 * (`testbench/readme.txt`, x64sc's test list and the facts of its hooks and `cmpscreens`):
 *
 *   - a test list line is `<path>,<program>,<type>,<timeout cycles>,<options...>`;
 *   - a test writes its result to the debug cartridge at $D7FF, $00 pass and $FF fail; reaching the cycle
 *     limit is a timeout;
 *   - a "screenshot" test is judged by its screen when it writes $D7FF ($00 or $FF): the reference
 *     `references/<program>.png` must match pixel for pixel. Both pictures are aligned on the top-left
 *     character's first pixel, at (32, 35) in a PAL reference (272 lines high) and (32, 23) in an NTSC one (247
 *     lines; told by the size, since some NTSC references use the PAL palette); here that is VIC X 24 on
 *     raster line 51. The reference is mapped back to colour indices through the palettes VICE's comparison
 *     knows (pepto PAL, pepto NTSC/Sony), so Klive's own palette does not matter;
 *   - `expect:error` marks an entry the testbench expects to fail (the old CIAs with date code 4485, which the
 *     common 6526 does not behave like): failing it is the expected result, "xfail", which x64sc's results
 *     count as ok; passing it is a fail;
 *   - a comment "rerun on failure" marks an entry the test list calls not 100% stable (TOD's hzsync tests,
 *     which depend on the power line's phase against the program): a failure is rerun up to three times, each
 *     starting a few thousand cycles later, so at another phase, as a rerun would on the real machine;
 *   - the chip: x64sc's `-pal`/`-ntsc` give the 6569/6567R8 (x64sc passes those runs against the plain
 *     references, which show no grey dots); `vicii-new` asks for the 8565/8562 and is compared with
 *     `references/<program>-8565.png` (`-8562.png`) where there is one; an NTSC chip without its own picture
 *     is compared with `references/<program>-ntsc.png` where there is one (only modesplit has it);
 *     `vicii-ntscold` is the 6567R56A, `vicii-drean` the 6572. An entry VICE has no reference for is compared
 *     with x64sc 3.9's own picture where Klive recorded one (`test/c64-hw/x64sc-references/`, the 6567R56A's).
 */

export const VICE_TESTPROGS = join(__dirname, "../../../.local/commodore/vice-testprogs");

/** x64sc's pictures for the entries VICE has no reference for, committed (`test/c64-hw/x64sc-references/README.md`) */
export const X64SC_REFERENCES = join(__dirname, "../../c64-hw/x64sc-references");

export type TestprogEntry = {
  /** The folder below the testprogs root, e.g. "VICII/border" */
  folder: string;
  program: string;
  type: string;
  timeout: number;
  options: string[];
};

export type TestprogOutcome = "pass" | "fail" | "xfail" | "timeout" | "noref" | "skip";

export type TestprogResult = {
  entry: TestprogEntry;
  /** "VICII/border/border-250.prg" plus the options that pick the chip */
  id: string;
  outcome: TestprogOutcome;
  detail?: string;
  /** A screenshot test's pictures as colour indices, the reference's size: ours, and the reference */
  pictures?: { width: number; height: number; ours: Uint8Array; reference: Uint8Array };
};

/** The test list's entries in `folderPrefix` (e.g. "VICII/") that run unattended */
export function readTestList(folderPrefix: string, list = "x64sc-testlist.txt"): TestprogEntry[] {
  const text = readFileSync(join(VICE_TESTPROGS, "testbench", list), "utf8");
  const entries: TestprogEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [path, program, type, timeout, ...options] = line.trim().split(",");
    const folder = path.replace(/^\.\.\//, "").replace(/\/$/, "");
    if (!folder.startsWith(folderPrefix.replace(/\/$/, ""))) continue;
    entries.push({ folder, program, type, timeout: Number(timeout), options: options.filter(o => o) });
  }
  return entries;
}

export function testprogId(entry: TestprogEntry): string {
  // --- A G64 or P64 mount names its image: the same program runs from each format (`drive/rpm`); a D64's does not
  const chip = entry.options.filter(o => /^(vicii-|cia-|mountg64:|mountp64:)/.test(o)).join(" ");
  return `${entry.folder}/${entry.program}${chip ? ` [${chip}]` : ""}`;
}

/** The chip an entry asks for, as x64sc's testbench picks it */
export function chipFor(options: string[]): number {
  const hmos = options.includes("vicii-new");
  if (options.includes("vicii-ntscold")) return VIC2_CHIPS["6567R56A"];
  if (options.includes("vicii-drean")) return VIC2_CHIPS["6572"];
  if (options.includes("vicii-ntsc")) return hmos ? VIC2_CHIPS["8562"] : VIC2_CHIPS["6567R8"];
  return hmos ? VIC2_CHIPS["8565"] : VIC2_CHIPS["6569"];
}

/** The reference screenshot of an entry: the HMOS chip's own where there is one, then the NTSC one for an NTSC chip */
export function referenceFile(entry: TestprogEntry): string {
  const folder = join(VICE_TESTPROGS, entry.folder, "references");
  const ntsc = entry.options.includes("vicii-ntsc") || entry.options.includes("vicii-ntscold");
  const candidates: string[] = [];
  if (entry.options.includes("vicii-new")) candidates.push(ntsc ? "8562" : "8565");
  if (ntsc) candidates.push("ntsc");
  for (const suffix of candidates) {
    const own = join(folder, `${entry.program}-${suffix}.png`);
    if (existsSync(own)) return own;
  }
  const vice = join(folder, `${entry.program}.png`);
  if (existsSync(vice)) return vice;
  // --- VICE has none: x64sc's own picture, recorded as an oracle (test/c64-hw/x64sc-references/README.md)
  const oracle = join(X64SC_REFERENCES, entry.folder, `${entry.program}.png`);
  return existsSync(oracle) ? oracle : vice;
}

/** What the core cannot run yet: an entry needing it is skipped */
function unsupported(entry: TestprogEntry): string | undefined {
  if (entry.type !== "exitcode" && entry.type !== "screenshot") return entry.type;
  if (!entry.program) return "no program (a mounted image)";
  const missing = entry.options.find(o => /^(mount(?!d64:|g64:|p64:)|reu|geo|plus|dqbb|ramcart|isepic|vdc)/.test(o));
  return missing ? `option ${missing}` : undefined;
}

/** VICE's pepto palettes, which `cmpscreens` recognises: [palette, top-left character's Y in a screenshot] */
export const PEPTO_PAL = [
  0x000000, 0xffffff, 0x68372b, 0x70a4b2, 0x6f3d86, 0x588d43, 0x352879, 0xb8c76f, 0x6f4f25, 0x433900, 0x9a6759, 0x444444,
  0x6c6c6c, 0x9ad284, 0x6c5eb5, 0x959595
];
const PEPTO_NTSC_SONY = [
  0x000000, 0xffffff, 0x7c352b, 0x5aa6b1, 0x694185, 0x5d8643, 0x212e78, 0xcfbe6f, 0x894a26, 0x5b3300, 0xaf6459, 0x434343,
  0x6b6b6b, 0xa0cb84, 0x5665b3, 0x959595
];

type Reference = { width: number; height: number; indices: Uint8Array; topLeftY: number };

/** A reference screenshot as colour indices, or why it cannot be read */
async function readReference(file: string): Promise<Reference | string> {
  if (!existsSync(file)) return "no reference";
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const indices = new Uint8Array(info.width * info.height);
  const lookup = (palette: number[]) => new Map(palette.map((rgb, index) => [rgb, index]));
  for (const [palette, topLeftY] of [
    [PEPTO_PAL, 35],
    [PEPTO_NTSC_SONY, 23]
  ] as const) {
    const map = lookup(palette as unknown as number[]);
    let ok = true;
    for (let i = 0; i < indices.length && ok; i++) {
      const index = map.get((data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]);
      if (index === undefined) ok = false;
      else indices[i] = index;
    }
    // --- The alignment follows the screenshot's size, not its palette: VICE's NTSC screenshots are 247 lines
    // --- high (top-left character at Y 23) and some use the PAL palette; PAL screenshots are 272 (Y 35)
    const alignedY = info.height === 247 ? 23 : info.height === 272 ? 35 : topLeftY;
    if (ok) return { width: info.width, height: info.height, indices, topLeftY: alignedY };
  }
  return "the reference uses a palette the comparison does not know";
}

/** Options for a run: `onSession` sees every new machine before it boots (e.g. to set a model parameter) */
export type TestprogRunOptions = { onSession?: (c64: C64Session) => void };

/** Runs one entry and judges it against the test list's expectation (`expect:error`) */
export async function runTestprog(entry: TestprogEntry, options: TestprogRunOptions = {}): Promise<TestprogResult> {
  let result = await runTestprogProgram(entry, 0, options);
  if (entry.options.some(o => o.includes("rerun on failure"))) {
    for (let rerun = 1; rerun <= 3 && result.outcome === "fail"; rerun++) {
      const again = await runTestprogProgram(entry, rerun * 4001, options);
      result = again.outcome === "pass" ? { ...again, detail: `on rerun ${rerun}` } : again;
    }
  }
  if (!entry.options.includes("expect:error")) return result;
  if (result.outcome === "fail") return { ...result, outcome: "xfail", detail: `expected: ${result.detail}` };
  if (result.outcome === "pass") return { ...result, outcome: "fail", detail: "passes where the test list expects an error" };
  return result;
}

/**
 * The frame buffer as VICE's screenshots frame it: `width` x `height` colour indices whose pixel (32,
 * `topLeftY`) is VIC X 24 on raster line 51 (the top-left character; `topLeftY` is 35 on PAL, 23 on NTSC).
 * Pixels outside the frame buffer (an NTSC frame does not cover a reference's last rows) are 0, and 0 in
 * `covered` when it is given (1 elsewhere).
 */
export function vicePicture(c64: C64Session, width = 384, height = 272, topLeftY = 35, covered?: Uint8Array): Uint8Array {
  const frame = c64.frame();
  const columnOf = new Map<number, number>();
  c64.columnX().forEach((x, column) => {
    if (!columnOf.has(x)) columnOf.set(x, column);
  });
  const wrap = c64.x.c64GetXWrap();
  const picture = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const line = 51 + y - topLeftY;
    if (line < 0 || line >= frame.height) continue;
    for (let x = 0; x < width; x++) {
      const column = columnOf.get((((24 + x - 32) % wrap) + wrap) % wrap);
      if (column === undefined) continue;
      picture[y * width + x] = frame.pixels[line * frame.width + column];
      if (covered) covered[y * width + x] = 1;
    }
  }
  return picture;
}

/** Runs one entry's program and compares its result */
async function runTestprogProgram(entry: TestprogEntry, skew: number, options: TestprogRunOptions): Promise<TestprogResult> {
  const id = testprogId(entry);
  const skip = unsupported(entry);
  if (skip) return { entry, id, outcome: "skip", detail: skip };
  const programFile = join(VICE_TESTPROGS, entry.folder, entry.program);
  if (!existsSync(programFile)) return { entry, id, outcome: "skip", detail: "program missing" };

  const c64 = createC64Session(chipFor(entry.options));
  // --- x64sc's `sid-old`/`sid-new` options: the 6581 or the 8580 (otherwise the board's, as x64sc's model has)
  if (entry.options.includes("sid-old")) c64.x.c64SetSidModel(0);
  if (entry.options.includes("sid-new")) c64.x.c64SetSidModel(1);
  options.onSession?.(c64);
  // --- `mountd64:<image>`: the image (beside the program) in drive 8 (DRIVE_1541.md step 6d)
  const d64 = entry.options.find(o => o.startsWith("mountd64:"));
  if (d64) {
    const imageFile = join(VICE_TESTPROGS, entry.folder, d64.slice("mountd64:".length));
    if (!existsSync(imageFile)) return { entry, id, outcome: "skip", detail: "disk image missing" };
    c64.mountD64(readFileSync(imageFile));
  }
  // --- `mountg64:<image>` (step 6g1), `mountp64:<image>` (6g4)
  const gcr = entry.options.find(o => o.startsWith("mountg64:") || o.startsWith("mountp64:"));
  if (gcr) {
    const imageFile = join(VICE_TESTPROGS, entry.folder, gcr.slice("mountg64:".length));
    if (!existsSync(imageFile)) return { entry, id, outcome: "skip", detail: "disk image missing" };
    const image = readFileSync(imageFile);
    c64.mountDisk(gcr.startsWith("mountg64:") ? g64ToGcr(image) : p64ToGcr(image));
  }
  c64.bootToBasic({ maxFrames: 400 });
  if (skew) c64.runCycles(skew); // --- a rerun starts later: another power-line phase
  c64.x.c64SetDebugCart(1);
  // --- x64sc's `-pal`/`-ntsc` give a breadbin's old CIA; `cia-new` the 6526A (C64.md §5)
  c64.x.c64SetCiaModel(entry.options.includes("cia-new") ? 1 : 0);
  c64.autostartPrg(readFileSync(programFile));
  // --- The limit counts from the reset; booting took some of it
  const limit = Math.max(0, entry.timeout - c64.cycles);
  for (let left = limit; left > 0 && !c64.x.c64GetDebugExit(); ) {
    const ran = c64.x.c64RunUntilExit(Math.min(left, 5_000_000));
    left -= ran;
  }
  const exit = c64.x.c64GetDebugExit();
  if (!exit) return { entry, id, outcome: "timeout" };
  const code = exit & 0xff;

  if (entry.type === "exitcode") {
    return { entry, id, outcome: code === 0 ? "pass" : "fail", detail: code === 0 ? undefined : `exit $${code.toString(16)}` };
  }
  if (code !== 0 && code !== 0xff) return { entry, id, outcome: "fail", detail: `exit $${code.toString(16)}` };
  const reference = await readReference(referenceFile(entry));
  if (typeof reference === "string") return { entry, id, outcome: "noref", detail: reference === "no reference" ? undefined : reference };

  const covered = new Uint8Array(reference.width * reference.height);
  const ourPicture = vicePicture(c64, reference.width, reference.height, reference.topLeftY, covered);
  let mismatches = 0;
  let first = "";
  for (let ry = 0; ry < reference.height; ry++) {
    for (let rx = 0; rx < reference.width; rx++) {
      if (!covered[ry * reference.width + rx]) continue;
      const ours = ourPicture[ry * reference.width + rx];
      const theirs = reference.indices[ry * reference.width + rx];
      if (ours !== theirs) {
        if (!mismatches) first = `(${rx},${ry}): ${ours} != ${theirs}`;
        mismatches++;
      }
    }
  }
  const pictures = { width: reference.width, height: reference.height, ours: ourPicture, reference: reference.indices };
  return mismatches
    ? { entry, id, outcome: "fail", detail: `${mismatches} pixels differ, first at ${first}`, pictures }
    : { entry, id, outcome: "pass", pictures };
}

/*
 * The known failures: every entry that fails, with its exact result, pinned so a change to any of them (a
 * failing picture that moves, better or worse, or a failure that turns into a pass) is noticed and reviewed.
 * One line per entry: `<id>\t<outcome>: <detail>`.
 */
export function knownListName(prefix: string): string {
  return `${prefix.replace(/\W+/g, "").toLowerCase()}-testprogs-known.txt`;
}

/** The pinned form of a result */
export function knownResult(result: TestprogResult): string {
  return `${result.outcome}: ${result.detail ?? ""}`;
}

/** The known-failures list of a run's results (the failing and timed-out entries) */
export function knownList(results: TestprogResult[]): string {
  const header = [
    "# The VICE testprogs entries the C64 core fails, with their exact result (COMMODORE_PLAN.md Phase 4d).",
    "# test/c64-hw/vice-testprogs.test.ts pins them: a change to any result fails it until reviewed. Rewrite with",
    "# PIN=1 npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/runViceTestprogs.ts <prefix>"
  ];
  const lines = results.filter(r => r.outcome === "fail" || r.outcome === "timeout").map(r => `${r.id}\t${knownResult(r)}`);
  return [...header, ...lines].join("\n") + "\n";
}
