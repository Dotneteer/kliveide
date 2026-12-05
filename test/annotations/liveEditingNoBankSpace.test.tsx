import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DisassemblyItem } from "@renderer/appIde/disassemblers/common-types";

/*
 * The Disassembly view gives the live editor no bank space while another CPU is selected (the C64's
 * drive 8): editing would resolve a drive row through the computer's paging, so drive 8's $E000 would
 * reach the KERNAL's working copy. With no bank space the row offers no annotation entry, no shortcut
 * stands for one, and running one does nothing.
 */

afterEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
});

async function editingWithoutBankSpace() {
  vi.resetModules();
  vi.doMock("@renderer/core/RendererProvider", () => ({
    useSelector: (selector: (state: any) => unknown) => selector({ emulatorState: {} })
  }));
  vi.doMock("@renderer/appIde/services/AppServicesProvider", () => ({
    useAppServices: () => ({ projectService: { getActiveDocumentHubService: vi.fn() } })
  }));
  vi.doMock("@renderer/core/MainApi", () => ({ useMainApi: () => ({ displayMessageBox: vi.fn() }) }));
  vi.doMock("@renderer/appIde/annotations/activeAnnotationSet", () => ({ useActiveAnnotationSet: () => undefined }));
  vi.doMock("@renderer/appIde/DocumentPanels/Next/annotationEditor/useNexAnnotationEditor", () => ({
    useAnnotationEditorPorts: () => ({})
  }));
  const { useLiveAnnotationEditing } = await import("@renderer/appIde/annotations/useLiveAnnotationEditing");
  const row = { address: 0xe123, opCodes: [0xa9, 0x00], instruction: "lda #$00" } as unknown as DisassemblyItem;
  const { result } = renderHook(() =>
    useLiveAnnotationEditing({ items: [row], decimalView: false, navigateToAddress: () => {} })
  );
  return { editing: result.current, row };
}

describe("live annotation editing with no bank space (another CPU's listing)", () => {
  it("offers no annotation entry on a row", async () => {
    const { editing, row } = await editingWithoutBankSpace();
    expect(editing.menuItemsFor(row)).toEqual([]);
  });

  it("lets no shortcut stand for an entry", async () => {
    const { editing, row } = await editingWithoutBankSpace();
    expect(editing.actionForKey(row, "l", false, false)).toBeUndefined();
    expect(editing.actionForKey(row, "c", false, false)).toBeUndefined();
  });

  it("does nothing when an entry is run anyway", async () => {
    const { editing, row } = await editingWithoutBankSpace();
    await expect(editing.run(row, "local-label")).resolves.toBeUndefined();
    await expect(editing.run(row, "start-rom-annotations")).resolves.toBeUndefined();
  });
});
