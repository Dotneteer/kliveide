import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatRomSidecar } from "@common/roms/romAnnotationTools";

/*
 * The ROM annotation editor (`dev/plans/ROM_ANNOTATION_EDITING_PLAN.md` R4, R7, §4.1): a selected ROM
 * sidecar is matched to its ROM, its pages open as bank documents that edit it, and a file with no
 * matching ROM is only a message.
 */

const ROMS = join(__dirname, "../../src/public/roms");
const SHIPPED_TEXT = readFileSync(join(ROMS, "sp48.rom.dis"), "utf8");
const WORKING = "/home/me/Klive/RomAnnotations/sp48.rom.dis";

/**
 * A working copy still being authored, made from the shipped sidecar (which is at level 2): the
 * labels below $0100 are gone, so their targets need labels again (level 0), and the labels from
 * $3800 on have lost their synopses.
 */
const SPARSE_TEXT = (() => {
  const raw = JSON.parse(SHIPPED_TEXT);
  const bank = raw.banks["0"];
  const dropped = new Set<number>();
  bank.localLabels = bank.localLabels.filter((label: { value: number }) => {
    if (label.value >= 0x0100) return true;
    dropped.add(label.value);
    return false;
  });
  for (const key of Object.keys(bank.lineAnnotations)) {
    const offset = Number(key);
    if (dropped.has(offset) || offset >= 0x3800) delete bank.lineAnnotations[key].synopsis;
    if (Object.keys(bank.lineAnnotations[key]).length === 0) delete bank.lineAnnotations[key];
  }
  for (const key of Object.keys(raw.provenance)) {
    const [, offset, kind] = key.split(":");
    if ((kind === "label" && dropped.has(Number(offset))) || (kind === "line" && !bank.lineAnnotations[offset])) {
      delete raw.provenance[key];
    }
  }
  raw.level = 0;
  return formatRomSidecar(raw);
})();

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.restoreAllMocks();
});

