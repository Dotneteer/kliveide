import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = new Map<string, string | Uint8Array>();
const read = vi.fn(async (file: string) => {
  if (!disk.has(file)) throw new Error("File does not exist");
  return disk.get(file);
});
const save = vi.fn(async (file: string, contents: string | Uint8Array) => void disk.set(file, contents));
const emuApi = { scrollBreakpoints: vi.fn(async () => {}), normalizeBreakpoints: vi.fn(async () => {}) };

vi.mock("@common/messaging/MainApi", () => ({
  createMainApi: () => ({ readTextFile: read, readBinaryFile: read, saveTextFile: save, saveBinaryFile: save })
}));
vi.mock("@common/messaging/EmuApi", () => ({ createEmuApi: () => emuApi }));

import { createProjectService } from "@renderer/appIde/services/ProjectService";
import { setEditorModelAccess } from "@renderer/features/editor/editorModelCache";
import { getExternalTextChange, splitLines } from "@renderer/features/editor/externalTextChange";
import { CODE_EDITOR, BIN_VIEWER } from "@state/common-ids";

const FILE = "/p/code/a.asm";
const BIN = "/p/a.bin";
const models = new Map<string, string>();

function setup() {
  const store = { getState: () => ({}), subscribe: vi.fn(), dispatch: vi.fn() } as any;
  const service = createProjectService(store, {} as any);
  return { service, hub: service.createDocumentHubService() };
}

const nodeOf = (fullPath: string, isBinary = false) =>
  ({
    fullPath,
    name: fullPath.split("/").pop(),
    projectPath: fullPath.slice(3),
    isBinary,
    editor: isBinary ? BIN_VIEWER : CODE_EDITOR
  }) as any;

beforeEach(() => {
  disk.clear();
  models.clear();
  vi.clearAllMocks();
  disk.set(FILE, "one\ntwo\nthree");
  // --- What the editor does with its kept models, without Monaco
  setEditorModelAccess({
    drop: (path) => void models.delete(path),
    update: (path, contents) => {
      if (!models.has(path)) return undefined;
      const change = getExternalTextChange(splitLines(models.get(path)!), splitLines(contents));
      models.set(path, contents);
      return change;
    }
  });
});

async function open(service: any, hub: any, file = FILE, isBinary = false) {
  const doc = await service.getDocumentForProjectNode(nodeOf(file, isBinary));
  await hub.openDocument(doc, undefined, false);
  if (typeof doc.contents === "string") models.set(file, doc.contents);
  return doc;
}

