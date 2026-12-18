import type { IoPortMap } from "@common/ioLog/ioLog";
import { portInfoOf } from "@common/ioLog/ioLog";
import type { DisassemblyItem, FetchResult, MemorySection } from "../common-types";
import { CUSTOM_Z80_DISASSEMBLY_TOOL, ICustomDisassembler, IDisassemblyApi } from "./custom-disassembly";

const IN_A_N = 0xdb;
const OUT_N_A = 0xd3;

/**
 * The comment for a port instruction, by the machine's port map: `IN A,(n)` and `OUT (n),A` name the port
 * the decoder answers at `n` (the other address byte, A, cannot change the device when the map's mask
 * ignores it). `IN r,(C)` and `OUT (C),r` take the port from BC, which a disassembly does not know.
 */
export function portInstructionComment(map: IoPortMap, opCodes: readonly number[] | undefined): string | undefined {
  if (!opCodes || opCodes.length !== 2) return undefined;
  const [op, n] = opCodes;
  if (op !== IN_A_N && op !== OUT_N_A) return undefined;
  // --- A mask with bits in the upper byte would make the device depend on A
  if (map.mask & 0xff00) return undefined;
  const info = portInfoOf(map, n);
  if (!info) return undefined;
  const effect = op === IN_A_N ? info.read : info.write;
  return effect ? `${info.name}: ${effect}` : info.name;
}

/**
 * A custom disassembler that names the ports of `IN A,(n)` and `OUT (n),A` by the machine's port map
 * (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6, D12). A comment a ROM annotation gives is kept.
 */
export class PortCommentDisassembler implements ICustomDisassembler {
  readonly toolId = CUSTOM_Z80_DISASSEMBLY_TOOL;

  constructor(private readonly map: IoPortMap) {}

  setDisassemblyApi(_api: IDisassemblyApi): void {}

  startSectionDisassembly(_section: MemorySection): void {}

  beforeInstruction(_fetchResult: FetchResult): boolean {
    return false;
  }

  afterInstruction(item: DisassemblyItem): void {
    if (item.hardComment) return;
    const comment = portInstructionComment(this.map, item.opCodes);
    if (comment) item.hardComment = comment;
  }
}
