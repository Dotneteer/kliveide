import fs from "fs";
import path from "path";
import picomatch from "picomatch";
import { describe, expect, it } from "vitest";
import { E2E_ARCHIVED_TESTS, E2E_CORE_TESTS, E2E_KBASIC_TESTS, E2E_SLOW_TESTS } from "../build/e2e-tests";

/*
 * The slow tier and the archive are carved out of the two fast e2e lists. An
 * entry that names a missing file silently stops excluding anything, and one outside both lists
 * would run in the unit tier as well - so both are checked here. A file in both the slow list and
 * the archive would run in both tiers, so the two must not overlap.
 */
const root = path.resolve(__dirname, "..");
const inFastList = picomatch([...E2E_CORE_TESTS, ...E2E_KBASIC_TESTS]);

describe("e2e test tiers", () => {
  it("lists every slow test once", () => {
    expect(new Set(E2E_SLOW_TESTS).size).toBe(E2E_SLOW_TESTS.length);
  });

  it.each(E2E_SLOW_TESTS)("%s exists and belongs to a fast e2e list", (file) => {
    expect(fs.existsSync(path.join(root, file))).toBe(true);
    expect(inFastList(file)).toBe(true);
  });

  it("lists every archived test once", () => {
    expect(new Set(E2E_ARCHIVED_TESTS).size).toBe(E2E_ARCHIVED_TESTS.length);
  });

  it("lists no file both as slow and as archived", () => {
    expect(E2E_ARCHIVED_TESTS.filter((file) => E2E_SLOW_TESTS.includes(file))).toEqual([]);
  });

  it.each(E2E_ARCHIVED_TESTS)("archived %s exists and belongs to a fast e2e list", (file) => {
    expect(fs.existsSync(path.join(root, file))).toBe(true);
    expect(inFastList(file)).toBe(true);
  });
});
