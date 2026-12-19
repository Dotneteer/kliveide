import { t } from "@common/i18n/i18n";

/*
 * The TEC-1G's memory partitions (`dev/plans/TEC1G_PLAN.md` §6): 16K each, in the core's store order (`tec1g-memory.c`).
 * ROM partitions are negative, as `BreakpointInfo.partition` asks: the chip's four 16K quarters are -1..-4 (R0-R3, the
 * quarter SW3/SW4 put in the window); the RAM's two banks are 0 and 1; U9's two halves are 2 and 3 (EXPAND picks one).
 * A breakpoint in the window bound to R0 (MON3) does not fire in R1 (DIAGs).
 */

export const TEC1G_PARTITION_SIZE = 0x4000;
/** A slot where nothing answers (U9 empty) */
export const TEC1G_PARTITION_NONE = -100;

const STORE_RAM = 0x10000;
const STORE_U9 = 0x18000;

/** The ROM quarter's partition */
export const tec1gRomPartition = (quarter: number) => -1 - quarter;

/** A store offset's partition */
export function tec1gPartitionOfOffset(offset: number): number {
  if (offset < STORE_RAM) return tec1gRomPartition(offset >> 14);
  if (offset < STORE_U9) return (offset - STORE_RAM) >> 14;
  return 2 + ((offset - STORE_U9) >> 14);
}

/** A partition's first store offset, or undefined */
export function tec1gPartitionBase(partition: number): number | undefined {
  if (partition <= -1 && partition >= -4) return (-1 - partition) * TEC1G_PARTITION_SIZE;
  if (partition === 0 || partition === 1) return STORE_RAM + partition * TEC1G_PARTITION_SIZE;
  if (partition === 2 || partition === 3) return STORE_U9 + (partition - 2) * TEC1G_PARTITION_SIZE;
  return undefined;
}

/** The labels: R0-R3 for the chip's quarters a chip of this size has, 0-1 for the RAM, U0-U1 for U9's halves */
export function tec1gPartitionLabels(chipSize: number, u9Fitted: boolean): Record<number, string> {
  const labels: Record<number, string> = {};
  const quarters = Math.max(1, Math.ceil(chipSize / TEC1G_PARTITION_SIZE));
  for (let q = 0; q < quarters; q++) labels[tec1gRomPartition(q)] = `R${q}`;
  labels[0] = "0";
  labels[1] = "1";
  if (u9Fitted) {
    labels[2] = "U0";
    labels[3] = "U1";
  }
  return labels;
}

export function tec1gPartitionDescriptions(chipSize: number, u9Fitted: boolean): Record<number, string> {
  const result: Record<number, string> = {};
  for (const key of Object.keys(tec1gPartitionLabels(chipSize, u9Fitted))) {
    const p = Number(key);
    if (p < 0) result[p] = t("emu.tec1g.partition.rom", { quarter: -1 - p });
    else if (p < 2) result[p] = t("emu.tec1g.partition.ram", { bank: p });
    else result[p] = t("emu.tec1g.partition.u9", { half: p - 2 });
  }
  return result;
}

export function tec1gPartitionGroups(chipSize: number, u9Fitted: boolean): Record<number, string> {
  const result: Record<number, string> = {};
  for (const key of Object.keys(tec1gPartitionLabels(chipSize, u9Fitted))) {
    const p = Number(key);
    result[p] = p < 0 ? t("emu.tec1g.partition.groupRom") : p < 2 ? t("emu.tec1g.partition.groupRam") : t("emu.tec1g.partition.groupU9");
  }
  return result;
}
