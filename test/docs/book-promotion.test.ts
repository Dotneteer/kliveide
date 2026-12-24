/**
 * The Z80 book's free Kindle days (docs/landing/promotion.ts): announced until Amazon's end time,
 * never after it.
 */
import { describe, expect, it } from "vitest";
import { Z80_KINDLE_FREE, isPromotionOver, promotionTime } from "../../docs/landing/promotion";

describe("the Z80 book's Kindle promotion", () => {
  it("runs from December 25, 12:00 am to December 26, 11:59 pm, GMT-8", () => {
    expect(new Date(Z80_KINDLE_FREE.start).toISOString()).toBe("2026-12-25T08:00:00.000Z");
    expect(new Date(Z80_KINDLE_FREE.end).toISOString()).toBe("2026-12-27T07:59:00.000Z");
  });

  it("is announced before and during the promotion, and not from its end on", () => {
    const over = (time: string) => isPromotionOver(Z80_KINDLE_FREE, Date.parse(time));
    expect(over("2026-12-24T12:00:00Z")).toBe(false);
    expect(over("2026-12-27T07:58:59Z")).toBe(false);
    expect(over("2026-12-27T07:59:00Z")).toBe(true);
    expect(over("2027-12-25T12:00:00Z")).toBe(true);
  });

  it("shows the times in the reader's time zone", () => {
    expect(promotionTime(Z80_KINDLE_FREE.start, "en", "America/Los_Angeles")).toMatch(/Dec 25.*12:00/);
    expect(promotionTime(Z80_KINDLE_FREE.end, "en", "Europe/Budapest")).toMatch(/Dec 27.*8:59/);
  });
});
