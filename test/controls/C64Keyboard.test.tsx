/**
 * The C64 virtual keyboard (`dev/plans/commodore/IDE_INTEGRATION.md` step 7p, D-7.19): every matrix key and RESTORE
 * is on it (the left SHIFT twice: SHIFT LOCK latches it), no two keys overlap, the caps print the machine's legends,
 * and each zone sends its keys - the cap the key (SHIFT too on the right button), a shifted symbol or the right graphic
 * SHIFT with it, the left graphic C=, a colour name CTRL; SHIFT LOCK holds the left SHIFT until clicked again.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, act } from "../react-test-utils";
import { C64Keyboard, C64_KEYBOARD } from "@renderer/appEmu/Keyboard/C64Keyboard";
import { CBM_KEYS, cbmFrontGlyphs, cbmTopLegend } from "@renderer/appEmu/Keyboard/cbmKeyboardLayout";
import { C64KeyCode as K } from "@emu/machines/commodore/c64/C64KeyCode";

const machine = {
  getKeyQueueLength: vi.fn(() => 0),
  setKeyStatus: vi.fn()
};

vi.mock("@appIde/services/AppServicesProvider", () => ({
  useAppServices: () => ({
    machineService: {
      getMachineController: () => ({ machine }),
      getMachineInfo: () => ({ machine: { displayName: "Commodore 64" }, model: undefined })
    },
    uiService: { dragging: false },
    outputPaneService: { getBuffer: () => null }
  })
}));

(globalThis as any).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

async function render() {
  let result: ReturnType<typeof renderWithProviders>;
  await act(async () => {
    result = renderWithProviders(<C64Keyboard width={1400} height={500} />);
  });
  return result!.container;
}

function zoneOf(container: HTMLElement, name: string, zone: string, index = 0): Element {
  const key = container.querySelectorAll(`[data-cbm-key="${name}"]`)[index];
  const pick = key?.querySelector(`[data-zone="${zone}"]`);
  if (!pick) throw new Error(`key ${name} has no ${zone} zone`);
  return pick;
}

const byName = (name: string) => CBM_KEYS.find((k) => k.name === name)!;

beforeEach(() => {
  machine.setKeyStatus.mockClear();
  machine.getKeyQueueLength.mockReturnValue(0);
});

describe("C64 virtual keyboard", () => {
  it("draws every matrix key and RESTORE; the left SHIFT twice (SHIFT LOCK)", async () => {
    const container = await render();
    const names = [...container.querySelectorAll("[data-cbm-key]")].map((g) =>
      g.getAttribute("data-cbm-key")!
    );
    expect(new Set(names)).toEqual(new Set(Object.keys(K)));
    expect(names.filter((n) => n === "LShift")).toHaveLength(2);
    expect(names).toHaveLength(Object.keys(K).length + 1);
  });

  it("puts no two keys on top of each other", () => {
    for (const a of CBM_KEYS) {
      for (const b of CBM_KEYS) {
        if (a === b) continue;
        const overlap = a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y === b.y;
        if (overlap) throw new Error(`${a.name} overlaps ${b.name}`);
      }
    }
  });

  it("prints the machine's legends: shifted symbols from the KERNAL, upper-case F-keys, the colour names", async () => {
    const text = (await render()).textContent ?? "";
    for (const legend of [
      "CTRL",
      "RESTORE",
      "RETURN",
      "SHIFT",
      "LOCK",
      "RUN",
      "STOP",
      "CLR",
      "HOME",
      "INST",
      "DEL",
      "F1",
      "F8",
      "BLK",
      "RVS OFF"
    ]) {
      expect(text, legend).toContain(legend);
    }
    expect(text).not.toContain("f1");
    expect(
      ["N1", "N2", "N7", "N0", "Comma", "Slash", "Colon", "UpArrow"].map((n) =>
        cbmTopLegend(C64_KEYBOARD, byName(n))
      )
    ).toEqual(["!", '"', "'", undefined, "<", "?", "[", "π"]);
    expect(cbmFrontGlyphs(C64_KEYBOARD, byName("A"))).toEqual({ cbm: 0x70, shift: 0x41 });
    expect(cbmFrontGlyphs(C64_KEYBOARD, byName("N1"))).toEqual({});
    // --- The C= key carries the logo, not a text legend
    const cbmKey = container_text_of(await render(), "Cbm");
    expect(cbmKey.text).toBe("");
    expect(cbmKey.paths).toBe(3);
  });

  it("the cap holds the key; the right button adds SHIFT", async () => {
    const container = await render();
    const cap = zoneOf(container, "Z", "main");
    fireEvent.mouseDown(cap, { button: 0 });
    expect(machine.setKeyStatus.mock.calls).toEqual([[K.Z, true]]);
    fireEvent.mouseUp(cap, { button: 0 });
    machine.setKeyStatus.mockClear();
    fireEvent.mouseDown(cap, { button: 2 });
    expect(machine.setKeyStatus.mock.calls).toEqual([
      [K.Z, true],
      [K.LShift, true]
    ]);
  });

  it("the graphics press C= or SHIFT with the key, a colour name CTRL, a shifted symbol SHIFT", async () => {
    const container = await render();
    fireEvent.mouseDown(zoneOf(container, "A", "cbm"));
    expect(machine.setKeyStatus.mock.calls).toEqual([
      [K.A, true],
      [K.Cbm, true]
    ]);
    machine.setKeyStatus.mockClear();
    fireEvent.mouseDown(zoneOf(container, "A", "shift"));
    expect(machine.setKeyStatus.mock.calls).toEqual([
      [K.A, true],
      [K.LShift, true]
    ]);
    machine.setKeyStatus.mockClear();
    fireEvent.mouseDown(zoneOf(container, "N3", "ctrl"));
    expect(machine.setKeyStatus.mock.calls).toEqual([
      [K.N3, true],
      [K.Ctrl, true]
    ]);
    machine.setKeyStatus.mockClear();
    fireEvent.mouseDown(zoneOf(container, "F1", "shift"));
    expect(machine.setKeyStatus.mock.calls).toEqual([
      [K.F1, true],
      [K.LShift, true]
    ]);
  });

  it("SHIFT LOCK latches the left SHIFT, which a shifted click then does not let go", async () => {
    const container = await render();
    const lock = zoneOf(container, "LShift", "lock");
    await act(async () => {
      fireEvent.mouseDown(lock);
    });
    expect(machine.setKeyStatus.mock.calls).toEqual([[K.LShift, true]]);
    machine.setKeyStatus.mockClear();
    const shifted = zoneOf(container, "A", "shift");
    fireEvent.mouseDown(shifted);
    fireEvent.mouseUp(shifted);
    expect(machine.setKeyStatus.mock.calls).toEqual([
      [K.A, true],
      [K.LShift, true],
      [K.A, false]
    ]);
    machine.setKeyStatus.mockClear();
    await act(async () => {
      fireEvent.mouseDown(zoneOf(container, "LShift", "lock"));
    });
    expect(machine.setKeyStatus.mock.calls).toEqual([[K.LShift, false]]);
  });

  it("RESTORE presses the key outside the matrix", async () => {
    const container = await render();
    fireEvent.mouseDown(zoneOf(container, "Restore", "main"));
    expect(machine.setKeyStatus.mock.calls).toEqual([[K.Restore, true]]);
  });
});

function container_text_of(container: HTMLElement, name: string) {
  const key = container.querySelector(`[data-cbm-key="${name}"]`)!;
  return { text: key.textContent ?? "", paths: key.querySelectorAll("path").length };
}
