import { describe, expect, it } from "vitest";

import { writeIntelHex } from "@common/utils/intelHex";
import { MC_RC2014_DIGITAL_IO } from "@common/machines/constants";
import { createRc2014Session } from "../harness/rc2014";

/** The shipped ROM, the Small Computer Monitor 1.0, on the Classic II (RP §11): the kit's integration test */

/** Puts 42h at 9000h and returns to the monitor */
const MARK = [0x3e, 0x42, 0x32, 0x00, 0x90, 0xc9];

describe("RC2014: the Small Computer Monitor", () => {
  it("starts, finds the 68B50 and shows its prompt", async () => {
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    const screen = s.screenText().join("\n");
    expect(screen).toContain("Small Computer Monitor - RC2014");
    // --- It found the serial chip, so it does not leave bit 0 on
    expect([s.leds, s.machine.romMissing, s.rc2014.SerialGetBaud()]).toEqual([0, false, 115200]);
  });

  // --- The kits with other memory and with the SIO: the same ROM finds what it runs on (RP §11)
  it.each(["mini2", "pro"])("starts on the %s and runs a program with G", async (model) => {
    const s = (await createRc2014Session({ model, rom: "scm" })).waitForPrompt();
    expect(s.screenText().join("\n")).toContain("Small Computer Monitor - RC2014");
    s.poke(0x8000, MARK).type("G 8000\n").runFrames(5).waitForPrompt();
    expect([s.peek(0x9000), s.leds, s.machine.getSerialBaud()]).toEqual([0x42, 0, 115200]);
  });

  it("sweeps the Digital I/O module's LEDs at every RESET", async () => {
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    s.pressReset();
    const seen: number[] = [];
    s.runUntil(() => {
      if (seen.at(-1) !== s.leds) seen.push(s.leds);
      return s.leds === 0 && seen.length > 1;
    });
    expect(seen.filter((v) => v !== 0)).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
  });

  it("starts without the module", async () => {
    const s = await createRc2014Session({ rom: "scm", config: { [MC_RC2014_DIGITAL_IO]: false } });
    s.waitForPrompt();
    expect(s.leds).toBe(0);
  });

  it("starts a program with G, and shows its prompt again after RET", async () => {
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    s.poke(0x8000, MARK).type("G 8000\n").runFrames(5).waitForPrompt();
    expect(s.peek(0x9000)).toBe(0x42);
  });

  it("loads Intel HEX sent to its prompt at full speed", async () => {
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    const data = Array.from({ length: 2000 }, (_, i) => (i * 7) & 0xff);
    s.clearText().send(writeIntelHex([{ address: 0x8000, data }]));
    s.waitForText("Ready", 2000);
    expect(data.map((_, i) => s.peek(0x8000 + i))).toEqual(data);
  });

  it("says when a HEX record is damaged", async () => {
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    s.clearText().send(":0180000042FF\r\n:00000001FF\r\n").waitForText("File error");
  });

  it("stops at its own breakpoint, RST 28h", async () => {
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    // --- B sets it in RAM; G then runs into it and the monitor shows the registers
    s.poke(0x8000, MARK).type("B 8005\n").runFrames(5).waitForPrompt();
    s.clearText().type("G 8000\n").waitForText("PC:8005");
    expect([s.peek(0x9000), s.text().includes("AF:42")]).toEqual([0x42, true]);
  });
});
