import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { LZ80N_SETUP_ERROR_CODE } from "@main/lz80n-integration/lz80n-config";
import { parseLz80nDiagnostics } from "@main/lz80n-integration/lz80n-diagnostics";
import { resolveLz80nExecutable } from "@main/lz80n-integration/lz80n-resolver";
import { Lz80nCompiler } from "@main/lz80n-integration/Lz80nCompiler";
import { createCompilerRegistry } from "@main/compiler-integration/compiler-registry";
import { isInjectableCompilerOutput } from "@renderer/appIde/utils/compiler-utils";
import { replay, replayProject } from "./lz80ncReplay";

let temp: string;
beforeEach(() => (temp = fs.mkdtempSync(path.join(os.tmpdir(), "klive-lz80n-"))));
afterEach(() => fs.rmSync(temp, { recursive: true, force: true }));

function setup(runner = replay(), machineId?: string, settings?: Record<string, unknown>) {
  const project = replayProject(temp, machineId, settings);
  const compiler = new Lz80nCompiler(runner);
  compiler.setAppState(project.state);
  return { ...project, compiler, runner };
}

describe("Lz80nCompiler", () => {
  it("is registered for the lz80n language", () => {
    expect(createCompilerRegistry().getCompiler("lz80n")?.id).toBe("Lz80nCompiler");
  });

  it("builds the .nex under _klive and hands it over as it is", async () => {
    const { compiler, source, project, runner } = setup();
    const result = (await compiler.compileFile(source("hello"))) as any;
    const nex = path.join(project, "_klive", "lz80n", "build", "hello.nex");
    expect(runner.calls).toEqual([[source("hello"), "-o", nex]]);
    expect(runner.cwds).toEqual([path.join(project, "code")]);
    expect(result.errors).toEqual([]);
    expect(isInjectableCompilerOutput(result)).toBeTruthy();
    expect(result.nexConfig).toEqual({ filename: "hello.nex" });
    expect(Buffer.from(result.prebuiltNex).equals(fs.readFileSync(nex))).toBe(true);
    expect(result.entryAddress).toBeGreaterThanOrEqual(0x4000);
    expect(result.segments.reduce((n: number, s: any) => n + s.emittedCode.length, 0)).toBeGreaterThan(1000);
    expect(result.sourceFileList).toEqual([]);
  });

  it("passes -O0 when the project turns the optimisation off", async () => {
    const { compiler, source, runner } = setup(replay(), "zxnext", { optimize: false });
    await compiler.compileFile(source("hello"));
    expect(runner.calls[0].at(-1)).toBe("-O0");
  });

  it("locates errors in the LZ80N source, columns from 0", async () => {
    const { compiler, source } = setup();
    const { errors } = await compiler.compileFile(source("names"));
    expect(errors.map((e) => [e.errorCode, e.filename, e.line, e.startColumn, e.message])).toEqual([
      ["LZ80N", source("names"), 2, 8, "undefined variable `missing`"],
      ["LZ80N", source("names"), 3, 6, "undefined variable `other`"]
    ]);
  });

  it("links an assembler error to the generated assembly and says so", async () => {
    const { compiler, source, project } = setup();
    const { errors } = await compiler.compileFile(source("asm"));
    expect(errors.map((e) => [e.errorCode, e.filename, e.line])).toEqual([
      ["LZ80N-ASM", path.join(project, "_klive", "lz80n", "build", "asm.asm"), 39],
      ["LZ80N-ASM", path.join(project, "_klive", "lz80n", "build", "asm.asm"), 40]
    ]);
    expect(errors[0].message).toBe("unknown instruction `frob` (in the assembly generated from the LZ80N source: frob b)");
  });

  it("checks in a folder of its own and reports only located errors", async () => {
    const { compiler, source, project } = setup();
    expect((await compiler.checkFile(source("names"))).errors).toHaveLength(2);
    expect(fs.existsSync(path.join(project, "_klive", "lz80n", "check"))).toBe(true);
    expect(fs.existsSync(path.join(project, "_klive", "lz80n", "build"))).toBe(false);
    const other = setup(replay(), "sp48");
    expect((await other.compiler.checkFile(other.source("hello"))).errors).toEqual([]);
  });

  it("refuses other machines before running the compiler", async () => {
    const { compiler, source, runner } = setup(replay(), "sp48");
    const { errors } = await compiler.compileFile(source("hello"));
    expect(errors[0].message).toMatch(/ZX Spectrum Next only/);
    expect(runner.calls).toEqual([]);
  });

  it("reports a missing setup with the code the setup link is keyed on", async () => {
    const { compiler, source, executable, runner } = setup();
    fs.rmSync(executable);
    expect((await compiler.compileFile(source("hello"))).errors[0]).toMatchObject({ errorCode: LZ80N_SETUP_ERROR_CODE, line: -1 });
    const unset = new Lz80nCompiler(runner);
    expect((await unset.compileFile(source("hello"))).errors[0].errorCode).toBe(LZ80N_SETUP_ERROR_CODE);
    expect(runner.calls).toEqual([]);
  });

  it("returns every other failure as an error", async () => {
    const message = async (runner: any) => {
      const { compiler, source } = setup(runner);
      return (await compiler.compileFile(source("hello"))).errors[0].message;
    };
    expect(await message(replay({ exitCode: 1, stderr: "/x/hello.asm: Permission denied (os error 13)" }))).toMatch(/Permission denied/);
    expect(await message(replay({ exitCode: 101 }))).toMatch(/exit code 101|wrote/);
    expect(await message(replay({ noNex: true }))).toMatch(/no usable \.nex/);
    expect(await message(async () => ({ stdout: "", stderr: "", timedOut: true }))).toMatch(/60 seconds/);
    expect(await message(async () => ({ stdout: "", stderr: "", timedOut: false, error: "ENOEXEC" }))).toMatch(/ENOEXEC/);
    expect(await message(async () => { throw new Error("boom"); })).toMatch(/boom/);
  });

  it("does not take a stale .nex for the result of a failed build", async () => {
    const { compiler, source, state } = setup();
    await compiler.compileFile(source("hello"));
    const failing = new Lz80nCompiler(replay({ noNex: true }));
    failing.setAppState(state);
    expect((await failing.compileFile(source("hello"))).errors).toHaveLength(1);
  });

  it("puts the compiler's memory note into the build output", async () => {
    const { compiler, source } = setup(replay({ stdout: "wrote x\nnote: this program needs a 2 MB Next" }));
    expect((await compiler.compileFile(source("hello"))).traceOutput).toContain("LZ80N: this program needs a 2 MB Next");
  });
});

