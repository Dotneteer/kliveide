import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useEmulatorLightPen } from "@renderer/features/emulator/useEmulatorLightPen";

/* The host's pointer as a light pen: a place on the picture, whatever size the canvas has */

let canvas: HTMLCanvasElement;
let setLightPen: ReturnType<typeof vi.fn>;

const mouse = (type: string, clientX: number, clientY: number, buttons = 0) =>
  document.dispatchEvent(new MouseEvent(type, { clientX, clientY, buttons }));

const mount = (machine: unknown) =>
  renderHook(() => useEmulatorLightPen({ current: canvas }, { current: { machine } } as any));

describe("useEmulatorLightPen", () => {
  beforeEach(() => {
    canvas = document.createElement("canvas");
    canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 200 }) as DOMRect;
    setLightPen = vi.fn();
  });
  afterEach(() => {
    cleanup();
    Object.defineProperty(document, "pointerLockElement", { configurable: true, value: null });
  });

  it("gives the pointer's place as fractions of the picture, with the left button", () => {
    mount({ setLightPen });
    mouse("mousemove", 100, 50);
    mouse("mousedown", 300, 200, 1);
    mouse("mouseup", 300, 200);
    expect(setLightPen.mock.calls.map(([pen]) => pen)).toEqual([
      { x: 0, y: 0, pressed: false },
      { x: 0.5, y: 0.75, pressed: true },
      { x: 0.5, y: 0.75, pressed: false }
    ]);
  });

  it("takes the pen off outside the picture, when the pointer leaves the window, and while the mouse is captured", () => {
    mount({ setLightPen });
    mouse("mousemove", 500, 100);
    mouse("mousemove", 99, 100);
    document.documentElement.dispatchEvent(new MouseEvent("mouseleave"));
    Object.defineProperty(document, "pointerLockElement", { configurable: true, value: canvas });
    mouse("mousemove", 300, 100);
    expect(setLightPen.mock.calls).toEqual([[undefined], [undefined], [undefined], [undefined]]);
  });

  it("leaves a machine without a light pen alone, and stops listening when unmounted", () => {
    expect(() => {
      mount({});
      mouse("mousemove", 300, 100);
    }).not.toThrow();
    cleanup();
    mount({ setLightPen }).unmount();
    mouse("mousemove", 300, 100);
    expect(setLightPen).not.toHaveBeenCalled();
  });
});
