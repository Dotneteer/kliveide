import { describe, expect, it } from "vitest";

import { CPM_SLICE_BASE } from "@common/diskfs/cpmCard";
import { openHardDiskFs } from "@common/diskfs/hardDiskFs";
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

  it("runs a program Klive put on a slice, and Klive reads what CP/M wrote there", async () => {
    const card = romWbwCard();
    const device = { sectorCount: card.sectors, readSector: (n: number) => card.read(n), writeSector: (n: number, data: Uint8Array) => void card.write(n, data) };
    // --- LD C,9 / LD DE,0109h / CALL 5 / RET / "Klive$"
    const program = Uint8Array.of(0x0e, 9, 0x11, 0x09, 0x01, 0xcd, 5, 0, 0xc9, ...Array.from("Klive was here$", (c) => c.charCodeAt(0)));
    openHardDiskFs(device, CPM_SLICE_BASE + 1).write({ name: "HELLO.COM", kind: "raw", data: program });
    // --- C: is the first slice, D: the second
    const s = (await bootRomWbw(card)).waitForText("Boot [H=Help]:", 3000).type("C\n").waitForText("B>", 2000);
    s.clearText().type("D:HELLO\n").waitForText("Klive was here").waitForText("B>");
    s.clearText().type("PIP D:COPY.COM=D:HELLO.COM\n").waitForText("B>", 2000);
    expect(openHardDiskFs(device, CPM_SLICE_BASE + 1).read("COPY.COM").subarray(0, program.length)).toEqual(program);
  });
});
