import { describe, expect, it } from "vitest";

import { spectrumChordsOf } from "@common/headless/keyboard";
import { readSinclairListing } from "@common/basic/sinclairListing";
import { listingOfMemory, programInMemory } from "@renderer/appIde/utils/basic-listing-export";
import { MI_SPECTRUM_128, MI_SPECTRUM_48 } from "@common/machines/constants";
import { createSp48Session } from "../harness/sp48";
import { createSp128Session } from "../harness/sp128";
import { injectionFlowFor } from "@emu/machines/zxSpectrum/basicProgramFlow";
import { basicProgramToInject } from "@renderer/appIde/utils/basic-program-run";
import { buildForTest } from "./sinclairBasicSupport";

/*
 * The BASIC Listing panel's Save on the real machines (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md, D8): a
 * program typed into the machine's own editor, saved as a listing and read back, gives the same bytes
 * as at PROG; on the 128K, FLAGS bit 4 tells 128 BASIC (SPECTRUM and PLAY are keywords) from 48 BASIC.
 */

type Peeker = { peek(address: number): number; peekWord(address: number): number };

/** The memory the panel reads, up to the end of the program */
function memoryOf(s: Peeker): Uint8Array {
  const memory = new Uint8Array(0x10000);
  const end = s.peekWord(0x5c4b);
  for (let a = 0x5c00; a < end; a++) memory[a] = s.peek(a);
  return memory;
}

function roundTrip(memory: Uint8Array, machineId: string) {
  const { bytes, model } = programInMemory(memory, machineId);
  const listing = listingOfMemory(memory, machineId, ["test"]);
  const read = readSinclairListing(listing.text);
  return { bytes: Array.from(bytes), back: Array.from(read.program), listing, model, errors: read.diagnostics };
}

describe("BASIC Listing Save on the real machines", () => {
  it("48K: a program typed in reads back from its listing as the same bytes", async () => {
    const s = await createSp48Session();
    s.bootToBasic();
    // --- Keyword mode: P is PRINT, G is GO TO, F is FOR, N is NEXT; T is TO with Symbol Shift
    for (const line of ['10p"hi";1+2.5\n', "20fi=1{SS+F}3:pi:ni\n", "30g10\n"]) {
      s.typeKeys(spectrumChordsOf(line), { hold: 5, gap: 10 }).runFrames(30);
    }
    const { bytes, back, listing, model, errors } = roundTrip(memoryOf(s), MI_SPECTRUM_48);
    expect(model).toBe(48);
    expect(listing.lineCount).toBe(3);
    expect(listing.text).toContain('10 PRINT "hi";1+2.5');
    expect(errors).toEqual([]);
    expect(back).toEqual(bytes);
  });

  it("128K: 128 BASIC sets FLAGS bit 4, and PLAY reads back as a keyword", async () => {
    // --- Into the 128 editor by the IDE's own Inject flow, with a line in; one more is typed there
    const output = await buildForTest("5 PRINT 0", 128);
    const plan = basicProgramToInject(MI_SPECTRUM_128, output, "inject");
    if ("error" in plan) throw new Error(plan.error);
    const s = await createSp128Session("sp128");
    s.runFlow(injectionFlowFor(await s.machine.getCodeInjectionFlow(plan.code.model), plan.code), { code: plan.code });
    s.runFrames(100);
    s.typeText('10 play "c": print 1\n').runFrames(60);
    const memory = memoryOf(s);
    expect(memory[0x5c3b] & 0x10).toBe(0x10);
    const { bytes, back, listing, model, errors } = roundTrip(memory, MI_SPECTRUM_128);
    expect(model).toBe(128);
    expect(listing.text).toMatch(/^#!model 128$/m);
    expect(listing.text).toContain('10 PLAY "c": PRINT 1');
    expect(errors).toEqual([]);
    expect(back).toEqual(bytes);
  });
});
