import { describe, expect, it } from "vitest";

import { createVic20Session, type Vic20Model } from "../harness/vic20";
import { Vic20KeyCode, VIC20_RESTORE_CODE } from "@emu/machines/commodore/vic20/Vic20KeyCode";
import {
  CBM_KEYS,
  cbmColourName,
  cbmFrontGlyphs,
  cbmTopLegend,
  cbmZoneKeys,
  type CbmKeyDef,
  type CbmKeyZone
} from "@renderer/appEmu/Keyboard/cbmKeyboardLayout";
import { VIC1001_KEYBOARD, VIC20_KEYBOARD } from "@renderer/appEmu/Keyboard/vic20KeyboardModels";

/*
 * The VIC-20's virtual keyboard (`dev/plans/commodore/VIC20.md` step 9l, D-9.8) on the running machines: every mark
 * printed on a cap is clicked (the keys `CbmKeyboard.tsx` presses for it), and the KERNAL must type what the mark shows.
 * A graphic is judged by its picture: the KERNAL prints the character it decoded, and the character ROM's bitmap of what
 * is then on the screen is the one drawn on the cap.
 */

/** PETSCII of the word keys, the function keys and the characters ASCII has elsewhere */
const PETSCII: Record<string, number> = {
  "←": 0x5f, "−": 0x2d, "£": 0x5c, "¥": 0x5c, "↑": 0x5e, "π": 0xde,
  "CLR|HOME": 0x13, "INST|DEL": 0x14, "RUN|STOP": 0x03, RETURN: 0x0d, "CRSR|↑↓": 0x11, "CRSR|←→": 0x1d,
  F1: 0x85, F2: 0x89, F3: 0x86, F4: 0x8a, F5: 0x87, F6: 0x8b, F7: 0x88, F8: 0x8c
};
/** The shifted function of the word keys, whose upper line it is */
const SHIFTED_WORDS: Record<string, number> = { Home: 0x93, Del: 0x94, CrsrDown: 0x91, CrsrRight: 0x9d };
const COLOURS = ["BLK", "WHT", "RED", "CYN", "PUR", "GRN", "BLU", "YEL"];
const MODIFIERS: Record<string, number> = { LShift: 1, RShift: 1, Cbm: 2, Ctrl: 4 };
const petscii = (mark: string) => PETSCII[mark] ?? mark.charCodeAt(0);

/*
 * The tape buffer's loop: the jiffy IRQ scans the keys, and when $FB is set, HOME and the key's character are printed
 *   CLI / wait: LDA $FB / BEQ wait / LDA #$13 / JSR $FFD2 / LDA $0277 / JSR $FFD2 / LDA #0 / STA $FB / BEQ wait
 */
const LOOP = [
  0x58, 0xa5, 0xfb, 0xf0, 0xfc, 0xa9, 0x13, 0x20, 0xd2, 0xff, 0xad, 0x77, 0x02, 0x20, 0xd2, 0xff, 0xa9, 0x00, 0x85, 0xfb,
  0xf0, 0xeb
];

function createTypist(modelId: Vic20Model) {
  const vic = createVic20Session(modelId).bootToBasic();
  vic.poke(0x033c, LOOP).poke(0xfb, 0);
  while (!vic.x.vic20GetCpuAtFetch(0)) vic.step();
  vic.jump(0x033c);
  const key = (name: string) => ({ pb: Vic20KeyCode[name] >> 3, pa: Vic20KeyCode[name] & 7 });
  return {
    vic,
    /** Clicks a mark; what the KERNAL put in its buffer */
    click(name: string, zone: CbmKeyZone): number | undefined {
      const keys = cbmZoneKeys(name, zone).map(key);
      vic.poke(0xc6, 0).keyDown(...keys).runFrames(3);
      const typed = vic.peek(0xc6) ? vic.peek(0x0277) : undefined;
      vic.keyUp(...keys).runFrames(3);
      return typed;
    },
    /** Prints the character typed last: the bitmap the screen then shows at its top left */
    printed(): number[] {
      // --- No blinking cursor, no quote or insert mode, no reverse; the upper-case set
      vic.poke(0xcc, 1).poke(0xd4, 0).poke(0xd8, 0).poke(0xc7, 0).poke(0xfb, 1).runFrames(2);
      const code = vic.peek(vic.peek(0x0288) << 8);
      return Array.from({ length: 8 }, (_, i) => vic.peek(0x8000 + code * 8 + i));
    }
  };
}

