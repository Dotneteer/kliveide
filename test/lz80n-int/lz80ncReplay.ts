import fs from "fs";
import path from "path";
import zlib from "zlib";

import type { AppState } from "@common/state/AppState";
import type { Lz80nRunner } from "@main/lz80n-integration/Lz80nCompiler";

/** An `lz80nc` stand-in that replays a committed fixture (`fixtures/README.md`): CI never runs the compiler. */
export const FIXTURES = path.join(__dirname, "fixtures");

export type Lz80ncReplay = Lz80nRunner & { calls: string[][]; cwds: string[] };

export function replay(over: { stdout?: string; stderr?: string; exitCode?: number; noNex?: boolean } = {}): Lz80ncReplay {
  const calls: string[][] = [];
  const cwds: string[] = [];
  const runner = (async (_exe, args, { cwd }) => {
    calls.push(args);
    cwds.push(cwd);
    const [source, , output] = args;
    const name = path.basename(source, ".lz80n");
    const nex = path.join(FIXTURES, `${name}.nex.gz`);
    const stderrFile = path.join(FIXTURES, `${name}.stderr`);
    const ok = fs.existsSync(nex);
    if (ok && !over.noNex) fs.writeFileSync(output, zlib.gunzipSync(fs.readFileSync(nex)));
    const recorded = fs.existsSync(stderrFile)
      ? fs.readFileSync(stderrFile, "utf8").replaceAll("@SRC@", path.dirname(source)).replaceAll("@OUT@", path.dirname(output))
      : "";
    return {
      exitCode: over.exitCode ?? (ok ? 0 : 1),
      stdout: over.stdout ?? (ok ? `wrote ${output}` : ""),
      stderr: over.stderr ?? recorded,
      timedOut: false
    };
  }) as Lz80ncReplay;
  runner.calls = calls;
  runner.cwds = cwds;
  return runner;
}

/** A project folder under `temp` with the fixture programs, a file standing in for lz80nc, and its app state. */
export function replayProject(temp: string, machineId = "zxnext", settings: Record<string, unknown> = {}) {
  const project = path.join(temp, "project");
  fs.mkdirSync(path.join(project, "code"), { recursive: true });
  for (const file of fs.readdirSync(FIXTURES).filter((f) => f.endsWith(".lz80n"))) {
    fs.copyFileSync(path.join(FIXTURES, file), path.join(project, "code", file));
  }
  const executable = path.join(temp, "lz80nc");
  fs.writeFileSync(executable, "");
  const state = {
    project: { folderPath: project, isKliveProject: true },
    projectSettings: { lz80n: settings },
    userSettings: { lz80n: { executablePath: executable } },
    emulatorState: { machineId }
  } as unknown as AppState;
  return { project, state, executable, source: (name: string) => path.join(project, "code", `${name}.lz80n`) };
}