describe("parseLz80nDiagnostics", () => {
  it("reads Windows paths and resolves relative ones", () => {
    const [win, rel] = parseLz80nDiagnostics("C:\\p\\my game.lz80n:3:7: error: x\r\nlib/fx.lz80n:1:1: warning: y", "/work");
    expect(win).toMatchObject({ line: 3, startColumn: 6, message: "x" });
    expect(win.filename.endsWith("C:\\p\\my game.lz80n")).toBe(true);
    expect(rel).toMatchObject({ filename: path.resolve("/work", "lib/fx.lz80n"), isWarning: true, errorCode: "LZ80N-W" });
  });

  it("takes an assembler error that names a source position as a normal one", () => {
    expect(parseLz80nDiagnostics("/p/a.lz80n:3:5: error: unknown instruction `frob`\n1 error(s)", "/")).toMatchObject([
      { errorCode: "LZ80N", filename: "/p/a.lz80n", line: 3, startColumn: 4, message: "unknown instruction `frob`" }
    ]);
  });
});

describe("resolveLz80nExecutable", () => {
  const from = (values: Record<string, string>, win = false) => resolveLz80nExecutable({ readSetting: (k) => values[k] }, win);
  it("prefers the executable, then the folder, then nothing", () => {
    expect(from({ "lz80n.executablePath": "C:\\t\\lz80nc.exe", "lz80n.root": "/x" })).toBe("C:/t/lz80nc.exe");
    expect(from({ "lz80n.root": "/x" })).toBe("/x/lz80nc");
    expect(from({ "lz80n.root": "/x" }, true)).toBe("/x/lz80nc.exe");
    expect(from({})).toBe("");
  });
});