const letters = CBM_KEYS.filter((d) => !(d.name in MODIFIERS) && d.name !== "Restore");

describe.each([
  ["pal", VIC20_KEYBOARD],
  ["ntsc", VIC20_KEYBOARD],
  ["vic1001", VIC1001_KEYBOARD]
] as const)("The virtual keyboard of %s", (modelId, model) => {
  const typist = createTypist(modelId);
  const main = (d: CbmKeyDef) => model.main?.[d.name] ?? d.main;

  it("has every key of the matrix, and RESTORE", () => {
    const codes = new Set(CBM_KEYS.map((d) => Vic20KeyCode[d.name]));
    expect([...codes].sort((a, b) => a - b)).toEqual(Array.from({ length: 65 }, (_, i) => i));
    expect(Vic20KeyCode.Restore).toBe(VIC20_RESTORE_CODE);
  });

  it("the caps type their legends", () => {
    for (const d of letters) expect(typist.click(d.name, "main"), d.name).toBe(d.name === "Space" ? 0x20 : petscii(main(d)));
    for (const [name, bit] of Object.entries(MODIFIERS)) {
      const keys = [Vic20KeyCode[name]].map((c) => ({ pb: c >> 3, pa: c & 7 }));
      typist.vic.keyDown(...keys).runFrames(3);
      expect(typist.vic.peek(0x028d), name).toBe(bit);
      typist.vic.keyUp(...keys).runFrames(3);
    }
  });

  it("the legends above them, and the word keys' upper lines, need SHIFT", () => {
    let marks = 0;
    for (const d of letters) {
      const mark = d.fkey ?? cbmTopLegend(model, d);
      if (mark === undefined && !SHIFTED_WORDS[d.name]) continue;
      marks++;
      expect(typist.click(d.name, "shift"), `SHIFT ${d.name}`).toBe(mark ? petscii(mark) : SHIFTED_WORDS[d.name]);
    }
    // --- 1-9, five of the punctuation keys, the up arrow, four function keys and four word keys
    expect(marks).toBe(9 + 5 + 1 + 4 + 4);
  });

  it("the graphics on the front are what SHIFT and C= print", () => {
    let marks = 0;
    for (const d of letters) {
      const { cbm, shift } = cbmFrontGlyphs(model, d);
      for (const [zone, glyph] of [["cbm", cbm], ["shift", shift]] as const) {
        if (glyph === undefined) continue;
        marks++;
        expect(typist.click(d.name, zone), `${zone} ${d.name}`).toBeDefined();
        expect(typist.printed(), `${zone} ${d.name}`).toEqual(model.glyphs[glyph]);
      }
    }
    // --- The VIC-1001's C= gives the graphic SHIFT gives on most keys, drawn once
    expect(marks).toBe(modelId === "vic1001" ? 38 : (26 + 5) * 2);
  });

  it("the names on the digits set the colour, and reverse on and off, with CTRL", () => {
    for (const d of letters.filter((k) => k.colour)) {
      const name = cbmColourName(model, d);
      const typed = typist.click(d.name, "ctrl");
      expect(typed !== undefined, d.name).toBe(name !== undefined);
      if (!name) continue;
      typist.printed();
      const index = COLOURS.indexOf(name);
      if (index >= 0) expect(typist.vic.peek(0x0286), name).toBe(index);
      else expect(typist.vic.peek(0xc7) !== 0, name).toBe(name === "RVS ON");
    }
  });
});
