import { describe, expect, it } from "vitest";

import { MC_RC2014_CLOCK } from "@common/machines/constants";
import { bootFactoryChip, hasRc2014Roms } from "../harness/rc2014";

/*
 * The kits' BASIC on both serial chips, from the factory chips. They are not Klive's to ship: `npm run rc2014-roms:fetch`
 * gets them into `.local/rc2014/`, and without them these tests skip.
 */

describe("RC2014: BASIC", () => {
  const cases: [string, string, number, string, object?][] = [
    ["classic2", "R0000009.BIN", 0, "BASIC (32K RAM), 68B50"],
    ["pro", "24886009.BIN", 0, "BASIC (32K RAM), SIO/2"],
    ["pro", "24886009.BIN", 0, "BASIC on the slowest clock", { [MC_RC2014_CLOCK]: 1_843_200 }],
    ["mini2", "Mini II v1.2.HEX", 0, "Phillip Stevens's"],
    ["mini2", "Mini II v1.2.HEX", 2, "Phil Green's"],
    ["mini2", "Mini II v1.2.HEX", 12, "Grant Searle's"]
  ];
  it.skipIf(!hasRc2014Roms).each(cases)("%s, %s bank %i: %s", async (model, file, bank, _title, config) => {
    const s = await bootFactoryChip(model, file, bank, { config });
    s.waitForText("Memory top?").type("\n").waitForText("Ok");
    s.clearText().type("PRINT 6*7\n").waitForText(" 42");
    // --- Typed faster than a hand can. No FOR: the SIO/2 ROM waits for a key in one (RP §7.2)
    s.clearText().type("10 PRINT 111;222\n20 PRINT 333\nRUN\n").waitForText(" 333 ", 1000);
    expect(s.text()).toContain(" 111  222 ");
  });

  it.skipIf(!hasRc2014Roms)("takes the 16K monitor with BASIC as one bank", async () => {
    const s = await bootFactoryChip("pro", "24886009.BIN", 2);
    expect(s.machine.memoryView).toMatchObject({ romBank: 2, romPages: 2 });
    expect(s.machine.romName).toEqual({ key: "emu.rc2014.bank.monitorBasic" });
    s.waitForPrompt();
  });
});
