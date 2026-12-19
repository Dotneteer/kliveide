import { isRomPartitionOf, type BankSpace, type SlotPaging } from "@common/annotations/bankSpace";
import type { CustomDisassemblyContext } from "@renderer/appIde/disassemblers/z80-disassembler/rom-gated-disassembler";

import { MI_ZX80, MI_ZX81 } from "@common/machines/constants";
import {
  isBasic48RomPage,
  isZx80Rom,
  isZx81Rom,
  knownRomPageKind,
  type RomPageIdentity
} from "@common/roms/romIdentity";

/**
 * The context a machine's custom disassembler is gated with (`rom-gated-disassembler.ts`): whether
 * the code at an address is in the ROM page it describes, under this refresh's paging.
 *
 * @param partition In a bank view, the one partition shown; absent in the 64K view
 * @param identityOf A ROM partition's identity (`getRomSources`), when known
 */
export function customDisassemblyContextFor(
  machineId: string | undefined,
  space: BankSpace | undefined,
  slots: SlotPaging,
  identityOf: (partition: number) => RomPageIdentity | undefined,
  partition?: number,
  modelId?: string
): CustomDisassemblyContext {
  const romPartitionAt = (address: number): number | undefined => {
    if (partition !== undefined) return isRomPartitionOf(space, partition) ? partition : undefined;
    const site = space?.siteAt(address & 0xffff, slots);
    return site?.kind === "rom" ? site.partition : undefined;
  };
  const zx = machineId === MI_ZX80 || machineId === MI_ZX81;
  return {
    modelId,
    inDescribedRom(address) {
      const rom = romPartitionAt(address);
      if (rom === undefined) return false;
      const identity = identityOf(rom);
      return zx ? isZx81Rom(machineId, identity) : isBasic48RomPage(machineId, rom, identity);
    },
    inZx80Rom(address) {
      const rom = romPartitionAt(address);
      return rom !== undefined && isZx80Rom(machineId, identityOf(rom));
    },
    inRomOfKind(address, kind) {
      const rom = romPartitionAt(address);
      return rom !== undefined && knownRomPageKind(identityOf(rom)) === kind;
    }
  };
}
