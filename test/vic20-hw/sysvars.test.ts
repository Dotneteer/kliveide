import { describe, expect, it } from "vitest";

import { SysVarType, type SysVar } from "@abstractions/SysVar";
import { vic20SysVars } from "@emu/machines/commodore/vic20/Vic20SysVars";

import { readCbmRom } from "../harness/commodore/roms";
import { bootMachineToBasic, createVic20Machine } from "../harness/vic20/machine";

/*
 * The VIC-20's system variables (`Vic20SysVars.ts`, `dev/plans/commodore/VIC20.md`, step 9l): the values the ROMs leave at
 * READY, and that the names taken from the C64 name the same thing here.
 */

const at = (name: string) => vic20SysVars.find((v) => v.name === name)!.address;
const sizeOf = (v: SysVar) => (v.type === SysVarType.Array ? v.length! : v.type === SysVarType.Word ? 2 : 1);

describe("The VIC-20's system variables", () => {
  it("hold what the ROMs set at READY", async () => {
    const m = bootMachineToBasic(await createVic20Machine());
    const byte = (name: string) => m.doReadMemory(at(name));
    const word = (name: string) => byte(name) | (m.doReadMemory(at(name) + 1) << 8);
    expect(byte("USRPOK")).toBe(0x4c);
    expect([word("TXTTAB"), word("VARTAB"), word("MEMSIZ")]).toEqual([0x1001, 0x1003, 0x1e00]);
    expect([byte("HIBASE"), byte("XMAX"), byte("COLOR"), byte("LNMX"), byte("DFLTO")]).toEqual([0x1e, 10, 6, 21, 3]);
    expect(word("TAPE1")).toBe(at("TBUFFR"));
    // --- The vectors, as the Programmer's Reference Guide's memory map prints them
    const vectors = "CINV CBINV NMINV IOPEN ICLOSE ICHKIN ICKOUT ICLRCH IBASIN IBSOUT ISTOP IGETIN ICLALL USRCMD ILOAD ISAVE";
    expect(vectors.split(" ").map(word)).toEqual([
      0xeabf, 0xfed2, 0xfead, 0xf40a, 0xf34a, 0xf2c7, 0xf309, 0xf3f3, 0xf20e, 0xf27a, 0xf770, 0xf1f5, 0xf3ef, 0xfed2, 0xf549, 0xf685
    ]);
    // --- The line links end where the 23 rows and the KERNAL's end marker do
    expect(vic20SysVars.find((v) => v.name === "LDTB1")).toMatchObject({ address: 0xd9, length: 24 });
    expect(m.sysVars).toBe(vic20SysVars);
  });

  it("are at distinct addresses that do not overlap", () => {
    const sorted = [...vic20SysVars].sort((a, b) => a.address - b.address);
    // --- CHRGOT and TXTPTR are inside CHRGET's code, as on the C64
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].address, sorted[i].name).toBeGreaterThanOrEqual(sorted[i - 1].address + sizeOf(sorted[i - 1]));
    }
  });

  /**
   * The same instruction on the same address among the same bytes in both machines' ROMs: the same routine uses the
   * variable. The names without such a place are documented alike in both machines' manuals, or are no variables of the ROMs
   */
  it("take the C64's names only where the two ROMs use the address alike", () => {
    const pair = (basic: Uint8Array, kernal: Uint8Array) => [basic, kernal];
    const c64 = pair(readCbmRom("c64-basic-901226-01"), readCbmRom("c64-kernal-901227-03"));
    const vic = pair(readCbmRom("vic20-basic-901486-01"), readCbmRom("vic20-kernal-901486-07"));
    const NEAR = 4;
    /** Whether an opcode takes a zero-page or an absolute data address (JMP and JSR take none) */
    const accesses = (op: number, wide: boolean) =>
      wide
        ? ((op & 0x0c) === 0x0c || (op & 0x1f) === 0x19) && op !== 0x4c
        : (op & 0x0c) === 0x04 || (op & 0x0f) === 0x01;
    /** The `NEAR` bytes before and after every place that has the address after an opcode, with the opcode */
    const places = (roms: Uint8Array[], address: number) => {
      const found = new Set<string>();
      const wide = address > 0xff;
      for (const rom of roms) {
        for (let i = NEAR; i < 0x2000 - NEAR - 3; i++) {
          if (rom[i + 1] !== (address & 0xff) || (wide && rom[i + 2] !== address >> 8)) continue;
          if (!accesses(rom[i], wide)) continue;
          const end = i + (wide ? 3 : 2);
          found.add(`after ${rom.slice(i, end + NEAR)}`).add(`before ${rom.slice(i - NEAR, end)}`);
        }
      }
      return found;
    };
    const unproven = vic20SysVars.filter((v) => {
      for (let k = 0; k < sizeOf(v); k++) {
        const ours = places(vic, v.address + k);
        for (const place of places(c64, v.address + k)) if (ours.has(place)) return false;
      }
      return true;
    });
    expect(unproven.map((v) => v.name)).toEqual(["CHRGOT", "M51AJB", "BAUDOF", "USRCMD"]);
  });
});
