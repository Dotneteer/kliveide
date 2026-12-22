import { iosOperation, IOS_NO_OPERATION } from "@common/mbc2/iosOperations";
import { mbc2PartitionOf } from "@emu/machines/mbc2/mbc2Partitions";

/*
 * The Z80-MBC2's 16-byte history context (`mbc2HistoryContext` in `mbc2.c`):
 *   0    the operation IOS holds (FFh: none)
 *   1    the OS bank at 0000h-7FFFh
 *   2    the interrupts: bits 0-1 enabled (serial Rx, Systick), 4-5 SYSIRQ's bits, 7 the /INT line
 *   3    the Systick's period in ms
 *   4    the open disk (FFh: none); 5-6 the track, 7 the sector
 *   8    the disk error, as ERRDISK gives it
 */

export function mbc2PartitionFor(context: Uint8Array, address: number): number | undefined {
  return mbc2PartitionOf(address & 0xffff, context[1]);
}

export function describeMbc2Context(context: Uint8Array): string {
  const code = context[0];
  const hex = code.toString(16).toUpperCase().padStart(2, "0");
  const name = code === IOS_NO_OPERATION ? "-" : (iosOperation(code)?.name ?? `${hex}h`);
  // --- R the serial Rx interrupt, T the Systick; INT while the line asks the Z80
  const enabled = (context[2] & 1 ? "R" : "") + (context[2] & 2 ? "T" : "");
  const irq = context[2] === 0 ? "" : ` IRQ=${enabled || "-"}${context[2] & 0x80 ? " INT" : ""}`;
  // --- The disk only while a disk operation is stored: SELDISK to WRITESECT, ERRDISK to SDMOUNT
  const place = `${context[5] | (context[6] << 8)}/${context[7]}`;
  const disk =
    (code >= 0x09 && code <= 0x0c) || (code >= 0x85 && code <= 0x87)
      ? ` DISK=${context[4] === 0xff ? "-" : context[4]}:${place}${context[8] ? ` ERR=${context[8]}` : ""}`
      : "";
  return `IOS=${name} BANK=${context[1]}${irq}${disk}`;
}
