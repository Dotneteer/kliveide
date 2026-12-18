import { describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { Profiler } from "react";
import { FrontPanelView, type FrontPanelApi } from "@renderer/features/emulator/frontPanel/FrontPanelView";
import { SC_FRONT_PANEL, SC_LIGHT_HALT } from "@emu/machines/southernCross/scFrontPanel";
import { ScKeyCode } from "@emu/machines/southernCross/ScKeyCode";

function renderPanel() {
  const onKey = vi.fn();
  let api: FrontPanelApi | undefined;
  let renders = 0;
  const result = render(
    <Profiler id="panel" onRender={() => renders++}>
      <FrontPanelView panel={SC_FRONT_PANEL} onKey={onKey} apiLoaded={(a) => (api = a)} />
    </Profiler>
  );
  return { ...result, onKey, api: () => api!, renders: () => renders };
}

/** The lit shapes of a light: those whose opacity the frame updates set */
const litShapes = (container: HTMLElement) => Array.from(container.querySelectorAll("[opacity]"));

describe("FrontPanelView", () => {
  it("renders the Southern Cross panel: 6 digits, the HALT LED, 21 keys", () => {
    const { container } = renderPanel();
    expect(container.querySelector('[data-front-panel="southernCross"]')).not.toBeNull();
    // --- 6 digits x 8 lights + the HALT LED
    expect(litShapes(container)).toHaveLength(49);
    expect(container.querySelectorAll("[data-key-code]")).toHaveLength(21);
    expect(container.textContent).toContain("ADDRESS");
    expect(container.textContent).toContain("HALT");
  });

  it("a frame update changes opacities without a React re-render", () => {
    const { container, api, renders } = renderPanel();
    const before = renders();
    const lights = new Uint8Array(49);
    lights[40] = 255;
    lights[SC_LIGHT_HALT] = 128;
    act(() => api().update(lights));
    expect(renders()).toBe(before);
    const opacities = litShapes(container).map((e) => Number(e.getAttribute("opacity")));
    expect(opacities.filter((o) => o === 1)).toHaveLength(1);
    expect(opacities.filter((o) => o > 0.49 && o < 0.51)).toHaveLength(1);
    expect(opacities.filter((o) => o === 0)).toHaveLength(47);
  });

  it("clicking a key presses and releases its machine key code", () => {
    const { container, onKey } = renderPanel();
    const key = container.querySelector(`[data-key-code="${ScKeyCode.Ad}"]`)!;
    act(() => {
      key.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    });
    expect(onKey).toHaveBeenLastCalledWith(ScKeyCode.Ad, true);
    expect(key.getAttribute("class")).toMatch(/pressed/);
    act(() => {
      key.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
    });
    expect(onKey).toHaveBeenLastCalledWith(ScKeyCode.Ad, false);
    expect(key.getAttribute("class")).not.toMatch(/pressed/);
  });

  it("a PC key press shows the key pressed", () => {
    const { container, api, onKey } = renderPanel();
    act(() => api().signKeyStatus(ScKeyCode.N7, true));
    expect(container.querySelector(`[data-key-code="${ScKeyCode.N7}"]`)!.getAttribute("class")).toMatch(/pressed/);
    act(() => api().signKeyStatus(ScKeyCode.N7, false));
    expect(container.querySelector(`[data-key-code="${ScKeyCode.N7}"]`)!.getAttribute("class")).not.toMatch(/pressed/);
    expect(onKey).not.toHaveBeenCalled();
  });
});
