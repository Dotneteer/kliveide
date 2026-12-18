import { describe, expect, it } from "vitest";

import { machineRegistry } from "@common/machines/machine-registry";

// --- What the dialog lists with the developer setting off: no experimental machines
const selectable = machineRegistry;
import { DEFAULT_MACHINE_FAVORITES } from "@common/machines/machine-favorites";
import {
  FAVORITES_SECTION,
  MachineSelectEvent,
  createInitialState,
  reduce,
  saveResult,
  switchResult
} from "@renderer/appIde/dialogs/machineSelect/MachineSelectModel";
import {
  buildCatalogue,
  formatKb,
  formatMhz,
  matchesFilter,
  selectViewModel
} from "@renderer/appIde/dialogs/machineSelect/MachineSelectViewModel";

/*
 * The Select Machine dialog, driven by its events without rendering
 * (dev/plans/MACHINE_SELECT_DIALOG_PLAN.md §4).
 */

const catalogue = buildCatalogue(selectable);

function open(favorites: unknown = undefined, current = { machineId: "spp3e", modelId: "fdd1" }) {
  let state = createInitialState({ favorites: favorites as any, current }, selectable);
  return {
    get state() {
      return state;
    },
    get vm() {
      return selectViewModel(state, catalogue);
    },
    do(...events: MachineSelectEvent[]) {
      for (const e of events) state = reduce(state, e);
      return this;
    }
  };
}

const favKeys = (h: ReturnType<typeof open>) => {
  const fav = h.vm.sections.find((s) => s.kind === "favorites");
  return fav && fav.kind === "favorites" ? fav.rows.map((r) => r.key + (r.separatorAfter ? " |" : "")) : [];
};

