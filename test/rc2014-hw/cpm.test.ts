import { describe, expect, it } from "vitest";

import { MC_RC2014_ROM_PAGE } from "@common/machines/constants";
import { bootFactoryChip, cpmCard, hasRc2014Cards, type Rc2014CardImage } from "../harness/rc2014";

/*
 * CP/M 2.2 from the designer's card images on the two kits that have a Compact Flash card (RP §9). Neither the ROMs nor the
 * cards are Klive's to ship, so these tests run only where `npm run rc2014-roms:fetch` has got them.
 */

const KITS = [
  ["pro", "24886009.BIN", "cpm-sio.img", {}],
  ["mini2cpm", "Mini II v1.2.HEX", "cpm-acia.img", { [MC_RC2014_ROM_PAGE]: 16 }]
] as const;

describe.skipIf(!hasRc2014Cards).each(KITS)("RC2014 CP/M on the %s", (model, rom, cardFile, config) => {
  const boot = async (card: Rc2014CardImage) => {
    const s = await bootFactoryChip(model, rom, 4, { card, config: { ...config } });
    s.waitForText("Press [SPACE]").type(" ").waitForText("Type ? for options").runFrames(5);
    s.type("X").waitForText("Boot CP/M?").type("Y").waitForText("A>");
    return s;
  };

  it("starts from the card and lists its files", async () => {
    const s = await boot(cpmCard(cardFile));
    expect(s.text()).toContain("CP/M 2.2 Copyright 1979");
    expect([s.machine.memoryView.page, s.machine.getCurrentPartitionLabels()]).toEqual([
      true,
      ["L", "L", "L", "L", "H", "H", "H", "H"]
    ]);
    s.clearText().type("DIR C:\n").waitForText("ASM      COM").waitForText("A>");
    expect(s.text()).toContain("C: LOAD     COM : PIP      COM : STAT     COM : SUBMIT   COM");
  });

  it("keeps a file it wrote, over a power-off, and no write reaches a protected card", async () => {
    const card = cpmCard(cardFile);
    let s = await boot(card);
    s.clearText().type("C:PIP B:COPY.COM=C:DUMP.COM\n").waitForText("A>", 2000);
    expect(card.written.size).toBeGreaterThan(1);
    s = await boot(card);
    s.clearText().type("DIR B:\n").waitForText("B: COPY     COM").waitForText("A>");

    await s.machine.executeCustomCommand("protect:on");
    const before = card.written.size;
    // --- This BIOS does not look at the error, so CP/M says nothing: only the card is safe
    s.clearText().type("ERA B:COPY.COM\n").waitForText("A>");
    expect(card.written.size).toBe(before);
  });
});
