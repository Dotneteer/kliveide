import { describe, expect, it } from "vitest";
import { allFrontPanels, getFrontPanel } from "@common/frontPanel/frontPanelRegistry";
import { digitShapes, insideConvex, keypadKeys, panelDigits } from "@common/frontPanel/frontPanelGeometry";
import { machineRegistry } from "@common/machines/machine-registry";
import { machineHasKeyboard } from "@common/machines/machineHasKeyboard";
import { MI_C64, MI_SOUTHERN_CROSS, MI_SPECTRUM_48 } from "@common/machines/constants";
import { SC_FRONT_PANEL } from "@emu/machines/southernCross/scFrontPanel";
import { TEC1_FRONT_PANEL, TEC1B_FRONT_PANEL, tec1FrontPanelOf } from "@emu/machines/tec1/tec1FrontPanel";
import { Tec1KeyCode } from "@emu/machines/tec1/Tec1KeyCode";
import { ScKeyCode } from "@emu/machines/southernCross/ScKeyCode";

/** Every light a panel draws, once per shape owner (a digit's 8, an LED's 1) */
function panelLights(panel = SC_FRONT_PANEL): number[] {
  const lights = panelDigits(panel).flatMap((d) => Array.from({ length: 8 }, (_, s) => d.firstLight + s));
  for (const e of panel.elements) {
    if (e.kind === "led") lights.push(e.light);
    if (e.kind === "ledBar") lights.push(...e.lights);
  }
  return lights;
}

describe("front panel geometry", () => {
  it("every registered panel uses each light in range exactly once", () => {
    for (const panel of allFrontPanels()) {
      const lights = panelLights(panel);
      expect(new Set(lights).size, panel.id).toBe(lights.length);
      expect(lights.every((l) => l >= 0 && l < panel.lightCount), panel.id).toBe(true);
      expect(lights.length, panel.id).toBe(panel.lightCount);
    }
  });

  it("every machine that names a panel names a registered one", () => {
    for (const m of machineRegistry.filter((m) => m.frontPanel)) {
      expect(getFrontPanel(m.frontPanel), m.machineId).toBeDefined();
    }
  });

  it("every element lies inside its panel, and the raster part inside it too", () => {
    for (const panel of allFrontPanels()) {
      const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= panel.width && y <= panel.height;
      for (const d of panelDigits(panel)) {
        const shapes = digitShapes(d);
        for (const pts of shapes.segments) expect(pts.every(([x, y]) => inside(x, y))).toBe(true);
      }
      for (const e of panel.elements) {
        if (e.kind !== "keypad") continue;
        for (const k of keypadKeys(e)) expect(inside(k.x + k.width, k.y + k.height)).toBe(true);
      }
      const r = panel.raster;
      expect(inside(r.x, r.y) && inside(r.x + r.width, r.y + r.height)).toBe(true);
    }
  });

  it("a digit's segments do not overlap", () => {
    const [digit] = panelDigits(SC_FRONT_PANEL);
    const shapes = digitShapes(digit);
    // --- The centre of each segment is inside it and in no other
    shapes.segments.forEach((pts, s) => {
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      shapes.segments.forEach((other, o) => expect(insideConvex(other, cx, cy), `${s} in ${o}`).toBe(s === o));
    });
  });

  it("the Southern Cross panel is laid out as the board: leftmost digit is digit 5, keypad rows of five", () => {
    const digits = panelDigits(SC_FRONT_PANEL);
    expect(digits.map((d) => d.firstLight)).toEqual([40, 32, 24, 16, 8, 0]);
    expect(digits.map((d) => d.legend)).toEqual(["A15-A12", "A11-A8", "A7-A4", "A3-A0", "D7-D4", "D3-D0"]);
    const keypad = SC_FRONT_PANEL.elements.find((e) => e.kind === "keypad");
    expect(keypad?.kind === "keypad" && keypad.rows.map((r) => r.map((k) => k.legend).join(" "))).toEqual([
      "Fn 0 1 2 3",
      "AD 4 5 6 7",
      "+ 8 9 A B",
      "\u2212 C D E F"
    ]);
    // --- Every encoder key and RESET once
    const codes = [
      ...(keypad?.kind === "keypad" ? keypad.rows.flat().map((k) => k.code) : []),
      ...SC_FRONT_PANEL.elements.filter((e) => e.kind === "key").map((e) => (e.kind === "key" ? e.code : -1))
    ].sort((a, b) => a - b);
    expect(codes).toEqual(Object.values(ScKeyCode).sort((a, b) => a - b));
  });

  it("the TEC-1 panels are laid out as the board: keypad rows of five, the function keys on the left", () => {
    for (const panel of [TEC1_FRONT_PANEL, TEC1B_FRONT_PANEL]) {
      expect(panelDigits(panel).map((d) => d.firstLight), panel.id).toEqual([40, 32, 24, 16, 8, 0]);
      const keypad = panel.elements.find((e) => e.kind === "keypad");
      expect(keypad?.kind === "keypad" && keypad.rows.map((r) => r.map((k) => k.legend).join(" "))).toEqual([
        "AD 3 7 B F",
        "GO 2 6 A E",
        "\u2212 1 5 9 D",
        "+ 0 4 8 C"
      ]);
    }
    // --- Every encoder key and RESET once; Shift only from the TEC-1B on
    const codesOf = (panel: typeof TEC1_FRONT_PANEL) =>
      [
        ...panel.elements.flatMap((e) => (e.kind === "keypad" ? e.rows.flat().map((k) => k.code) : [])),
        ...panel.elements.flatMap((e) => (e.kind === "key" ? [e.code] : []))
      ].sort((a, b) => a - b);
    const all = Object.values(Tec1KeyCode).sort((a, b) => a - b);
    expect(codesOf(TEC1B_FRONT_PANEL)).toEqual(all);
    expect(codesOf(TEC1_FRONT_PANEL)).toEqual(all.filter((c) => c !== Tec1KeyCode.Shift));
    expect(getFrontPanel("tec1", "tec1")).toBe(TEC1_FRONT_PANEL);
    for (const model of ["tec1b", "tec1d", "tec1f"]) {
      expect(getFrontPanel("tec1", model), model).toBe(TEC1B_FRONT_PANEL);
      expect(tec1FrontPanelOf(model), model).toBe(TEC1B_FRONT_PANEL);
    }
  });

  it("a front-panel machine shows no keyboard split", () => {
    expect(machineHasKeyboard(MI_SOUTHERN_CROSS, "sc33")).toBe(false);
    expect(machineHasKeyboard("tec1", "tec1d")).toBe(false);
    expect(machineHasKeyboard(MI_SPECTRUM_48, undefined)).toBe(true);
    expect(machineHasKeyboard(MI_C64, "c64gs")).toBe(false);
    // --- The TEC-1G shows its matrix keyboard while CONFIG K selects it
    expect(machineHasKeyboard("tec1g", "tec1g")).toBe(false);
    expect(machineHasKeyboard("tec1g", "tec1g", { tec1gConfig: 1 })).toBe(true);
    expect(machineHasKeyboard("tec1g", "tec1g", { tec1gConfig: 6 })).toBe(false);
    expect(machineHasKeyboard(MI_C64, undefined)).toBe(true);
    expect(machineHasKeyboard("vic20", "vic1001")).toBe(true);
  });
});
