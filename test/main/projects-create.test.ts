import fs from "fs";
import os from "os";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { t } from "@common/i18n/i18n";

const getState = vi.fn();
const listBreakpoints = vi.fn();

vi.mock("electron", () => ({
  app: {
    getPath: vi.fn(() => os.tmpdir()),
    getVersion: vi.fn(() => "0.58.0-test")
  },
  BrowserWindow: vi.fn(),
  dialog: {
    showOpenDialog: vi.fn()
  }
}));

vi.mock("@main/main-store", () => ({
  mainStore: {
    dispatch: vi.fn(),
    getState
  }
}));

vi.mock("@messaging/MainToEmuMessenger", () => ({
  getEmuApi: () => ({
    eraseAllBreakpoints: vi.fn(),
    listBreakpoints
  })
}));

vi.mock("@messaging/MainToIdeMessenger", () => ({
  getIdeApi: () => ({
    saveAllBeforeQuit: vi.fn()
  })
}));

vi.mock("@main/settings-utils", () => ({
  appSettings: {},
  getSettingDefinition: vi.fn(() => null),
  saveAppSettings: vi.fn()
}));

vi.mock("@common/machines/machine-registry", () => ({
  getModelConfig: vi.fn((machineId: string, modelId?: string) => ({
    machineId,
    modelId
  })),
  newProjectModelIds: { zxnext: "ks3-30303" }
}));

vi.mock("@main/build", () => ({
  processBuildFile: vi.fn()
}));

vi.mock("@main/file-watcher", () => ({
  fileChangeWatcher: {
    startWatching: vi.fn(),
    stopWatching: vi.fn()
  }
}));

vi.mock("@main/registeredMachines", () => ({
  setMachineType: vi.fn()
}));

