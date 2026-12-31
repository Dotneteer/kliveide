import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { NPL_EDITOR, NXP_EDITOR, PAL_EDITOR } from "@common/state/common-ids";
import { renderWithProviders } from "../react-test-utils";

/*
 * The palette files' panel, from the file's bytes to the bytes it writes.
 */

const setDocumentViewState = vi.fn();
const saveFileContent = vi.fn().mockResolvedValue(undefined);

vi.mock("@renderer/appIde/services/DocumentServiceProvider", () => ({
  useDocumentHubService: () => ({ setDocumentViewState })
}));
vi.mock("@renderer/appIde/services/AppServicesProvider", () => ({
  useAppServices: () => ({ projectService: { saveFileContent } })
}));

const { createPalFileEditorPanel } = await import(
  "@renderer/appIde/DocumentPanels/Next/PalFileEditorPanel"
);

/** 256 two-byte entries, each different, with every reserved bit clear */
const fullPalette = () => {
  const bytes = new Uint8Array(512);
  for (let i = 0; i < 256; i++) {
    bytes[i * 2] = i;
    bytes[i * 2 + 1] = i & 0x01;
  }
  return bytes;
};

const open = async (type: string, contents: Uint8Array, viewState: any = {}) => {
  const document = { id: "/project/file", type } as any;
  const result = renderWithProviders(
    createPalFileEditorPanel({ document, contents, viewState, apiLoaded: () => {} } as any)
  );
  await act(async () => {});
  return result.container;
};

const allowEditing = () => screen.getByRole("checkbox") as HTMLInputElement;

/** Opens a file ready to edit: an `.nxp` file needs its option turned on */
const openForEditing = async (type: string, contents: Uint8Array) => {
  await open(type, contents);
  if (type === NXP_EDITOR) fireEvent.click(allowEditing());
};

const cell = (index: number) =>
  screen.getByLabelText(`$${index.toString(16).toUpperCase().padStart(2, "0")}`);

/** Click a level on a channel's scale; the selected entry takes it */
const setLevel = (channel: "Red" | "Green" | "Blue", level: number) =>
  fireEvent.click(within(screen.getByText(channel).parentElement!).getByText(String(level)));

const lastSaved = () => saveFileContent.mock.calls.at(-1)![1] as Uint8Array;

beforeEach(() => {
  // --- The editor focuses its toolbar from a timer, which must not outlive a test
  vi.useFakeTimers();
  saveFileContent.mockClear();
  setDocumentViewState.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Palette files: undo and redo", () => {
  it.each([PAL_EDITOR, NPL_EDITOR, NXP_EDITOR])("%s: write the file as an edit does", async (type) => {
    const original = fullPalette();
    await openForEditing(type, original);
    fireEvent.click(cell(0x10));
    setLevel("Red", 7);
    expect(saveFileContent).toHaveBeenCalledTimes(1);
    const edited = lastSaved();
    expect(edited).not.toEqual(original);

    fireEvent.click(screen.getByLabelText("Undo"));
    expect(saveFileContent).toHaveBeenCalledTimes(2);
    expect(lastSaved()).toEqual(original);

    fireEvent.click(screen.getByLabelText("Redo"));
    expect(saveFileContent).toHaveBeenCalledTimes(3);
    expect(lastSaved()).toEqual(edited);
  });

  it("a new edit drops the undone ones", async () => {
    const original = fullPalette();
    await open(PAL_EDITOR, original);
    fireEvent.click(cell(0x10));
    setLevel("Red", 7);
    fireEvent.click(screen.getByLabelText("Undo"));
    fireEvent.click(cell(0x20));
    setLevel("Green", 7);
    const edited = lastSaved();

    // --- One step back is the original file; the undone red is in neither direction
    fireEvent.click(screen.getByLabelText("Undo"));
    expect(lastSaved()).toEqual(original);
    const saves = saveFileContent.mock.calls.length;
    fireEvent.click(screen.getByLabelText("Undo"));
    expect(saveFileContent).toHaveBeenCalledTimes(saves);
    fireEvent.click(screen.getByLabelText("Redo"));
    expect(lastSaved()).toEqual(edited);
  });

  it("a new transparency colour drops the undone one", async () => {
    await open(NPL_EDITOR, new Uint8Array([...fullPalette(), 0xe3]));
    const pressT = () => fireEvent.keyDown(screen.getByRole("grid").parentElement!, { code: "KeyT" });
    fireEvent.click(cell(0x20));
    pressT();
    fireEvent.click(screen.getByLabelText("Undo"));
    fireEvent.click(cell(0x30));
    pressT();
    fireEvent.click(screen.getByLabelText("Undo"));
    expect(lastSaved()[512]).toBe(0xe3);
    fireEvent.click(screen.getByLabelText("Redo"));
    expect(lastSaved()[512]).toBe(0x30);
  });

  it("write the transparency colour they restore", async () => {
    await open(NPL_EDITOR, new Uint8Array([...fullPalette(), 0xe3]));
    fireEvent.click(cell(0x20));
    fireEvent.keyDown(screen.getByRole("grid").parentElement!, { code: "KeyT" });
    expect(lastSaved()[512]).toBe(0x20);

    fireEvent.click(screen.getByLabelText("Undo"));
    expect(lastSaved()[512]).toBe(0xe3);

    fireEvent.click(screen.getByLabelText("Redo"));
    expect(lastSaved()[512]).toBe(0x20);
  });
});