describe("ProjectService.syncFilesWithDisk", () => {
  it("reloads an open document another program changed, and moves the breakpoints below", async () => {
    const { service, hub } = setup();
    const doc = await open(service, hub);
    disk.set(FILE, "one\nnew\ntwo\nthree");
    await service.syncFilesWithDisk([FILE]);
    expect(doc.contents).toBe("one\nnew\ntwo\nthree");
    expect(models.get(FILE)).toBe(doc.contents);
    expect(doc.editVersionCount).toBe(doc.savedVersionCount);
    expect(emuApi.scrollBreakpoints).toHaveBeenCalledWith(
      { resource: "code/a.asm", line: 2 }, 1, undefined, undefined
    );
    expect(emuApi.normalizeBreakpoints).toHaveBeenCalledWith("code/a.asm", 4);
    expect(save).not.toHaveBeenCalled();
  });

  it("removes the breakpoints of removed lines", async () => {
    const { service, hub } = setup();
    await open(service, hub);
    disk.set(FILE, "one\nthree");
    await service.syncFilesWithDisk([FILE]);
    expect(emuApi.scrollBreakpoints).toHaveBeenCalledWith({ resource: "code/a.asm", line: 3 }, -1, 2, 3);
  });

  it("reloads a document in a background tab", async () => {
    const { service, hub } = setup();
    const doc = await open(service, hub);
    disk.set("/p/b.asm", "b");
    await open(service, hub, "/p/b.asm");
    disk.set(FILE, "changed");
    await service.syncFilesWithDisk([FILE]);
    expect(doc.contents).toBe("changed");
    expect(models.get(FILE)).toBe("changed");
  });

  it("leaves Klive's own saves alone", async () => {
    const { service, hub } = setup();
    const doc = await open(service, hub);
    doc.contents = "typed";
    await service.saveFileContent(FILE, "typed");
    const reload = vi.spyOn(hub, "reloadDocument");
    await service.syncFilesWithDisk([FILE]);
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps unsaved edits, also the ones typed while the file is read", async () => {
    const { service, hub } = setup();
    const doc = await open(service, hub);
    disk.set(FILE, "outside");
    const syncing = service.syncFilesWithDisk([FILE]);
    doc.contents = "typed";
    doc.editVersionCount!++;
    await syncing;
    await service.syncFilesWithDisk([FILE]);
    expect(doc.contents).toBe("typed");
  });

  it("keeps an open document whose file was deleted", async () => {
    const { service, hub } = setup();
    const doc = await open(service, hub);
    disk.delete(FILE);
    await service.syncFilesWithDisk([FILE]);
    expect(doc.contents).toBe("one\ntwo\nthree");
  });

  it("reads a closed file again when it is reopened", async () => {
    const { service, hub } = setup();
    await open(service, hub);
    await open(service, hub, FILE);
    disk.set("/p/b.asm", "b");
    await open(service, hub, "/p/b.asm");
    await hub.closeDocument(FILE);
    disk.set(FILE, "changed");
    await service.syncFilesWithDisk([FILE]);
    expect(models.has(FILE)).toBe(false);
    expect((await service.getDocumentForProjectNode(nodeOf(FILE))).contents).toBe("changed");
  });

  it("keeps the editor model of a closed file that did not change", async () => {
    const { service, hub } = setup();
    await open(service, hub);
    disk.set("/p/b.asm", "b");
    await open(service, hub, "/p/b.asm");
    await hub.closeDocument(FILE);
    await service.syncFilesWithDisk([FILE]);
    expect(models.has(FILE)).toBe(true);
  });

  it("reads a file again whose preview tab another file took", async () => {
    const { service, hub } = setup();
    await hub.openDocument(await service.getDocumentForProjectNode(nodeOf(FILE)));
    disk.set("/p/b.asm", "b");
    await hub.openDocument(await service.getDocumentForProjectNode(nodeOf("/p/b.asm")));
    expect(hub.isOpen(FILE)).toBe(false);
    disk.set(FILE, "changed");
    await service.syncFilesWithDisk([FILE]);
    expect((await service.getDocumentForProjectNode(nodeOf(FILE))).contents).toBe("changed");
  });

  it("reloads a binary document only when its bytes differ from the last read or save", async () => {
    const { service, hub } = setup();
    disk.set(BIN, new Uint8Array([1, 2]));
    const doc = await open(service, hub, BIN, true);
    await service.saveFileContent(BIN, new Uint8Array([3, 4]));
    const reload = vi.spyOn(hub, "reloadDocument");
    disk.set(BIN, new Uint8Array([3, 4]));
    await service.syncFilesWithDisk([BIN]);
    expect(reload).not.toHaveBeenCalled();
    disk.set(BIN, new Uint8Array([5]));
    await service.syncFilesWithDisk([BIN]);
    expect(doc.contents).toEqual(new Uint8Array([5]));
  });

  it("checks only the files named, and all of them without names", async () => {
    const { service, hub } = setup();
    const doc = await open(service, hub);
    disk.set(FILE, "changed");
    await service.syncFilesWithDisk(["/p/other.asm"]);
    expect(doc.contents).toBe("one\ntwo\nthree");
    await service.syncFilesWithDisk();
    expect(doc.contents).toBe("changed");
  });
});
