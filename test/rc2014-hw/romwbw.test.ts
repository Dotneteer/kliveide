import { describe, expect, it } from "vitest";

import { bootRomWbw, hasRomWbw, romWbwCard } from "../harness/rc2014";

/*
 * RomWBW on the Zed Pro (RP §9), with the ROM and the card image of its own release. Neither is Klive's to ship, so these
 * tests run only where `npm run rc2014-roms:fetch` has got them.
 */

describe.skipIf(!hasRomWbw)("RC2014 Zed Pro with RomWBW", () => {
  it("finds the kit's parts and no others, and starts CP/M from its ROM without a card", async () => {
    const s = (await bootRomWbw()).waitForText("Boot [H=Help]:", 3000);
    for (const line of ["Z80 @ 7.372MHz", "INT MODE 1, Z2 MMU", "512KB ROM, 512KB RAM", "SIO1: IO=0x82", "IDE0: NO MEDIA", "SWITCHES=0x00"]) {
      expect(s.text()).toContain(line);
    }
    expect(s.text().match(/SIO\d: IO=.*115200,8,N,1/g)).toHaveLength(2);
    s.type("C\n").waitForText("CP/M-80 v2.2").waitForText("B>");
    s.clearText().type("DIR\n").waitForText("ZAP      COM").waitForText("B>");
  });

  it("starts Z-System, which sees the card's drives", async () => {
    const s = (await bootRomWbw(romWbwCard())).waitForText("Boot [H=Help]:", 3000);
    // --- No second drive answers (RP §8)
    expect(s.text()).toMatch(/IDE0: ATA 8-BIT LBA BLOCKS=0x00018800[\s\S]*IDE1: NO MEDIA/);
    s.type("Z\n").waitForText("J:=IDE0:7").waitForText("ZSDOS").waitForText("B>");
    s.clearText().type("DIR C:\n").waitForText("PIP     .COM").waitForText("B>");
  });

  it("writes a file on the card, which is there after a power-off", async () => {
    const card = romWbwCard();
    const start = async () => (await bootRomWbw(card)).waitForText("Boot [H=Help]:", 3000).type("C\n").waitForText("B>", 2000);
    (await start()).clearText().type("PIP D:KLIVE.COM=B:DUMP.COM\n").waitForText("B>", 2000);
    expect(card.written.size).toBeGreaterThan(1);
    (await start()).clearText().type("DIR D:KLIVE.*\n").waitForText("D: KLIVE    COM");
  });

  it("reads its boot switches from the Digital I/O module's buttons", async () => {
    const s = await bootRomWbw();
    s.machine.setDigitalButton(3, true);
    expect(s.waitForText("Boot [H=Help]:", 3000).text()).toContain("SWITCHES=0x08");
  });
});