describe(".nxp files", () => {
  const swatches = () => screen.queryAllByRole("gridcell");
  const colour = (index: number) => cell(index).style.backgroundColor;

  /** The first entries of a Gfx2Next palette: black, then white */
  const gfx2NextPalette = () => {
    const contents = new Uint8Array(512);
    contents.set([0x00, 0x00, 0xff, 0x01]);
    return contents;
  };

  it("512 bytes: opens read-only, and says what editing does", async () => {
    await open(NXP_EDITOR, gfx2NextPalette());
    expect(swatches().length).toBe(256);
    expect(colour(0)).toBe("rgb(0, 0, 0)");
    expect(colour(1)).toBe("rgb(255, 255, 255)");
    expect(screen.getByText("Read-only")).toBeTruthy();
    expect(allowEditing().checked).toBe(false);
    expect(screen.getByText(/^Allow editing/).textContent).toContain("saved to the file");
    expect(screen.queryByLabelText("Undo")).toBeNull();
    fireEvent.click(cell(3));
    fireEvent.doubleClick(cell(3));
    expect(saveFileContent).not.toHaveBeenCalled();
  });

  it("512 bytes: the option opens the editor, without a transparency colour, and closes it", async () => {
    await open(NXP_EDITOR, gfx2NextPalette());
    fireEvent.click(allowEditing());
    expect(screen.getByLabelText("Undo")).toBeTruthy();
    expect(screen.queryByText("Transparency Color:")).toBeNull();
    expect(screen.queryByText("Read-only")).toBeNull();
    expect(allowEditing().checked).toBe(true);
    // --- Allowing it writes nothing yet
    expect(saveFileContent).not.toHaveBeenCalled();

    fireEvent.click(cell(0));
    setLevel("Red", 7);
    expect(saveFileContent).toHaveBeenCalledTimes(1);
    fireEvent.click(allowEditing());
    expect(screen.getByText("Read-only")).toBeTruthy();
    expect(screen.queryByLabelText("Undo")).toBeNull();
    expect(colour(0)).toBe("rgb(255, 0, 0)");
  });

  it("512 bytes: editing survives a tab switch, but not a restart", async () => {
    await open(NXP_EDITOR, gfx2NextPalette());
    fireEvent.click(allowEditing());
    const viewState = setDocumentViewState.mock.calls.at(-1)![1];
    cleanup();
    await open(NXP_EDITOR, gfx2NextPalette(), viewState);
    expect(allowEditing().checked).toBe(true);
    cleanup();
    // --- A view state the workspace saved in an earlier session
    await open(NXP_EDITOR, gfx2NextPalette(), { ...viewState, editingSession: viewState.editingSession - 1 });
    expect(allowEditing().checked).toBe(false);
  });

  it.each([PAL_EDITOR, NPL_EDITOR])("%s: still opens ready to edit, without the option", async (type) => {
    await open(type, fullPalette());
    expect(screen.getByLabelText("Undo")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("512 bytes: an edit changes only its entry's two bytes", async () => {
    // --- Every byte is set, the reserved bits of the other entries included
    const original = Uint8Array.from({ length: 512 }, (_, i) => (i * 7 + 3) & 0xff);
    await openForEditing(NXP_EDITOR, original);
    fireEvent.click(cell(0x42));
    setLevel("Green", ((original[0x84] >> 2) & 0x07) ^ 0x07);
    const saved = lastSaved();
    expect(saved.length).toBe(512);
    const changed = [...saved.keys()].filter((i) => saved[i] !== original[i]);
    expect(changed).toContain(0x84);
    expect(changed.every((i) => i === 0x84 || i === 0x85)).toBe(true);
    expect(saved[0x84]).toBe(original[0x84] ^ 0x1c);
  });

  it("256 bytes: shows 256 RGB332 colours read-only", async () => {
    await open(NXP_EDITOR, Uint8Array.from({ length: 256 }, (_, i) => i));
    expect(swatches().length).toBe(256);
    // --- The lowest blue bit is the OR of the two in the byte: blue levels 0, 3, 5, 7
    expect([0, 1, 2, 3].map(colour)).toEqual([
      "rgb(0, 0, 0)",
      "rgb(0, 0, 109)",
      "rgb(0, 0, 182)",
      "rgb(0, 0, 255)"
    ]);
    expect(screen.getByText("Read-only")).toBeTruthy();
    expect(screen.getByText("8-bit palette (RGB332)")).toBeTruthy();
  });

  it("32 bytes: shows one row of 16 colours read-only", async () => {
    const contents = new Uint8Array(32);
    contents.set([0xe0, 0x00], 30);
    await open(NXP_EDITOR, contents);
    expect(swatches().length).toBe(16);
    expect(colour(15)).toBe("rgb(255, 0, 0)");
    expect(screen.getByText("16-color palette")).toBeTruthy();
  });

  it.each([256, 32])("%i bytes: is never saved", async (size) => {
    const container = await open(NXP_EDITOR, new Uint8Array(size).fill(0x55));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByLabelText("Undo")).toBeNull();
    expect(screen.queryByText("Red")).toBeNull();
    const grid = screen.getByRole("grid").parentElement!;
    fireEvent.click(cell(3));
    fireEvent.doubleClick(cell(3));
    for (const code of ["ArrowRight", "Space", "Enter", "KeyT", "KeyC"]) {
      fireEvent.keyDown(grid, { code });
    }
    expect(container.querySelector('[aria-selected="true"]')).toBeNull();
    expect(saveFileContent).not.toHaveBeenCalled();
  });

  it.each([
    [0, "0 bytes"],
    [1, "1 byte"],
    [513, "513 bytes"]
  ])("%i bytes: says the size and the allowed sizes", async (size, text) => {
    await open(NXP_EDITOR, new Uint8Array(size));
    const message = screen.getByText(/^This file has/).textContent!;
    expect(message).toContain(`This file has ${text}.`);
    for (const allowed of ["512 bytes", "256 bytes", "32 bytes"]) {
      expect(message).toContain(allowed);
    }
    expect(swatches().length).toBe(0);
  });
});

describe("Palette editor: keys 8 and 9", () => {
  const press = (host: Element, code: string) => fireEvent.keyDown(host, { code });
  const scale = (channel: string) => screen.getByText(channel).parentElement!;
  const grid = () => screen.getByRole("grid").parentElement!;
  const levels = (channel: string) =>
    [...scale(channel).querySelectorAll("span")].map((e) => Number(e.textContent));
  /** Entry $10 of a file whose other bytes are zero: `RRRGGGBB`, then the lowest blue bit */
  const openEntry = async (first: number, second: number) => {
    const contents = new Uint8Array(512);
    contents.set([first, second], 0x20);
    await open(PAL_EDITOR, contents);
    fireEvent.click(cell(0x10));
  };
  const savedEntry = () => [...lastSaved().slice(0x20, 0x22)];

  it("8 limits blue to the colours of an 8-bit entry, 9 returns to all, and neither saves", async () => {
    await openEntry(0x02, 0x00);
    expect(levels("Blue")).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    press(grid(), "Digit8");
    expect(levels("Blue")).toEqual([0, 3, 5, 7]);
    expect(levels("Red").length).toBe(8);
    expect(levels("Green").length).toBe(8);
    press(grid(), "Digit9");
    expect(levels("Blue")).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(saveFileContent).not.toHaveBeenCalled();
  });

  it.each([
    [0, [0x00, 0x00]],
    [3, [0x01, 0x01]],
    [5, [0x02, 0x01]],
    [7, [0x03, 0x01]]
  ])("8: blue level %i is saved as NextReg $41 stores it", async (level, bytes) => {
    await openEntry(0x00, level === 0 ? 0x01 : 0x00);
    press(grid(), "Digit8");
    setLevel("Blue", level);
    expect(savedEntry()).toEqual(bytes);
  });

  it("8: the arrow keys step through the four blue levels, around the ends", async () => {
    await openEntry(0x02, 0x01);
    press(grid(), "Digit8");
    press(scale("Blue"), "ArrowDown");
    expect(savedEntry()).toEqual([0x03, 0x01]);
    press(scale("Blue"), "ArrowDown");
    expect(savedEntry()).toEqual([0x00, 0x00]);
    press(scale("Blue"), "ArrowUp");
    expect(savedEntry()).toEqual([0x03, 0x01]);
  });

  it("8: changing red makes a 9-bit colour an 8-bit one; toggling priority leaves the colour", async () => {
    await openEntry(0x02, 0x00);
    press(grid(), "Digit8");
    press(grid(), "Space");
    expect(savedEntry()).toEqual([0x02, 0x80]);
    setLevel("Red", 1);
    expect(savedEntry()).toEqual([0x22, 0x81]);
  });

  it("work from the toolbar, a scale and the palette, before a colour is selected too", async () => {
    await open(PAL_EDITOR, fullPalette());
    for (const host of [screen.getByLabelText("Undo"), scale("Red"), grid()]) {
      press(host, "Digit8");
      expect(levels("Blue").length).toBe(4);
      press(host, "Digit9");
      expect(levels("Blue").length).toBe(8);
    }
  });
});
