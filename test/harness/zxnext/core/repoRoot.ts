import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * The repo root. Both entry points (vitest and the Vite-SSR runner) start in it; `__dirname` is not
 * reliable under Vite's SSR transform, which is why the frame-diff runner uses `cwd` as well.
 */
export const REPO_ROOT = findRepoRoot(process.cwd());

function findRepoRoot(start: string): string {
  let dir = start;
  while (!existsSync(join(dir, "src/emu/machines/zxNext"))) {
    const parent = resolve(dir, "..");
    if (parent === dir) throw new Error(`Run the visual tests from inside the kliveide repo (cwd: ${start}).`);
    dir = parent;
  }
  return dir;
}
