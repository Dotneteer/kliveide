import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { MC_VIC20_RAM, MI_C64, MI_VIC20 } from "@common/machines/constants";
import { vic20BasicEnd, vic20BasicStart } from "@common/commodore/vic20CodePlacement";
import { VIC20_RAM_PRESETS } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { ca65TargetOf, vic20LinkerConfig } from "@main/ca65-integration/ca65-target";

/* What ca65 builds for on each machine (`dev/plans/commodore/VIC20.md` step 9m) */

const FIXTURES = path.join(__dirname, "fixtures");

describe("ca65's target", () => {
  it("is the C64's, but for a VIC-20", () => {
    for (const machine of [MI_C64, undefined, "sp48"]) {
      expect(ca65TargetOf(machine)).toMatchObject({ name: "c64", library: "c64.lib", linkerConfig: "c64-asm.cfg", modelType: 101 });
    }
    expect(ca65TargetOf(MI_VIC20)).toMatchObject({ name: "vic20", library: "vic20.lib", modelType: 102 });
  });

  it("links a VIC-20 program into BASIC's memory, whatever RAM is fitted", () => {
    for (const { blocks } of VIC20_RAM_PRESETS) {
      const { linkerConfig } = ca65TargetOf(MI_VIC20, { [MC_VIC20_RAM]: blocks });
      const text = (linkerConfig as { text: string }).text;
      const main = /MAIN: +file = %O, start = \$(\w+), size = \$(\w+)/.exec(text)!.slice(1).map((n) => parseInt(n, 16));
      expect(main).toEqual([vic20BasicStart(blocks), vic20BasicEnd(blocks) - vic20BasicStart(blocks)]);
      expect(text).toContain(`LOADADDR: file = %O, start = $${(main[0] - 2).toString(16).toUpperCase().padStart(4, "0")},`);
    }
  });

  // --- VIC20_CFG_UPDATE=1 writes them; then `npm run ca65:fixtures`
  it.each([["vic20-1001", 0], ["vic20-0401", 1], ["vic20-1201", 2]])("the fixture %s was linked with this configuration", (name, ram) => {
    const file = path.join(FIXTURES, name, "vic20.cfg");
    if (process.env.VIC20_CFG_UPDATE) fs.writeFileSync(file, vic20LinkerConfig(ram));
    expect(fs.readFileSync(file, "utf8")).toBe(vic20LinkerConfig(ram));
  });
});
