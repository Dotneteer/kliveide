import type { IoPortMap } from "@common/ioLog/ioLog";
import { portInfoOf } from "@common/ioLog/ioLog";
import type { DisassemblyItem, FetchResult, MemorySection } from "../common-types";
import { CUSTOM_Z80_DISASSEMBLY_TOOL, ICustomDisassembler, IDisassemblyApi } from "./custom-disassembly";

const IN_A_N = 0xdb;
const OUT_N_A = 0xd3;
const LD_A_N = 0x3e;

/**
 * The comment for a port instruction, by the machine's port map: `IN A,(n)` and `OUT (n),A` name the port
 * the decoder answers at `n` (the other address byte, A, cannot change the device when the map's mask
 * ignores it). `IN r,(C)` and `OUT (C),r` take the port from BC, which a disassembly does not know.
 *
 * A port whose values have names (`IoPortInfo.values`: the Z80-MBC2's operations) names the value too, when the
 * instruction just before, `previous`, loads a constant into A.
 */
export function portInstructionComment(
  map: IoPortMap,
  opCodes: readonly number[] | undefined,
  previous?: readonly number[]
): string | undefined {
  if (!opCodes || opCodes.length !== 2) return undefined;
  const [op, n] = opCodes;
  if (op !== IN_A_N && op !== OUT_N_A) return undefined;
  // --- A mask with bits in the upper byte would make the device depend on A
  if (map.mask & 0xff00) return undefined;
  const info = portInfoOf(map, n);
  if (!info) return undefined;
  const value = op === OUT_N_A && previous?.length === 2 && previous[0] === LD_A_N ? info.values?.[previous[1]] : undefined;
  if (value) return `${info.name}: ${value}`;
  const effect = op === IN_A_N ? info.read : info.write;
  const name = op === IN_A_N ? (info.readName ?? info.name) : info.name;
  return effect ? `${name}: ${effect}` : name;
}

/**
 * A custom disassembler that names the ports of `IN A,(n)` and `OUT (n),A` by the machine's port map
 *. A comment a ROM annotation gives is kept.
 */
export class PortCommentDisassembler implements ICustomDisassembler {
  readonly toolId = CUSTOM_Z80_DISASSEMBLY_TOOL;

  /** The instruction before, in the same section */
  private previous?: readonly number[];

  constructor(private readonly map: IoPortMap) {}

  setDisassemblyApi(_api: IDisassemblyApi): void {}

  startSectionDisassembly(_section: MemorySection): void {
    this.previous = undefined;
  }

  beforeInstruction(_fetchResult: FetchResult): boolean {
    return false;
  }

  afterInstruction(item: DisassemblyItem): void {
    const previous = this.previous;
    this.previous = item.opCodes;
    if (item.hardComment) return;
    const comment = portInstructionComment(this.map, item.opCodes, previous);
    if (comment) item.hardComment = comment;
  }
}
