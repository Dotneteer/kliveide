/*
 * Where the TEC-1G tests find MON3 (`dev/plans/TEC1G_PLAN.md` D2): MON3 is not bundled, so a test takes the image
 * `TEC1G_MON3` names, or the copy `npm run tec1g-roms:fetch` put in `.local/tec1g/mon3.rom`. A test that needs MON3
 * and finds neither is skipped (`describe.skipIf(!tec1gMon3Path())`), as the TEC-1's JMON tests are.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "../../..");

export function tec1gMon3Path(): string | undefined {
  const env = process.env.TEC1G_MON3;
  if (env && existsSync(env)) return env;
  const local = join(ROOT, ".local/tec1g/mon3.rom");
  return existsSync(local) ? local : undefined;
}

export function readTec1gMon3(): Uint8Array {
  const path = tec1gMon3Path();
  if (!path) throw new Error("No MON3 image: run `npm run tec1g-roms:fetch` or set TEC1G_MON3");
  return new Uint8Array(readFileSync(path));
}