describe("createKliveProject", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getState.mockReturnValue({
      emulatorState: {},
      globalSettings: {},
      project: undefined,
      projectSettings: {},
      workspaceSettings: {}
    });
    process.env.PUBLIC = path.join(process.cwd(), "src/public");
  });

  it("writes the project file without waiting for emulator breakpoints", async () => {
    const { createKliveProject } = await import("@main/projects");
    const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));

    listBreakpoints.mockReturnValue(new Promise(() => {}));

    const result = await createKliveProject(
      "spp3e",
      "nofdd",
      "default",
      "Plus2EProject",
      parentFolder
    );

    const projectFile = path.join(parentFolder, "Plus2EProject", "klive.project");
    const projectContents = JSON.parse(fs.readFileSync(projectFile, "utf8"));

    expect(result.errorMessage).toBeUndefined();
    expect(result.path).toBe(path.join(parentFolder, "Plus2EProject"));
    expect(listBreakpoints).not.toHaveBeenCalled();
    expect(projectContents.machineType).toBe("spp3e");
    expect(projectContents.modelId).toBe("nofdd");
    expect(projectContents.builder.roots).toEqual(["code/code.kz80.asm"]);
  });

  it("creates a ZX Spectrum +3E default project without current app state or emulator breakpoints", async () => {
    const { createKliveProject } = await import("@main/projects");
    const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));

    getState.mockReturnValue(undefined);
    listBreakpoints.mockReturnValue(new Promise(() => {}));

    const result = await createKliveProject(
      "spp3e",
      "fdd2",
      undefined as any,
      "Plus3EDefaultProject",
      parentFolder
    );

    const projectFolder = path.join(parentFolder, "Plus3EDefaultProject");
    const projectFile = path.join(projectFolder, "klive.project");
    const projectContents = JSON.parse(fs.readFileSync(projectFile, "utf8"));

    expect(result.errorMessage).toBeUndefined();
    expect(result.path).toBe(projectFolder);
    expect(listBreakpoints).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(projectFolder, "build.ksx"))).toBe(true);
    expect(fs.existsSync(path.join(projectFolder, "code", "code.kz80.asm"))).toBe(true);
    expect(projectContents.machineType).toBe("spp3e");
    expect(projectContents.modelId).toBe("fdd2");
    expect(projectContents.builder.roots).toEqual(["code/code.kz80.asm"]);
  });

  it("creates a ZX Spectrum +2E sjasmplus project from the template", async () => {
    const { createKliveProject } = await import("@main/projects");
    const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));

    const result = await createKliveProject(
      "spp3e",
      "nofdd",
      "sjasmplus",
      "Plus2ESjasmProject",
      parentFolder
    );

    const projectFolder = path.join(parentFolder, "Plus2ESjasmProject");
    const projectFile = path.join(projectFolder, "klive.project");
    const sourceFile = path.join(projectFolder, "code", "code.asm");
    const projectContents = JSON.parse(fs.readFileSync(projectFile, "utf8"));
    const sourceContents = fs.readFileSync(sourceFile, "utf8");

    expect(result.errorMessage).toBeUndefined();
    expect(fs.existsSync(path.join(projectFolder, "build.ksx"))).toBe(true);
    expect(fs.existsSync(sourceFile)).toBe(true);
    expect(sourceContents).toContain("device zxspectrum128");
    expect(sourceContents).not.toContain("zxspectrum+3e");
    expect(projectContents.machineType).toBe("spp3e");
    expect(projectContents.modelId).toBe("nofdd");
    expect(projectContents.builder.roots).toEqual(["code/code.asm"]);
    expect(projectContents.settings.languages.sjasmp).toBe(".asm|.sjasm");
  });

  // --- The C templates of the Spectrum family (`dev/plans/ZX_SPECTRUM_C_TEMPLATES_PLAN.md`; their builds
  // --- are checked against zcc output in `test/z88dk/templates.test.ts`)
  it.each(["sp48", "sp128", "spp3e", "timex", "scorpion", "zxnext"])(
    "creates a %s project from the z88-dk template",
    async (machineId) => {
      const { createKliveProject } = await import("@main/projects");
      const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));

      const result = await createKliveProject(machineId, undefined, "z88-dk", "CProject", parentFolder);

      const projectFolder = path.join(parentFolder, "CProject");
      const projectContents = JSON.parse(fs.readFileSync(path.join(projectFolder, "klive.project"), "utf8"));
      expect(result.errorMessage).toBeUndefined();
      expect(fs.readFileSync(path.join(projectFolder, "code", "main.c"), "utf8")).toContain("int square(int value)");
      expect(fs.readFileSync(path.join(projectFolder, "build.ksx"), "utf8")).toContain('$command("klive.debug")');
      expect(projectContents.machineType).toBe(machineId);
      expect(projectContents.builder.roots).toEqual(["code/main.c"]);
    }
  );

  // --- Issue #1744: v0.70.0 knew the `c64` machine but shipped no template for it, so `newp c64 x`
  // --- failed with a raw "ENOENT ... lstat" error and left an empty project folder behind
  it("refuses a machine without the template and leaves no project folder behind", async () => {
    const { createKliveProject } = await import("@main/projects");
    const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));

    const result = await createKliveProject("nomachine", undefined, "default", "Welcome", parentFolder);

    expect(result.path).toBeUndefined();
    expect(result.errorMessage).toBeDefined();
    expect(result.errorMessage).not.toContain("ENOENT");
    expect(result.errorMessage).toContain("nomachine");
    expect(fs.existsSync(path.join(parentFolder, "Welcome"))).toBe(false);
  });

  it("refuses a template the machine does not have and leaves no project folder behind", async () => {
    const { createKliveProject } = await import("@main/projects");
    const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));

    const result = await createKliveProject("c64", undefined, "nosuchtemplate", "Welcome", parentFolder);

    expect(result.path).toBeUndefined();
    expect(result.errorMessage).not.toContain("ENOENT");
    expect(result.errorMessage).toContain("nosuchtemplate");
    expect(fs.existsSync(path.join(parentFolder, "Welcome"))).toBe(false);
  });

  // --- Issue #1768: the New Project dialog asks before Create, and Create's own refusal is localized
  it("reports an existing project folder before and on Create, and leaves it alone", async () => {
    const { createKliveProject, getExistingProjectFolder } = await import("@main/projects");
    const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));
    const existing = path.join(parentFolder, "Taken");
    fs.mkdirSync(existing);
    fs.writeFileSync(path.join(existing, "keep.txt"), "mine");

    expect(getExistingProjectFolder("Taken", parentFolder)).toBe(existing);
    expect(getExistingProjectFolder("Free", parentFolder)).toBeUndefined();

    const result = await createKliveProject("sp48", undefined, "default", "Taken", parentFolder);

    expect(result.path).toBeUndefined();
    expect(result.errorMessage).toBe(t("messages.project.folderExists", { folder: existing }));
    expect(fs.readdirSync(existing)).toEqual(["keep.txt"]);
  });

  // --- The registry is mocked here; `getModelConfig` of these models is covered by the factory test
  it.each(["plus3-fdd1", "plus2a-es", "plus3-v40-fdd2"])("creates a %s project from the spp3e template", async (modelId) => {
    const { createKliveProject } = await import("@main/projects");
    const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-create-project-"));

    const result = await createKliveProject("spp3e", modelId, "default", "AmstradProject", parentFolder);

    const projectFolder = path.join(parentFolder, "AmstradProject");
    const projectContents = JSON.parse(fs.readFileSync(path.join(projectFolder, "klive.project"), "utf8"));
    expect(result.errorMessage).toBeUndefined();
    expect(fs.existsSync(path.join(projectFolder, "code", "code.kz80.asm"))).toBe(true);
    expect(projectContents.machineType).toBe("spp3e");
    expect(projectContents.modelId).toBe(modelId);
  });
});
