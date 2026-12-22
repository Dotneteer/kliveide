export type WasmCompilerRun = (
  command: string,
  args: string[],
  options: { cwd: string; stdio: "inherit" }
) => { status: number | null; error?: Error };

export type BuildMbc2WasmOptions = {
  compiler?: string;
  optimization?: string;
  outputPath?: string;
  run?: WasmCompilerRun;
};

export type Mbc2WasmBuild = {
  compiler: string;
  args: string[];
  optimization: string;
  exports: string[];
  source: string;
  sources: string[];
  output: string;
};

export const source: string;
export const output: string;
export const outputRelative: string;
export const buildLockPath: string;
export const packagedArtifactRelative: string;
export const packagedResourceDirectory: string;
export const productionOutput: string;
export const productionOutputRelative: string;
export const productionExports: string[];
export const wasmDistDirectory: string;
export const wasmDistDirectoryRelative: string;
export const MBC2_WASM_MEMORY_BYTES: number;

export function buildMbc2Wasm(options?: BuildMbc2WasmOptions): Mbc2WasmBuild;
export function waitForMbc2WasmBuildLock(timeoutMs?: number): void;
