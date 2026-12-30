import type { HistoryRecord } from "../historyRecord";
import { c64PartitionFor, describeC64Context } from "./c64Context";
import { describeEpContext, epPartitionFor } from "./epContext";
import { describeSamContext, samPartitionFor } from "./samContext";
import { describeScContext, scPartitionFor } from "./scContext";
import { describeTec1Context, tec1PartitionFor } from "./tec1Context";
import { describeTec1gContext, tec1gPartitionFor } from "./tec1gContext";
import { describeMbc2Context, mbc2PartitionFor } from "./mbc2Context";
import { describeRc2014Context, rc2014PartitionFor } from "./rc2014Context";
import { describeHt1080zContext, ht1080zPartitionFor } from "./ht1080zContext";
import { describeSp128Context, sp128PartitionFor } from "./sp128Context";
import { describeSp48Context, sp48PartitionFor } from "./sp48Context";
import { describeSpP3eContext, spp3ePartitionFor } from "./spp3eContext";
import { describeTimexContext, timexPartitionFor } from "./timexContext";
import { describeTvcContext, tvcPartitionFor } from "./tvcContext";
import { describeVic20Context, vic20PartitionFor } from "./vic20Context";
import { describeZ88Context, z88PartitionFor } from "./z88Context";
import { describeZx8081Context, zx8081PartitionFor } from "./zx8081Context";
import { describeZxNextContext, describeZxNextDmaHold, zxNextPartitionFor } from "./zxnextContext";

/*
 * The per-machine context decoders (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` D4, D14). A machine
 * that records history names its decoder by `historyMachineId` - its machine id. G4.2
 * (`dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md`) added one per core; models share their machine's.
 */

export type HistoryContextDecoder = {
  /** The partition an address was in when the record was made (trap T13) */
  partitionFor(context: Uint8Array, address: number): number | undefined;
  /** The detail pane's text for an instruction's context */
  describe(context: Uint8Array, partitionLabels?: Record<number, string>): string;
  /**
   * The row text of a machine-specific event record (the Next's DMA hold), or ""; `withTime: false`
   * leaves out how long it took (a diff-friendly trace, `dev/plans/TRACE_EXPORT_PLAN.md` T2)
   */
  describeEvent?(record: Pick<HistoryRecord, "repeat" | "context" | "kind">, withTime?: boolean): string;
  /** What a record's frame tact counts in */
  frameTactUnit: string;
  /** Frame tacts per CPU T-state at the machine's base clock (the Next's tact is a 28 MHz tick) */
  frameTactsPerBaseT: number;
};

/** A machine whose frame position counts CPU T-states */
function tStates(partitionFor: HistoryContextDecoder["partitionFor"], describe: HistoryContextDecoder["describe"]): HistoryContextDecoder {
  return { partitionFor, describe, frameTactUnit: "T-states", frameTactsPerBaseT: 1 };
}

const decoders: Record<string, HistoryContextDecoder> = {
  sp48: tStates(sp48PartitionFor, describeSp48Context),
  timex: tStates(timexPartitionFor, describeTimexContext),
  sp128: tStates(sp128PartitionFor, describeSp128Context),
  scorpion: tStates(sp128PartitionFor, describeSp128Context),
  spp3e: tStates(spp3ePartitionFor, describeSpP3eContext),
  z88: tStates(z88PartitionFor, describeZ88Context),
  zx80: tStates(zx8081PartitionFor, describeZx8081Context),
  zx81: tStates(zx8081PartitionFor, describeZx8081Context),
  ht1080z: tStates(ht1080zPartitionFor, describeHt1080zContext),
  tvc: tStates(tvcPartitionFor, describeTvcContext),
  ep: tStates(epPartitionFor, describeEpContext),
  sam: tStates(samPartitionFor, describeSamContext),
  scross: tStates(scPartitionFor, describeScContext),
  tec1: tStates(tec1PartitionFor, describeTec1Context),
  tec1g: tStates(tec1gPartitionFor, describeTec1gContext),
  mbc2: tStates(mbc2PartitionFor, describeMbc2Context),
  rc2014: tStates(rc2014PartitionFor, describeRc2014Context),
  // --- A 6502's frame position counts its cycles
  c64: { partitionFor: c64PartitionFor, describe: describeC64Context, frameTactUnit: "cycles", frameTactsPerBaseT: 1 },
  vic20: { partitionFor: vic20PartitionFor, describe: describeVic20Context, frameTactUnit: "cycles", frameTactsPerBaseT: 1 },
  zxnext: {
    partitionFor: zxNextPartitionFor,
    describe: describeZxNextContext,
    describeEvent: describeZxNextDmaHold,
    frameTactUnit: "28 MHz ticks",
    frameTactsPerBaseT: 8
  }
};

/** The context decoder of a machine; undefined for a machine that does not record history */
export function historyContextDecoder(machineId: string | undefined): HistoryContextDecoder | undefined {
  return machineId ? decoders[machineId] : undefined;
}
