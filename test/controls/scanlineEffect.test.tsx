import { afterEach, describe, expect, it, vi } from "vitest";
import { getScanlinePatternCanvas } from "@renderer/features/emulator/scanlineEffect";

describe("scanline overlay cache", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reuses the overlay while the size, source height and intensity stay the same", () => {
    const create = vi.spyOn(document, "createElement");
    const first = getScanlinePatternCanvas(1440, 1152, 288, "50%");
    const second = getScanlinePatternCanvas(1440, 1152, 288, "50%");
    expect(second).toBe(first);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("rebuilds the overlay when any of its inputs changes", () => {
    const base = getScanlinePatternCanvas(1080, 864, 288, "25%");
    const resized = getScanlinePatternCanvas(1081, 864, 288, "25%");
    expect(resized).not.toBe(base);
    const taller = getScanlinePatternCanvas(1081, 865, 288, "25%");
    expect(taller).not.toBe(resized);
    const otherMachine = getScanlinePatternCanvas(1081, 865, 240, "25%");
    expect(otherMachine).not.toBe(taller);
    const otherIntensity = getScanlinePatternCanvas(1081, 865, 240, "12.5%");
    expect(otherIntensity).not.toBe(otherMachine);
    expect(otherIntensity.width).toBe(1081);
    expect(otherIntensity.height).toBe(865);
  });
});
