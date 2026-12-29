import { vic20BasicEnd, vic20BasicStart } from "@common/commodore/vic20CodePlacement";
import { MC_VIC20_RAM, MI_VIC20 } from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { vic20RamBlocks } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { CbmModelType } from "@main/m6502-compiler/CbmModelTypes";

/*
 * What ca65 and ld65 build for (`dev/plans/commodore/VIC20.md` step 9m): the project's machine. The C64 target has its
 * own configuration for a plain machine-code program, `c64-asm.cfg`; cc65 has none for the VIC-20, whose BASIC
 * starts at three addresses, so Klive writes one for the machine's RAM.
 */

export type Ca65Target = {
  /** ca65's `-t`: the predefined symbols and the character set of strings */
  name: "c64" | "vic20";
  library: string;
  /** The linker configuration without a project's own: one of cc65's by name, or a file to write */
  linkerConfig: string | { fileName: string; text: string };
  modelType: CbmModelType;
};

export const C64_CA65_TARGET: Ca65Target = {
  name: "c64",
  library: "c64.lib",
  linkerConfig: "c64-asm.cfg",
  modelType: CbmModelType.C64
};

/** The target of a machine; any machine but the VIC-20 builds for the C64 */
export function ca65TargetOf(machineId: string | undefined, config?: MachineConfigSet): Ca65Target {
  if (machineId !== MI_VIC20) return C64_CA65_TARGET;
  const ram = vic20RamBlocks(config?.[MC_VIC20_RAM]);
  return {
    name: "vic20",
    library: "vic20.lib",
    linkerConfig: { fileName: "klive-vic20.cfg", text: vic20LinkerConfig(ram) },
    modelType: CbmModelType.Vic20
  };
}

const hex = (n: number) => `$${n.toString(16).toUpperCase().padStart(4, "0")}`;

/**
 * The ld65 configuration of a machine-code program (a PRG) in BASIC's memory with the RAM blocks `ram`, from where BASIC's
 * program starts to the end of BASIC's memory. The load address comes from `vic20.lib`, as in cc65's configurations.
 */
export function vic20LinkerConfig(ram: number): string {
  const start = vic20BasicStart(ram);
  return `# A machine-code program for a VIC-20 whose BASIC has ${hex(start)}-${hex(vic20BasicEnd(ram) - 1)}
SYMBOLS {
    __LOADADDR__: type = import;
}
MEMORY {
    ZP:       file = "", start = $0002, size = $00FE, define = yes;
    LOADADDR: file = %O, start = ${hex(start - 2)}, size = $0002;
    MAIN:     file = %O, start = ${hex(start)}, size = ${hex(vic20BasicEnd(ram) - start)};
}
SEGMENTS {
    ZEROPAGE: load = ZP,       type = zp,  optional = yes;
    LOADADDR: load = LOADADDR, type = ro;
    EXEHDR:   load = MAIN,     type = ro,  optional = yes;
    CODE:     load = MAIN,     type = rw;
    RODATA:   load = MAIN,     type = ro,  optional = yes;
    DATA:     load = MAIN,     type = rw,  optional = yes;
    BSS:      load = MAIN,     type = bss, optional = yes, define = yes;
}
`;
}
