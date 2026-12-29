import { SysVar, SysVarType } from "@abstractions/SysVar";

import { c64SysVars } from "../c64/C64SysVars";

/*
 * The VIC-20's documented variables, for the System Variables panel and for naming the operands that read them.
 *
 * Its BASIC and KERNAL are the C64's ancestors, and keep nearly every variable at the same address. The VIC-20
 * Programmer's Reference Guide (Commodore, 4th printing, 1982, "Memory map", pp. 170-177; the archive.org scan
 * `VIC-20_Programmers_Reference_Guide_1983_Commodore_fourth_printing`, read on 2026-12-29) describes each address but gives
 * no names, so the names are the C64 guide's (`C64SysVars.ts`) wherever both guides give an address the same meaning.
 * `test/vic20-hw/sysvars.test.ts` checks that against the ROMs' own code. What differs:
 * - The 6502 has no port at $0000 and $0001: USR's jump is there, not at $0310.
 * - The KERNAL keeps no copy of the RS-232 interrupts' enable at $02A1.
 * - A screen line is 22 characters, a logical line up to four of them, and the screen has 23 rows.
 */
const NOT_ON_VIC20 = new Set(["D6510", "R6510", "USRPOK", "USRADD", "ENABL"]);

const VIC20_OWN: Readonly<Record<string, Partial<SysVar>>> = {
  LNMX: { description: "The length of the logical line, less one (21, 43, 65 or 87)." },
  LDTB1: { length: 24, description: "The screen line link table: one byte per row, bit 7 clear on a row that continues a logical line." }
};

export const vic20SysVars: SysVar[] = [
  { address: 0x0000, name: "USRPOK", type: SysVarType.Byte, description: "The JMP opcode of USR." },
  { address: 0x0001, name: "USRADD", type: SysVarType.Word, description: "The address USR jumps to." },
  ...c64SysVars.filter((v) => !NOT_ON_VIC20.has(v.name)).map((v) => ({ ...v, ...VIC20_OWN[v.name] }))
];