describe("Select Machine dialog", () => {
  it("opens on the running model, with its section and the favourites open", () => {
    const h = open();
    expect(h.state.selectedKey).toBe("spp3e/fdd1");
    expect(h.vm.sheet?.name).toBe("ZX Spectrum +3E (1 FDD)");
    expect(h.vm.sheet?.running).toBe(true);
    const spp3e = h.vm.sections.find((s) => s.id === "spp3e")!;
    expect(spp3e.kind === "machine" && spp3e.open).toBe(true);
    expect(h.vm.sections[0]).toMatchObject({ kind: "favorites", open: true });
    expect(h.vm.switchEnabled).toBe(false);
    expect(h.vm.saveEnabled).toBe(false);
  });

  it("lists the experimental machines, signed as such, and finds them by the word", () => {
    // --- Only the Southern Cross is experimental, until its plan's milestone (e); a stand-in C64 marked as
    // --- one keeps the sign tested
    expect(machineRegistry.filter((m) => m.experimental).map((m) => m.machineId)).toEqual(["scross"]);
    expect(catalogue.filter((e) => e.experimental).map((e) => e.machineId)).toEqual(["scross"]);
    const registry = selectable.map((m) => (m.machineId === "c64" ? { ...m, experimental: true } : m));
    const marked = buildCatalogue(registry);
    const c64 = marked.filter((e) => e.machineId === "c64");
    expect(c64.length).toBeGreaterThan(0);
    const state = createInitialState({ favorites: undefined, current: { machineId: "spp3e", modelId: "fdd1" } }, registry);
    const h = { vm: selectViewModel(state, marked) };
    const section = h.vm.sections.find((s) => s.id === "c64")!;
    expect(section.title).toBe("Commodore 64 (experimental)");
    const rows = section.kind === "leaf" ? [section.row] : section.kind === "machine" ? section.rows : [];
    expect(rows.every((r) => r.note === "(experimental)")).toBe(true);
    expect(marked.filter((e) => matchesFilter(e, "experimental")).map((e) => e.machineId)).toEqual([
      ...c64.map(() => "c64"),
      "scross"
    ]);
    // --- The others carry no such note
    expect(marked.filter((e) => e.machineId !== "c64" && e.machineId !== "scross").every((e) => !e.experimental)).toBe(true);
  });

  it("lists every machine type in registry order; single-model ones are leaves", () => {
    const h = open();
    const sections = h.vm.sections.filter((s) => s.kind !== "favorites");
    expect(sections.map((s) => s.id)).toEqual(selectable.map((m) => m.machineId));
    // --- The Enterprise has two models, the 128 and the 64 (`dev/plans/ENTERPRISE_PLAN.md` Phase 6), and the
    // --- Next one per board and core version (`dev/ai/zxnext-models.md` D1)
    expect(sections.filter((s) => s.kind === "leaf").map((s) => s.id)).toEqual(["scorpion", "scross"]);
    // --- The C64's models (`dev/plans/commodore/C64.md` §11, D-8.2)
    const c64 = sections.find((s) => s.id === "c64")!;
    expect(c64.kind === "machine" && c64.rows.map((r) => r.name)).toEqual([
      "Commodore 64 (PAL)",
      "Commodore 64 (NTSC)",
      "Commodore 64, 1982 (PAL)",
      "Commodore 64, 1982 (NTSC)",
      "Commodore 64C (PAL)",
      "Commodore 64C (NTSC)",
      "SX-64",
      "C64 Games System",
      "Drean Commodore 64 (PAL-N)"
    ]);
    const ep = sections.find((s) => s.id === "ep")!;
    expect(ep.kind === "machine" && ep.rows.map((r) => r.name)).toEqual(["Enterprise 128", "Enterprise 64"]);
    // --- The SAM Coupé has two models, the 512K and the 256K (`dev/plans/SAM_COUPE_PLAN.md` D2)
    const sam = sections.find((s) => s.id === "sam")!;
    expect(sam.kind === "machine" && sam.rows.map((r) => r.name)).toEqual(["SAM Coupé 512K", "SAM Coupé 256K"]);
    const z88 = sections.find((s) => s.id === "z88")!;
    expect(z88.kind === "machine" && z88.rows).toHaveLength(10);
  });

  it("toggles sections independently; several can be open", () => {
    const h = open().do(
      { type: "sectionToggled", sectionId: "z88" },
      { type: "sectionToggled", sectionId: "zx81" }
    );
    const isOpen = (id: string) => {
      const s = h.vm.sections.find((x) => x.id === id)!;
      return s.kind !== "leaf" && s.open;
    };
    expect([isOpen("spp3e"), isOpen("z88"), isOpen("zx81"), isOpen(FAVORITES_SECTION)]).toEqual([true, true, true, true]);
    h.do({ type: "sectionToggled", sectionId: "z88" }, { type: "sectionToggled", sectionId: FAVORITES_SECTION, open: false });
    expect([isOpen("z88"), isOpen(FAVORITES_SECTION)]).toEqual([false, false]);
  });

  it("marks a closed section that holds the running model", () => {
    const h = open().do({ type: "sectionToggled", sectionId: "spp3e" });
    const s = h.vm.sections.find((x) => x.id === "spp3e")!;
    expect(s.kind === "machine" && !s.open && s.containsRunning).toBe(true);
  });

  it("filters on name, RAM, standard, media and ROM; hides the favourites while filtering", () => {
    const h = open().do({ type: "filterChanged", text: "ntsc" });
    expect(h.vm.sections.some((s) => s.kind === "favorites")).toBe(false);
    const keys = h.vm.sections.flatMap((s) => (s.kind === "leaf" ? [s.row.key] : s.kind === "machine" ? s.rows.map((r) => r.key) : []));
    expect(keys).toEqual(["sp48/ntsc", "zxnext/ks2-30201", "zxnext/ks2-30204", "zxnext/ks2-30303", "zxnext/ks3-30303", "timex/ts2068", "zx81/zx81-16k-us", "zx81/zx81-1k-us", "c64/c64-ntsc", "c64/c64-ntsc-old", "c64/c64c-ntsc"]);
    expect(h.vm.sections.every((s) => s.kind === "leaf" || s.open)).toBe(true);

    h.do({ type: "filterChanged", text: "z88 128k" });
    const z88 = h.vm.sections.find((s) => s.id === "z88")!;
    expect(z88.kind === "machine" && z88.rows.map((r) => r.key)).toEqual(["z88/OZ40", "z88/OZ40FI"]);

    // --- The +2A/+3/+3E's drives, and the Pentagon's Beta 128
    h.do({ type: "filterChanged", text: "disk" });
    expect(h.vm.sections.map((s) => s.id)).toEqual(["sp128", "spp3e", "scorpion"]);

    h.do({ type: "filterChanged", text: "nothing-like-this" });
    expect(h.vm.noMatch).toBe(true);
  });

  it("stars and unstars a model; the star shows in both places", () => {
    const h = open().do({ type: "favoriteToggled", key: "sam/sam512" });
    expect(favKeys(h).at(-1)).toBe("sam/sam512");
    const sam = h.vm.sections.find((s) => s.id === "sam")!;
    expect(sam.kind === "machine" && sam.rows[0].favorite).toBe(true);
    expect(h.vm.dirty).toBe(true);
    h.do({ type: "favoriteToggled", key: "sam/sam512" });
    expect(favKeys(h)).not.toContain("sam/sam512");
    expect(h.vm.dirty).toBe(false);
  });

  it("reorders favourites with the buttons and by dropping, keeping separators with their item", () => {
    const h = open();
    expect(favKeys(h)).toEqual(["sp48/pal", "sp128/sp128", "spp3e/fdd1 |", "zxnext/ks3-30303 |", "z88/OZ50", "zx81/zx81-16k"]);
    h.do({ type: "favoriteMoved", key: "sp48/pal", delta: -1 });
    expect(favKeys(h)[0]).toBe("sp48/pal");
    h.do({ type: "favoriteMoved", key: "spp3e/fdd1", delta: -1 });
    expect(favKeys(h).slice(0, 3)).toEqual(["sp48/pal", "spp3e/fdd1 |", "sp128/sp128"]);
    h.do({ type: "favoriteDropped", key: "zx81/zx81-16k", beforeKey: "sp48/pal" });
    expect(favKeys(h)[0]).toBe("zx81/zx81-16k");
  });

  it("drops the separator of whatever ends up last, and cannot add one there", () => {
    const h = open().do({ type: "favoriteMoved", key: "zxnext/ks3-30303", delta: 2 });
    expect(favKeys(h).at(-1)).toBe("zxnext/ks3-30303");
    const before = favKeys(h);
    h.do({ type: "separatorToggled", key: "zxnext/ks3-30303" });
    expect(favKeys(h)).toEqual(before);
    const fav = h.vm.sections[0];
    expect(fav.kind === "favorites" && fav.rows.at(-1)!.canToggleSeparator).toBe(false);
  });

  it("toggles a separator, removes a favourite, restores the defaults", () => {
    const h = open()
      .do({ type: "separatorToggled", key: "sp48/pal" })
      .do({ type: "separatorToggled", key: "spp3e/fdd1" })
      .do({ type: "favoriteRemoved", key: "sp128/sp128" });
    expect(favKeys(h).slice(0, 2)).toEqual(["sp48/pal |", "spp3e/fdd1"]);
    h.do({ type: "defaultsRestored" });
    expect(h.state.favorites).toEqual(DEFAULT_MACHINE_FAVORITES.map((f) => ({ ...f })));
    expect(h.vm.dirty).toBe(false);
  });

  it("Save returns the favourites; Switch returns the model and only changed favourites", () => {
    const h = open().do({ type: "modelSelected", key: "zx80/zx80-1k" });
    expect(h.vm.switchEnabled).toBe(true);
    expect(h.vm.switchLabel).toBe("Switch to Sinclair ZX80 (1K)");
    expect(switchResult(h.state)).toEqual({ switchTo: { machineId: "zx80", modelId: "zx80-1k" } });

    h.do({ type: "favoriteToggled", key: "zx80/zx80-1k" });
    const result = switchResult(h.state)!;
    expect(result.favorites!.at(-1)).toEqual({ machineId: "zx80", modelId: "zx80-1k" });
    expect(saveResult(h.state).favorites).toEqual(result.favorites);

    h.do({ type: "modelSelected", key: "sp128/pentagon" });
    expect(switchResult(h.state)!.switchTo).toEqual({ machineId: "sp128", modelId: "pentagon" });
    h.do({ type: "modelSelected", key: "spp3e/fdd1" });
    expect(switchResult(h.state)).toBeUndefined();
  });

  it("keeps an emptied favourites list empty", () => {
    const h = open([]);
    const fav = h.vm.sections[0];
    expect(fav.kind === "favorites" && fav.rows).toEqual([]);
    expect(saveResult(h.do({ type: "favoriteToggled", key: "sp128/pentagon" }).state).favorites).toEqual([
      { machineId: "sp128", modelId: "pentagon" }
    ]);
  });

  it("opens a 128K running without a model ID (a session from before its models) on the 128K model", () => {
    const h = open(undefined, { machineId: "sp128" });
    expect(h.state.runningKey).toBe("sp128/sp128");
    expect(h.vm.sheet?.name).toBe("ZX Spectrum 128K");
  });

  it("lists the Pentagon 128 as a model of the 128K, with its own hardware sheet", () => {
    const h = open(undefined, { machineId: "sp128", modelId: "pentagon" });
    expect(h.state.runningKey).toBe("sp128/pentagon");
    const sp128 = h.vm.sections.find((s) => s.id === "sp128")!;
    expect(sp128.kind === "machine" && sp128.rows.map((r) => r.key)).toEqual(["sp128/sp128", "sp128/pentagon"]);
    expect(h.vm.sheet?.name).toBe("Pentagon 128");
  });

  it("formats the hardware sheet", () => {
    const h = open().do({ type: "modelSelected", key: "sp48/ntsc" });
    const sheet = h.vm.sheet!;
    expect(sheet.idLabel).toBe("sp48 / ntsc");
    expect(sheet.chips).toEqual(["Zilog Z80", "48K RAM", "NTSC", "Tape"]);
    const group = (id: string) => Object.fromEntries(sheet.groups.find((g) => g.id === id)!.rows.map((r) => [r.label, r.value]));
    expect(group("processor").Clock).toBe("3,527,500 Hz");
    expect(group("timing")["T-states / frame"]).toBe("59,136");
    expect(group("timing")["Frame rate"]).toBe("59.65 Hz");
    expect(sheet.screen).toMatchObject({ rasterWidth: 352, rasterHeight: 240, caption: "352 × 240 with border" });

    h.do({ type: "modelSelected", key: "zxnext/ks2-30201" });
    const next = h.vm.sheet!;
    const timing = Object.fromEntries(next.groups.find((g) => g.id === "timing")!.rows.map((r) => [r.label, r.value]));
    expect(timing["Frame rate"]).toBe("50 or 60 Hz");
    expect(timing["T-states / frame"]).toBe("—");
    const memory = next.groups.find((g) => g.id === "memory")!.rows;
    expect(memory.find((r) => r.label === "Banks")!.value).toBe("224 × 8K");
    expect(memory.find((r) => r.label === "RAM")!.value).toBe("1,792K");

    expect([formatKb(16), formatKb(2048), formatMhz(985_248)]).toEqual(["16K", "2 MB", "0.985248"]);
  });
});

describe("a model that needs a download first (NEXT_SD_CARDS_PLAN phase 5)", () => {
  it("carries a note with the download's size in its rows", () => {
    const withDownloads = buildCatalogue(selectable, { "zxnext/ks2-30204": 58_595_114 });
    const state = createInitialState(
      { favorites: [{ machineId: "zxnext", modelId: "ks2-30204" }] as any, current: { machineId: "sp48" } },
      machineRegistry
    );
    const vm = selectViewModel({ ...state, openSections: [...state.openSections, "zxnext"] }, withDownloads);
    const favorites = vm.sections.find((s) => s.kind === "favorites") as any;
    expect(favorites.rows[0].note).toBe("(download needed, 58.6 MB)");
    const next = vm.sections.find((s) => s.id === "zxnext") as any;
    const rows = Object.fromEntries(next.rows.map((r: any) => [r.key, r.note]));
    expect(rows["zxnext/ks2-30204"]).toBe("(download needed, 58.6 MB)");
    expect(rows["zxnext/ks3-30303"]).toBeUndefined();
  });
});
