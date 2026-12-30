import fs from "fs";
import path from "path";
import zlib from "zlib";

import type { AppState } from "@common/state/AppState";
import type { Lz80nRunner } from "@main/lz80n-integration/Lz80nCompiler";

/** An `lz80nc` stand-in that replays a committed fixture (`fixtures/README.md`): CI never runs the compiler. */
export const FIXTURES = path.join(__dirname, "fixtures");

export type Lz80ncReplay = Lz80nRunner & { calls: string[][]; cwds: string[] };

type ReplayOptions = {
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  noNex?: boolean;
  /** The version `lz80nc` says it is; "" says nothing. */
  version?: string;
  /** Changes the debug file before it is written; undefined writes none. */
  debugFile?: (text: string) => string | undefined;
};

/** `calls` leaves out the `--version` question. */
export function replay(over: ReplayOptions = {}): Lz80ncReplay {
  const version = over.version ?? "2.2.0";
  const calls: string[][] = [];
  const cwds: string[] = [];
  const runner = (async (_exe, args, { cwd }) => {
    if (args[0] === "--version") return { exitCode: 0, stdout: version && `lz80nc ${version}`, stderr: "", timedOut: false };
    calls.push(args);
    cwds.push(cwd);
    const source = args[0];
    const checkOnly = args.includes("--check");
    const output = checkOnly ? "" : args[2];
    const name = path.basename(source, ".lz80n");
    const nex = path.join(FIXTURES, `${name}.nex.gz`);
    const old = path.join(FIXTURES, `${name}-${version}.stderr`);
    const stderrFile = fs.existsSync(old) ? old : path.join(FIXTURES, `${name}.stderr`);
    const ok = fs.existsSync(nex);
    if (ok && !over.noNex && !checkOnly) fs.writeFileSync(output, zlib.gunzipSync(fs.readFileSync(nex)));
    if (ok && args.includes("--debug")) {
      // --- lz80nc writes real paths
      const folder = fs.realpathSync(path.dirname(source)).replaceAll("\\", "/");
      const text = fs.readFileSync(path.join(FIXTURES, `${name}.dbg.json`), "utf8").replaceAll("@SRC@", folder);
      const debugFile = over.debugFile ? over.debugFile(text) : text;
      if (debugFile !== undefined) fs.writeFileSync(output.replace(/\.nex$/, ".dbg.json"), debugFile);
    }
    const recorded = fs.existsSync(stderrFile)
      ? fs.readFileSync(stderrFile, "utf8").replaceAll("@SRC@", path.dirname(source)).replaceAll("@OUT@", path.dirname(output))
      : "";
    return {
      exitCode: over.exitCode ?? (ok ? 0 : 1),
      stdout: over.stdout ?? (ok && !checkOnly ? `wrote ${output}` : ""),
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
  fs.cpSync(path.join(FIXTURES, "lib"), path.join(project, "code", "lib"), { recursive: true });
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