async function renderEditor(path: string, files: Record<string, string>) {
  vi.resetModules();
  const opened: any[] = [];
  const executeCommand = vi.fn(async () => ({ success: true }));
  const projectService = {
    readFileContent: vi.fn(async (file: string) => {
      if (files[file] === undefined) throw new Error("File does not exist");
      return files[file];
    }),
    saveFileContent: vi.fn(async () => {})
  };
  vi.doMock("@renderer/appIde/services/AppServicesProvider", () => ({
    useAppServices: () => ({ projectService, ideCommandsService: { executeCommand } })
  }));
  vi.doMock("@renderer/appIde/services/DocumentServiceProvider", () => ({
    useDocumentHubService: () => ({})
  }));
  const mainApi = {
    showItemInFolder: vi.fn(async () => {}),
    readTextFile: vi.fn(async (file: string) => readFileSync(join(ROMS, file.replace(/^roms\//, "")), "utf8")),
    readBinaryFile: vi.fn(async (file: string) => {
      if (file.startsWith("roms/")) return new Uint8Array(readFileSync(join(ROMS, file.slice(5))));
      throw new Error("no such file");
    })
  };
  vi.doMock("@renderer/core/MainApi", () => ({ useMainApi: () => mainApi }));
  vi.doMock("@renderer/core/RendererProvider", () => ({
    useSelector: (selector: (state: any) => unknown) => selector({ isWindows: false })
  }));
  vi.doMock("@renderer/controls/Icon", () => ({
    Icon: ({ iconName }: { iconName: string }) => <span data-icon={iconName} />
  }));
  vi.doMock("@renderer/controls/IconButton", () => ({
    SmallIconButton: ({ title, clicked }: { title?: string; clicked?: () => void }) => (
      <button onClick={clicked}>{title}</button>
    )
  }));
  // --- The overlay scrollbars need the theme provider; the panes' content is what is tested
  vi.doMock("@renderer/controls/ScrollViewer", () => ({
    default: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  }));
  vi.doMock("@renderer/core/EmuApi", () => ({
    useEmuApi: () => ({ getRomSources: async () => ({}) })
  }));
  vi.doMock("@renderer/features/memory/StaticMemoryDump", () => ({
    openStaticMemoryDump: vi.fn(async (...args: any[]) => {
      opened.push(args);
    })
  }));
  const { resetRomAnnotationCachesForTests } = await import("@renderer/appIde/annotations/romAnnotationLoader");
  resetRomAnnotationCachesForTests();
  const { createRomAnnotationEditorPanel } = await import(
    "@renderer/appIde/DocumentPanels/Rom/RomAnnotationEditorPanel"
  );
  render(
    createRomAnnotationEditorPanel({
      document: { id: "x", name: "x", type: "RomAnnotationEditor" } as any,
      viewState: { sidecarPath: path }
    })
  );
  return { opened, mainApi, executeCommand };
}

describe("the ROM annotation editor", () => {
  it("lists a working copy's pages, says it is ready to ship, and opens a page to edit", async () => {
    const { opened } = await renderEditor(WORKING, { [WORKING]: SHIPPED_TEXT });
    await waitFor(() => expect(screen.getByText(/Ready to ship · level/)).toBeInTheDocument());
    expect(screen.getByText("Working copy — edits are written here")).toBeInTheDocument();
    expect(screen.getByText("Working copy")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "To label" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Disassembly" }));
    await waitFor(() => expect(opened).toHaveLength(1));
    const [, id, , bytes, options] = opened[0];
    expect(id).toBe(`rom:${WORKING}:0`);
    expect(bytes.length).toBe(0x4000);
    expect(options).toMatchObject({
      disassemblyEnabled: true,
      disassOffset: 0,
      viewMode: "disassembly",
      annotationPath: WORKING,
      annotationBank: 0,
      annotationMachine: "rom",
      disassemblyFlavor: "rom",
      romPageKind: "sp48-basic"
    });
    expect(options.annotationReadOnly).toBeUndefined();
  });

  it("counts a page's unlabelled targets and steps to the next one", async () => {
    const { opened } = await renderEditor(WORKING, { [WORKING]: SPARSE_TEXT });
    // --- The sparse working copy is at level 0: 17 call and jump targets have no label yet
    expect(await screen.findByText("17")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Level 0 of 2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "next $0008" }));
    await waitFor(() => expect(opened).toHaveLength(1));
    expect(opened[0][4]).toMatchObject({ viewMode: "disassembly", topAddress: 8 });
    // --- The link moves on to the following target
    expect(await screen.findByRole("button", { name: "next $0010" })).toBeInTheDocument();
  });

  it("explains the level in a hover card wherever a level is shown", async () => {
    await renderEditor(WORKING, { [WORKING]: SPARSE_TEXT });
    const meter = await screen.findByRole("img", { name: "Level 0 of 2" });

    // --- A page's meter: its level, and what levels 1 and 2 still need
    fireEvent.mouseEnter(meter.parentElement!);
    const pageCard = await screen.findByRole("tooltip");
    expect(pageCard).toHaveTextContent("Page 0 · level 0");
    expect(pageCard).toHaveTextContent("17 call and jump targets have no label");
    expect(pageCard).toHaveTextContent("7 labels have no synopsis");
    expect(pageCard.querySelector('[data-state="next"]')).toHaveTextContent("Level 1");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

    // --- The column head explains the levels without measuring anything
    fireEvent.mouseEnter(screen.getByRole("columnheader", { name: "Completeness" }));
    const legend = await screen.findByRole("tooltip");
    expect(legend).toHaveTextContent("Completeness levels");
    expect(legend.querySelectorAll('[data-state="legend"]')).toHaveLength(3);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

    // --- The readiness chip and "records level": the whole file
    for (const anchor of [screen.getByText(/Ready to ship · level/), screen.getByText(/^records level/)]) {
      fireEvent.mouseEnter(anchor.closest("span")!);
      const fileCard = await screen.findByRole("tooltip");
      expect(fileCard).toHaveTextContent("measured 0 · records 0");
      fireEvent.keyDown(document, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    }
    expect(screen.getByRole("columnheader", { name: "Completeness" })).not.toHaveAttribute("title");
  });

  it("reveals the working copy in the file manager, from beside its name", async () => {
    const { mainApi } = await renderEditor(WORKING, { [WORKING]: SHIPPED_TEXT });
    fireEvent.click(await screen.findByRole("button", { name: "Reveal in Finder" }));
    expect(mainApi.showItemInFolder).toHaveBeenCalledWith(WORKING);
  });

  it("lists the problems that keep a file from being shipped", async () => {
    const raw = JSON.parse(SHIPPED_TEXT);
    raw.provenance["0:1:label"] = "observed";
    await renderEditor(WORKING, { [WORKING]: JSON.stringify(raw) });
    const chip = await screen.findByText(/problems? · level/);
    fireEvent.click(chip);
    expect(screen.getByText(/not in the format/)).toBeInTheDocument();
    expect(screen.getByText(/0:1:label/)).toBeInTheDocument();
  });

  it("shows a shipped sidecar read-only", async () => {
    const { opened } = await renderEditor("roms/sp48.rom.dis", {});
    await screen.findByText(/Shipped sidecar — read-only/);
    expect(screen.getByText("Read-only")).toBeInTheDocument();
    expect(screen.queryByText("New entries are recorded as")).not.toBeInTheDocument();
    // --- Nothing to step through in a file that cannot be edited
    expect(screen.queryByRole("button", { name: /^next \$/ })).not.toBeInTheDocument();
    // --- `roms/…` is relative to Klive's own folder: nothing on disk to reveal
    expect(screen.queryByRole("button", { name: /^Reveal in/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Disassembly" }));
    await waitFor(() => expect(opened).toHaveLength(1));
    expect(opened[0][4]).toMatchObject({ annotationPath: "roms/sp48.rom.dis", annotationReadOnly: true });
  });

  // --- A 6502 page is listed at the address it runs at, which the sidecar's 16K offsets cannot all name
  for (const [file, base] of [
    ["c64-basic-901226-01", 0xa000],
    ["c64-kernal-901227-03", 0xe000],
    ["1541-dos-325302-01-901229-05", 0xc000]
  ] as const) {
    it(`opens ${file} at $${base.toString(16).toUpperCase()}`, async () => {
      const { opened } = await renderEditor(`roms/commodore/${file}.rom.dis`, {});
      fireEvent.click(await screen.findByRole("button", { name: "Disassembly" }));
      await waitFor(() => expect(opened).toHaveLength(1));
      expect(opened[0][4]).toMatchObject({ disassOffset: base, romPageKind: expect.any(String) });
    });
  }

  it("names and opens a 6502 page's next target at its run address", async () => {
    const raw = JSON.parse(readFileSync(join(ROMS, "commodore/c64-kernal-901227-03.rom.dis"), "utf8"));
    const bank = raw.banks["0"];
    // --- IOINIT_BODY ($FDA3) is a jump target: without its label it is the page's next one to name
    const dropped = bank.localLabels.find((label: { value: number }) => label.value === 0x1da3);
    expect(dropped).toBeDefined();
    bank.localLabels = bank.localLabels.filter((label: { value: number }) => label !== dropped);
    delete bank.lineAnnotations[String(0x1da3)]?.synopsis;
    delete raw.provenance[`0:${0x1da3}:label`];
    if (bank.lineAnnotations[String(0x1da3)] && !Object.keys(bank.lineAnnotations[String(0x1da3)]).length) {
      delete bank.lineAnnotations[String(0x1da3)];
      delete raw.provenance[`0:${0x1da3}:line`];
    }
    raw.level = 0;
    const working = "/home/me/Klive/RomAnnotations/commodore/c64-kernal-901227-03.rom.dis";
    const { opened } = await renderEditor(working, { [working]: formatRomSidecar(raw) });
    fireEvent.click(await screen.findByRole("button", { name: "next $FDA3" }));
    await waitFor(() => expect(opened).toHaveLength(1));
    expect(opened[0][4]).toMatchObject({ disassOffset: 0xe000, topAddress: 0xfda3 });
  });

  it("offers a working copy of a shipped sidecar", async () => {
    const { executeCommand } = await renderEditor("roms/sp48.rom.dis", {});
    fireEvent.click(await screen.findByRole("button", { name: "Make working copy" }));
    expect(executeCommand).toHaveBeenCalledWith("rom-ann-new sp48.rom");
  });

  it("is only a message when no ROM matches the file", async () => {
    const raw = JSON.parse(SHIPPED_TEXT);
    raw.pages["0"].crc32 = "00000000";
    await renderEditor("/home/me/Klive/RomAnnotations/odd.rom.dis", {
      "/home/me/Klive/RomAnnotations/odd.rom.dis": JSON.stringify(raw)
    });
    expect(await screen.findByText(/No ROM matches odd\.rom\.dis: no ROM page has CRC 00000000/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Disassembly" })).not.toBeInTheDocument();
  });

  it("refuses a file that is not a ROM sidecar", async () => {
    const path = "/home/me/Klive/RomAnnotations/game.rom.dis";
    await renderEditor(path, { [path]: JSON.stringify({ schemaVersion: 3, machine: "sp48", banks: {} }) });
    expect(await screen.findByText(/is not a ROM annotation file/)).toBeInTheDocument();
  });
});
