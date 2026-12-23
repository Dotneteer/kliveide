/**
 * The website's zips of the books' examples (decisions D9 and D11 of dev/ai/docs-site.md): each
 * `klive.project` must stay a project file but lose the author's own machine and IDE state.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { cleanProjectFile, BOOKS, BOOK_PROJECT_DROPPED_KEYS } = require("../../dev/scripts/build-doc-assets.cjs");

const shipped = readFileSync(
  join(__dirname, "..", "..", "docs", "books", "unraveling-next", "examples", "klive.project"),
  "utf8"
);

describe("the Unraveling book's examples project", () => {
  it("drops media, viewOptions, workspaceSettings and debugger", () => {
    expect(BOOK_PROJECT_DROPPED_KEYS).toEqual(["media", "viewOptions", "workspaceSettings", "debugger"]);
    const source = JSON.stringify({
      kliveVersion: "0.69.0",
      machineType: "zxnext",
      media: { sdCard: "/Users/someone/Klive/card.cim" },
      viewOptions: { theme: "dark" },
      workspaceSettings: { docsWorkspace: {} },
      debugger: { breakpoints: [] },
      builder: { roots: ["code/main.kz80.asm"] }
    });
    expect(JSON.parse(cleanProjectFile(source))).toEqual({
      kliveVersion: "0.69.0",
      machineType: "zxnext",
      builder: { roots: ["code/main.kz80.asm"] }
    });
  });

  it("keeps the shipped project buildable and free of local paths", () => {
    const cleaned = cleanProjectFile(shipped);
    const project = JSON.parse(cleaned);
    expect(project.machineType).toBe("zxnext");
    expect(project.builder.roots).toContain("code/main.kz80.asm");
    for (const key of BOOK_PROJECT_DROPPED_KEYS) expect(project).not.toHaveProperty(key);
    expect(cleaned).not.toMatch(/\/Users\/|[A-Z]:\\\\/);
  });
});

describe("the Z80 book's two example projects", () => {
  const book = join(__dirname, "..", "..", "docs", "books", "unraveling-z80");

  it.each([
    ["spectrum48", "sp48"],
    ["southern-cross", "scross"]
  ])("%s is buildable, without the author's own state", (folder, machineType) => {
    const text = readFileSync(join(book, "examples", folder, "klive.project"), "utf8");
    const project = JSON.parse(text);
    expect(project.machineType).toBe(machineType);
    for (const root of project.builder.roots) expect(existsSync(join(book, "examples", folder, root))).toBe(true);
    // The sync script cleans these files already, so the zip's clean-up has nothing left to do
    expect(cleanProjectFile(text)).toBe(text.trimEnd());
    expect(text).not.toMatch(/\/Users\/|[A-Z]:\\\\/);
  });

  it("puts both into one zip, in the folder the book's repository uses", () => {
    expect(BOOKS.find((b: { id: string }) => b.id === "unraveling-z80")).toMatchObject({
      folder: "unraveling-z80-examples",
      projects: ["spectrum48", "southern-cross"]
    });
  });
});
