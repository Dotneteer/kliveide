import { t } from "@common/i18n/i18n";
import { C64_PARTITION_BASIC, C64_PARTITION_KERNAL } from "@common/commodore/c64Partitions";
import { CBM_DRIVE8_ADDRESS_SPACE, DRIVE1541_DOS_BASE, DRIVE1541_DOS_PARTITION } from "@common/commodore/drive8Space";
import {
  CBM_MACHINE_IDS,
  MI_C64,
  MC_MEM_SIZE,
  MC_ZX80_ROM8K,
  MI_HT1080Z,
  MI_TVC,
  MC_TVC_MODEL,
  MI_ENTERPRISE,
  MC_EP_MODEL,
  MI_SAM_COUPE,
  MC_SAM_MODEL,
  MC_Z88_INTRAM,
  MI_Z88,
  MI_SCORPION,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_TIMEX,
  MI_ZX80,
  MI_ZX81,
  MI_ZXNEXT
} from "@common/machines/constants";

/*
 * How a machine's memory is named in annotations: the **bank space**.
 *
 * Annotations, sidecar breakpoints and label breakpoints all talk about a place in memory as a 16K
 * bank and an offset in it, because that is what survives paging: `call DrawSprite` names the same
 * bytes whichever slot their bank happens to sit in. What differs between machines is the arithmetic
 * between that site and a Z80 address, and it used to be written out four times, every time as the
 * ZX Spectrum Next's 8K-page arithmetic. On a 128K that arithmetic is not wrong loudly — a bank
 * breakpoint simply never fires (T1 of `dev/patterns/annotations.md`).
 *
 * So every conversion goes through one object per machine, and `bankSpaceFor` is the only place a
 * machine id is looked at.
 *
 * - `next`: a partition is an 8K page; 16K bank B is pages 2B and 2B+1, in any two slots.
 * - `sp128` / `plus3` / `scorpion`: a partition is the 16K bank itself (`getCurrentPartitions`
 *   reports it twice, once per 8K half of the slot — T3). Negative partitions are ROM.
 * - `sp48`: no partitions at all (T2). Its memory is named as the 128K's banks 5, 2 and 0, which is
 *   what a 48K snapshot's RAM maps to, so a 48K program annotated once keeps its annotations on a
 *   128K in 48K mode (A3).
 * - `timex`: HOME as the 48K. A DOCK or EXROM chunk is not annotatable: no site.
 * - `zx81` / `zx80`: no partitions; a fixed map with mirrors that depend on the model (T11). An
 *   address folds to its *canonical* address — the lowest one a data access reaches the byte at, the
 *   rule the core's profile layout uses — and the canonical RAM is cut into 16K blocks.
 * - `ht1080z`: no partitions, no mirrors. Two ROM pages at fixed addresses, the BASIC (`-1`,
 *   $0000-$2FFF) and the extension (`-2`, $3000-$37FF), each counted from its own start; RAM from
 *   $4000 as 16K blocks 1-3. The keyboard and the video RAM ($3800-$3FFF) cannot be annotated.
 * - `tvc`: the Videoton TVC's 16K partitions, as the 128K's (`dev/ai/videoton-tvc.md`, "Memory
 *   partitions, history and profile"): U0-U3 are banks 0-3, the video banks 4 (and 5-7 on the
 *   64K+). The ROM is named by chip, each its own file and so its own sidecar (`TVC_ROM_PAGES`):
 *   SYS's low half (-1) and high half (-9), and EXTH (-3, the high half of EXT; the card window
 *   below it is no ROM page). CART (-2) and the HBF card's pages stay the machine's partitions.
 * - `ep`: the Enterprise 64/128's 256 segments, numbered as DAVE numbers them: any 16K page can show any segment, so
 * every segment is a bank, its number the partition. The
 *   ROM segments (EXOS 00h-01h, the cartridge 04h, the FILE: ROM 10h, EXDOS 20h-21h) are ROM pages under
 *   their own segment numbers; the 64's missing F8h-FBh are not RAM.
 * - `c64`: the Commodore 64's ROMs only (`dev/plans/commodore/ROM_ANNOTATIONS.md` §3.4): BASIC
 *   (partition 1, $A000) and the KERNAL (partition 2, $E000), each an 8K page counted from its own
 *   start, named at an address only while the PLA maps that chip there (the machine's `getPartition`).
 *   Its RAM cannot be annotated yet: no banks.
 * - `sam`: the SAM Coupé's 16K pages, numbered as the machine numbers
 *   its partitions (`samMachineInfo.ts`): internal pages 0-31 by their number, external pages from 80h,
 *   each a bank; ROM0 (40h, at $0000) and ROM1 (41h, at $C000) are ROM pages. The 256K's pages 16-31
 *   are not RAM.
 * - `z88`: the Cambridge Z88's 256 banks, by their own number, any of them in any segment the Blink
 *   pages. Segments 1-3 show a whole bank;
 *   segment 0 is two 8K halves: $0000-$1FFF is bank $00 (or RAM bank $20 with COM.RAMS) and
 *   $2000-$3FFF is the half of bank `SR0 & $FE` that bit 0 of SR0 picks. The slot 0 banks $00-$1F are
 *   ROM pages under their own bank numbers.
 */

/** Which bank space a machine's annotations are numbered in. Not a machine model. */
export type AnnotationMachine =
  | "next"
  | "sp48"
  | "sp128"
  | "plus3"
  | "scorpion"
  | "timex"
  | "zx81"
  | "zx80"
  | "ht1080z"
  | "tvc"
  | "ep"
  | "sam"
  | "z88"
  | "c64"
  | "rom";

/** One partition index per 8K slot, as `resolveMem64kPartitions` / `getCurrentPartitions` give it. */
export type SlotPaging = readonly (number | undefined)[] | undefined;

/** A place in a RAM bank. */
export type BankSite = { bank: number; offset: number };

/** Where a Z80 address is: in a RAM bank, or in a ROM page (by the partition it is paged as). */
export type MemorySite =
  | { kind: "bank"; bank: number; offset: number }
  | { kind: "rom"; partition: number; offset: number };

/**
 * A bank breakpoint armed on a machine with no partitions matches whatever is paged at its address:
 * the 48K and the ZX80/ZX81 have nothing else there. Distinct from every real partition index.
 */
export const ANY_PARTITION = Number.MIN_SAFE_INTEGER;

export interface BankSpace {
  readonly id: AnnotationMachine;
  readonly bankSize: 0x4000;
  /** The highest bank number a sidecar for this space may hold. */
  readonly maxBank: number;
  /** The RAM banks this machine has, in listing order. */
  readonly ramBanks: readonly number[];
  /** The Next's extended opcodes. */
  readonly extendedSet: boolean;
  /** Whether `bp-set <bank>:+<offset>` means anything here (not on the ZX80/ZX81: no banks). */
  readonly bankBreakpoints: boolean;
  /** Where an address is now, or `undefined` for memory that cannot be annotated. */
  siteAt(address: number, slots: SlotPaging): MemorySite | undefined;
  /** Every address a bank site is visible at now: none, one, or several (two slots, mirrors). */
  addressesOf(site: BankSite, slots: SlotPaging): number[];
  /**
   * The breakpoint partition a bank site is matched against, or `undefined` when the machine has
   * none and the site's address alone decides.
   */
  partitionOf(site: BankSite): number | undefined;
  /**
   * Every address a bank breakpoint could appear at under *any* paging: the addresses it is armed
   * at, the partition test at fire time picking out the real one.
   */
  candidateAddresses(site: BankSite): number[];
  /** Which 16K slot a bank is listed at when nothing else says (`offsetIndex`). */
  defaultOffsetIndex(bank: number): 0 | 1 | 2 | 3;
  /**
   * The address a ROM page starts at, on a machine whose ROM pages sit at fixed addresses and do
   * not all start at $0000 (the HT-1080Z's extension ROM, the TVC's chips at $C000 and $E000). Absent:
   * every ROM page starts at $0000.
   */
  romBase?(partition: number): number | undefined;
  /**
   * Whether a partition holds ROM, on a machine whose ROM partitions are not the negative ones (the
   * Enterprise numbers every segment, ROM or RAM, as DAVE does). Absent: the negative partitions.
   */
  isRomPartition?(partition: number): boolean;
}

/** Whether a partition of this bank space holds ROM: its own rule, else a negative number. */
export function isRomPartitionOf(space: BankSpace | undefined, partition: number): boolean {
  return space?.isRomPartition ? space.isRomPartition(partition) : partition < 0;
}

const BANK_SIZE = 0x4000 as const;

function slotPartition(slots: SlotPaging, address: number): number | undefined {
  return slots?.[(address >> 13) & 0x07];
}

/** The 128K-style default listing slot: bank 5 at `$4000`, bank 2 at `$8000`, the rest at `$C000`. */
function spectrumOffsetIndex(bank: number): 0 | 1 | 2 | 3 {
  return bank === 5 ? 1 : bank === 2 ? 2 : 3;
}

// ------------------------------------------------------------------------------------------------
// The ZX Spectrum Next: 8K pages

/**
 * The Next's 16K ROM partitions: R0-R3 (`-1`..`-4`) and the alternate ROM's X0/X1 (`-5`, `-6`). The core
 * pages one in both of slots 0 and 1, so a site in it is offset within the 16K page, as its ROM
 * sidecar counts. The others (the DivMMC ROM and RAM) are 8K, a slot each.
 */
function isNext16kRom(partition: number): boolean {
  return partition <= -1 && partition >= -6;
}

export const nextBankSpace: BankSpace = {
  id: "next",
  bankSize: BANK_SIZE,
  maxBank: 111,
  ramBanks: Array.from({ length: 112 }, (_, i) => i),
  extendedSet: true,
  bankBreakpoints: true,
  siteAt(address, slots) {
    const page = slotPartition(slots, address);
    if (page === undefined) return undefined;
    if (page < 0) {
      return { kind: "rom", partition: page, offset: address & (isNext16kRom(page) ? 0x3fff : 0x1fff) };
    }
    return { kind: "bank", bank: page >> 1, offset: (page & 0x01) * 0x2000 + (address & 0x1fff) };
  },
  addressesOf(site, slots) {
    const page = nextPartitionOf(site);
    const result: number[] = [];
    for (let slot = 0; slot < 8; slot++) {
      if (slots?.[slot] === page) result.push(slot * 0x2000 + (site.offset & 0x1fff));
    }
    return result;
  },
  partitionOf: nextPartitionOf,
  candidateAddresses(site) {
    const pageOffset = site.offset & 0x1fff;
    return Array.from({ length: 8 }, (_, slot) => slot * 0x2000 + pageOffset);
  },
  defaultOffsetIndex: spectrumOffsetIndex
};

/** The 8K page a Next bank site is in: `2B` for the low half of bank B, `2B+1` for the high. */
function nextPartitionOf(site: BankSite): number {
  return site.bank * 2 + ((site.offset >> 13) & 0x01);
}

// ------------------------------------------------------------------------------------------------
// The 128K family: 16K partitions

function sixteenKBankSpace(id: AnnotationMachine, banks: number): BankSpace {
  return {
    id,
    bankSize: BANK_SIZE,
    maxBank: banks - 1,
    ramBanks: Array.from({ length: banks }, (_, i) => i),
    extendedSet: false,
    bankBreakpoints: true,
    siteAt(address, slots) {
      const partition = slotPartition(slots, address);
      if (partition === undefined) return undefined;
      const offset = address & 0x3fff;
      return partition < 0
        ? { kind: "rom", partition, offset }
        : { kind: "bank", bank: partition, offset };
    },
    addressesOf(site, slots) {
      const result: number[] = [];
      for (let slot16 = 0; slot16 < 4; slot16++) {
        // --- Each 16K slot is reported twice (T3); its first 8K entry speaks for both.
        if (slots?.[slot16 * 2] === site.bank) result.push(slot16 * 0x4000 + site.offset);
      }
      return result;
    },
    partitionOf: (site) => site.bank,
    candidateAddresses: (site) => [0, 1, 2, 3].map((slot16) => slot16 * 0x4000 + site.offset),
    defaultOffsetIndex: spectrumOffsetIndex
  };
}

export const sp128BankSpace = sixteenKBankSpace("sp128", 8);
export const plus3BankSpace = sixteenKBankSpace("plus3", 8);
export const scorpionBankSpace = sixteenKBankSpace("scorpion", 16);

// ------------------------------------------------------------------------------------------------
// The 48K and the Timex HOME bank: a fixed map, named as the 128K's banks 5, 2 and 0

/** The 48K's RAM, by 16K slot: `$4000` is bank 5, `$8000` bank 2, `$C000` bank 0. */
const FIXED_48K_BANKS = [undefined, 5, 2, 0] as const;

function fixed48kAddress(site: BankSite): number | undefined {
  const slot16 = FIXED_48K_BANKS.indexOf(site.bank as 5 | 2 | 0);
  return slot16 > 0 ? slot16 * 0x4000 + site.offset : undefined;
}

function fixed48kSite(address: number): MemorySite {
  const slot16 = (address >> 14) & 0x03;
  return slot16 === 0
    ? { kind: "rom", partition: -1, offset: address & 0x3fff }
    : { kind: "bank", bank: FIXED_48K_BANKS[slot16]!, offset: address & 0x3fff };
}

export const sp48BankSpace: BankSpace = {
  id: "sp48",
  bankSize: BANK_SIZE,
  maxBank: 7,
  ramBanks: [5, 2, 0],
  extendedSet: false,
  bankBreakpoints: true,
  siteAt: (address) => fixed48kSite(address & 0xffff),
  addressesOf(site) {
    const address = fixed48kAddress(site);
    return address === undefined ? [] : [address];
  },
  // --- No partitions: the address alone decides.
  partitionOf: () => undefined,
  candidateAddresses(site) {
    const address = fixed48kAddress(site);
    return address === undefined ? [] : [address];
  },
  defaultOffsetIndex: spectrumOffsetIndex
};

/** The Timex partition of a HOME chunk: `-1`/`-2` for the ROM chunks, the chunk itself for RAM. */
function timexHomePartition(chunk: number): number {
  return chunk < 2 ? -(chunk + 1) : chunk;
}

export const timexBankSpace: BankSpace = {
  id: "timex",
  bankSize: BANK_SIZE,
  maxBank: 7,
  ramBanks: [5, 2, 0],
  extendedSet: false,
  bankBreakpoints: true,
  siteAt(address, slots) {
    const chunk = (address >> 13) & 0x07;
    // --- Only HOME is annotatable (Q4): a DOCK or EXROM chunk has no site.
    if (slots && slots.length > 0 && slots[chunk] !== timexHomePartition(chunk)) return undefined;
    return fixed48kSite(address & 0xffff);
  },
  addressesOf(site, slots) {
    const address = fixed48kAddress(site);
    if (address === undefined) return [];
    const chunk = address >> 13;
    return slots && slots.length > 0 && slots[chunk] !== timexHomePartition(chunk) ? [] : [address];
  },
  // --- The HOME RAM chunk the site is in: a breakpoint there must not fire while DOCK is paged.
  partitionOf(site) {
    const address = fixed48kAddress(site);
    return address === undefined ? undefined : address >> 13;
  },
  candidateAddresses(site) {
    const address = fixed48kAddress(site);
    return address === undefined ? [] : [address];
  },
  defaultOffsetIndex: spectrumOffsetIndex
};

// ------------------------------------------------------------------------------------------------
// The ZX80 and ZX81: canonical addresses, mirrors by model

/** What the ZX80/ZX81 map depends on: the RAM size and which ROM is fitted. */
export type Zx8081MemoryModel = {
  ramKb: 1 | 16 | 64;
  /** The 8K ZX81 ROM (also the ZX80 upgrade); otherwise the ZX80's 4K. */
  rom8k: boolean;
};

/**
 * The ZX80/ZX81 bank space for one model. The fold follows the core's data read
 * (`zx8081-memory.c`): below the RAM base the ROM, masked to its size; from it the RAM, masked to
 * its size. So the canonical address of a RAM byte is `base + (address & mask)`, and of a ROM byte
 * `address & romMask`.
 */
export function zx8081BankSpace(
  id: "zx81" | "zx80",
  model: Zx8081MemoryModel
): BankSpace & { canonicalAddress(address: number): number } {
  const romMask = model.rom8k ? 0x1fff : 0x0fff;
  const ramBase = model.ramKb === 64 ? 0x2000 : 0x4000;
  const ramMask = model.ramKb === 64 ? 0xffff : model.ramKb === 16 ? 0x3fff : 0x03ff;
  const ramBanks = model.ramKb === 64 ? [0, 1, 2, 3] : [1];

  const canonicalAddress = (address: number): number => {
    const a = address & 0xffff;
    if (a < ramBase) return a & romMask;
    return model.ramKb === 64 ? a : ramBase + (a & ramMask);
  };

  /** Every CPU address a canonical RAM address is seen at, the canonical one first. */
  const ramMirrors = (canonical: number): number[] => {
    if (model.ramKb === 64) return [canonical];
    const result: number[] = [];
    const step = ramMask + 1;
    for (let a = ramBase + (canonical & ramMask); a <= 0xffff; a += step) result.push(a);
    return result;
  };

  const isCanonicalRam = (address: number): boolean =>
    address >= ramBase && canonicalAddress(address) === address;

  return {
    id,
    bankSize: BANK_SIZE,
    maxBank: 3,
    ramBanks,
    extendedSet: false,
    // --- No banks to page: a bank breakpoint is refused, a label one resolves to its address.
    bankBreakpoints: false,
    canonicalAddress,
    siteAt(address) {
      const a = address & 0xffff;
      if (a < ramBase) return { kind: "rom", partition: -1, offset: a & romMask };
      const canonical = canonicalAddress(a);
      return { kind: "bank", bank: canonical >> 14, offset: canonical & 0x3fff };
    },
    addressesOf(site) {
      const canonical = site.bank * BANK_SIZE + site.offset;
      return isCanonicalRam(canonical) ? ramMirrors(canonical) : [];
    },
    partitionOf: () => undefined,
    candidateAddresses(site) {
      const canonical = site.bank * BANK_SIZE + site.offset;
      return isCanonicalRam(canonical) ? ramMirrors(canonical) : [];
    },
    defaultOffsetIndex: (bank) => (bank & 0x03) as 0 | 1 | 2 | 3
  };
}

/** Every address a ROM offset is visible at on a ZX80/ZX81 model: the ROM and its mirrors below the RAM. */
export function zx8081RomAddresses(model: Zx8081MemoryModel, offset: number): number[] {
  const romSize = model.rom8k ? 0x2000 : 0x1000;
  const ramBase = model.ramKb === 64 ? 0x2000 : 0x4000;
  const result: number[] = [];
  for (let a = offset & (romSize - 1); a < ramBase; a += romSize) result.push(a);
  return result;
}

// ------------------------------------------------------------------------------------------------
// The HT-1080Z: two ROM pages at fixed addresses, RAM from $4000

/** The HT-1080Z's ROM pages: the partition each is reported as, where it starts and its size. */
export const HT1080Z_ROM_PAGES = [
  { partition: -1, start: 0x0000, size: 0x3000 },
  { partition: -2, start: 0x3000, size: 0x0800 }
] as const;

/** The HT-1080Z bank space for a RAM size: 16K ($4000-$7FFF) or 48K ($4000-$FFFF). */
export function ht1080zBankSpace(ramKb: 16 | 48): BankSpace {
  const ramBanks = ramKb === 48 ? [1, 2, 3] : [1];
  const ramEnd = 0x4000 + ramKb * 0x400 - 1;
  const ramAddress = (site: BankSite): number[] =>
    ramBanks.includes(site.bank) && site.offset >= 0 && site.offset < BANK_SIZE
      ? [site.bank * BANK_SIZE + site.offset]
      : [];
  return {
    id: "ht1080z",
    bankSize: BANK_SIZE,
    maxBank: 3,
    ramBanks,
    extendedSet: false,
    // --- Nothing is paged: a bank breakpoint is refused, a label one resolves to its address
    bankBreakpoints: false,
    siteAt(address) {
      const a = address & 0xffff;
      const rom = HT1080Z_ROM_PAGES.find((page) => a >= page.start && a < page.start + page.size);
      if (rom) return { kind: "rom", partition: rom.partition, offset: a - rom.start };
      if (a < 0x4000 || a > ramEnd) return undefined;
      return { kind: "bank", bank: a >> 14, offset: a & 0x3fff };
    },
    addressesOf: ramAddress,
    partitionOf: () => undefined,
    candidateAddresses: ramAddress,
    defaultOffsetIndex: (bank) => (bank & 0x03) as 0 | 1 | 2 | 3,
    romBase: (partition) => HT1080Z_ROM_PAGES.find((page) => page.partition === partition)?.start
  };
}

// ------------------------------------------------------------------------------------------------
// The Videoton TVC: 16K partitions, each 8K slot reporting its own (EXT's halves are one partition)

/**
 * The TVC's ROM chips as the ROM annotations name them: the partition each is reported as, the machine
 * partition and 8K half it sits in, and the address BASIC runs it at (page 3, where it pages SYS and
 * EXT). SYS's low half keeps SYS's partition number; its high half takes one no machine partition has.
 * At a reset page 0 shows SYS, so the low chip also runs at $0000 for a while: an address picks the chip
 * by its bit 13, whichever page shows it.
 */
export const TVC_ROM_PAGES = [
  { partition: -1, machinePartition: -1, high: false, start: 0xc000, size: 0x2000 },
  { partition: -9, machinePartition: -1, high: true, start: 0xe000, size: 0x2000 },
  { partition: -3, machinePartition: -3, high: true, start: 0xe000, size: 0x2000 }
] as const;

/** The TVC partition SYS's high chip is reported as (no machine partition uses it). */
export const TVC_ROM_PAGE_SYS_HIGH = -9;

/** The TVC bank space: U0-U3 and one video bank (the 64K), or four (the 64K+) */
export function tvcBankSpace(plus: boolean): BankSpace {
  const ramBanks = plus ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4];
  return {
    id: "tvc",
    bankSize: BANK_SIZE,
    maxBank: 7,
    ramBanks,
    extendedSet: false,
    bankBreakpoints: true,
    siteAt(address, slots) {
      const partition = slotPartition(slots, address);
      if (partition === undefined) return undefined;
      const offset = address & 0x3fff;
      if (partition >= 0) return { kind: "bank", bank: partition, offset };
      const high = (address & 0x2000) !== 0;
      const chip = TVC_ROM_PAGES.find((page) => page.machinePartition === partition && page.high === high);
      if (chip) return { kind: "rom", partition: chip.partition, offset: address & 0x1fff };
      // --- EXT's low half is the card window: with no card there, nothing to annotate
      if (TVC_ROM_PAGES.some((page) => page.machinePartition === partition)) return undefined;
      return { kind: "rom", partition, offset };
    },
    addressesOf(site, slots) {
      const result: number[] = [];
      for (let slot16 = 0; slot16 < 4; slot16++) {
        if (slots?.[slot16 * 2] === site.bank) result.push(slot16 * 0x4000 + site.offset);
      }
      return result;
    },
    partitionOf: (site) => site.bank,
    candidateAddresses: (site) => [0, 1, 2, 3].map((slot16) => slot16 * 0x4000 + site.offset),
    // --- U0-U3 where BASIC pages them (U0 at $0000 ... U3 at $C000); a video bank at $8000
    defaultOffsetIndex: (bank) => (bank < 4 ? bank : 2) as 0 | 1 | 2 | 3,
    romBase: (partition) => TVC_ROM_PAGES.find((page) => page.partition === partition)?.start
  };
}

// ------------------------------------------------------------------------------------------------
// The Enterprise 64/128: 256 segments, any of them in any 16K page

/**
 * The segments that hold ROM (EXOS, the cartridge, Klive's FILE: ROM, EXDOS). They are positive
 * partitions, as DAVE numbers them, so the ROM annotations ask `isRomPartition` instead of the sign.
 */
export const EP_ROM_SEGMENTS: readonly number[] = [0x00, 0x01, 0x04, 0x10, 0x20, 0x21];

/** The Enterprise bank space: the 128's RAM is F8h-FFh, the 64's FCh-FFh */
export function epBankSpace(is128: boolean): BankSpace {
  const ramBanks = is128 ? [0xf8, 0xf9, 0xfa, 0xfb, 0xfc, 0xfd, 0xfe, 0xff] : [0xfc, 0xfd, 0xfe, 0xff];
  return {
    id: "ep",
    bankSize: BANK_SIZE,
    maxBank: 0xff,
    ramBanks,
    extendedSet: false,
    bankBreakpoints: true,
    siteAt(address, slots) {
      const partition = slotPartition(slots, address);
      if (partition === undefined) return undefined;
      const offset = address & 0x3fff;
      if (EP_ROM_SEGMENTS.includes(partition)) return { kind: "rom", partition, offset };
      return { kind: "bank", bank: partition, offset };
    },
    addressesOf(site, slots) {
      const result: number[] = [];
      for (let slot16 = 0; slot16 < 4; slot16++) {
        if (slots?.[slot16 * 2] === site.bank) result.push(slot16 * 0x4000 + site.offset);
      }
      return result;
    },
    partitionOf: (site) => site.bank,
    candidateAddresses: (site) => [0, 1, 2, 3].map((slot16) => slot16 * 0x4000 + site.offset),
    // --- EXOS's system segment (FFh) at $8000, where its variables sit at BFxxh; any other segment at $C000
    defaultOffsetIndex: (bank) => (bank === 0xff ? 2 : 3),
    // --- A ROM segment is listed where EXOS runs it: page 3 (`romKindOrigin`'s "ep-exos" and "ep-ext")
    romBase: (partition) => (EP_ROM_SEGMENTS.includes(partition) ? 0xc000 : undefined),
    isRomPartition: (partition) => EP_ROM_SEGMENTS.includes(partition)
  };
}

// ------------------------------------------------------------------------------------------------
// The Commodore 64: its BASIC and KERNAL ROMs (RAM annotations are not offered)

/** The C64's ROM partitions and where each is listed: BASIC at $A000, the KERNAL at $E000 */
const C64_ROM_BASES: Readonly<Record<number, number>> = {
  [C64_PARTITION_BASIC]: 0xa000,
  [C64_PARTITION_KERNAL]: 0xe000
};

/**
 * The C64 bank space. A slot names BASIC or the KERNAL only while the PLA maps that chip there (the
 * machine's `getPartition`); every other address (RAM, I/O, the character ROM, a cartridge) has no site.
 */
export const c64BankSpace: BankSpace = {
  id: "c64",
  bankSize: BANK_SIZE,
  maxBank: 0,
  ramBanks: [],
  extendedSet: false,
  bankBreakpoints: false,
  siteAt(address, slots) {
    const partition = slotPartition(slots, address);
    const base = partition === undefined ? undefined : C64_ROM_BASES[partition];
    if (base === undefined || (address & 0xffff) < base || (address & 0xffff) >= base + 0x2000) return undefined;
    return { kind: "rom", partition: partition!, offset: (address & 0xffff) - base };
  },
  addressesOf: () => [],
  partitionOf: () => undefined,
  candidateAddresses: () => [],
  defaultOffsetIndex: () => 0,
  romBase: (partition) => C64_ROM_BASES[partition],
  isRomPartition: (partition) => C64_ROM_BASES[partition] !== undefined
};

/**
 * Drive 8's address space (a Commodore machine's second CPU, `drive8`): its DOS ROM at $C000-$FFFF is one 16K ROM page
 * (partition -1, counted from $C000), always mapped; its RAM, VIAs and open bus have no site. It shares its machine's
 * `id`: it has no banks, so no sidecar is ever written in it, and only the Disassembly view's drive listing uses it.
 */
function drive8BankSpace(id: AnnotationMachine): BankSpace {
  return {
    id,
    bankSize: BANK_SIZE,
    maxBank: 0,
    ramBanks: [],
    extendedSet: false,
    bankBreakpoints: false,
    siteAt(address) {
      const a = address & 0xffff;
      return a >= DRIVE1541_DOS_BASE
        ? { kind: "rom", partition: DRIVE1541_DOS_PARTITION, offset: a - DRIVE1541_DOS_BASE }
        : undefined;
    },
    addressesOf: () => [],
    partitionOf: () => undefined,
    candidateAddresses: () => [],
    defaultOffsetIndex: () => 0,
    romBase: (partition) => (partition === DRIVE1541_DOS_PARTITION ? DRIVE1541_DOS_BASE : undefined),
    isRomPartition: (partition) => partition === DRIVE1541_DOS_PARTITION
  };
}

/** Drive 8 of the C64 and of the VIC-20, which has no annotations of its own (`dev/plans/commodore/VIC20.md`, D-9.9) */
export const c64Drive8BankSpace = drive8BankSpace("c64");

// ------------------------------------------------------------------------------------------------
// The SAM Coupé: 16K pages, internal 0-31, ROM0/ROM1 40h/41h, external from 80h

/** The SAM's ROM partitions (`samMachineInfo.ts`): ROM0 at $0000, ROM1 at $C000 */
export const SAM_ROM0_PARTITION = 0x40;
export const SAM_ROM1_PARTITION = 0x41;
/** The SAM's first external page partition and the last partition a sidecar may name */
const SAM_EXT_PARTITION = 0x80;
const SAM_MAX_PARTITION = SAM_EXT_PARTITION + 63;

const isSamRom = (partition: number) => partition === SAM_ROM0_PARTITION || partition === SAM_ROM1_PARTITION;

/** The SAM bank space: the 512K's RAM is pages 0-31, the 256K's 0-15 */
export function samBankSpace(ramPages: 16 | 32): BankSpace {
  return {
    id: "sam",
    bankSize: BANK_SIZE,
    maxBank: SAM_MAX_PARTITION,
    ramBanks: Array.from({ length: ramPages }, (_, i) => i),
    extendedSet: false,
    bankBreakpoints: true,
    siteAt(address, slots) {
      const partition = slotPartition(slots, address);
      if (partition === undefined || partition < 0) return undefined;
      const offset = address & 0x3fff;
      if (isSamRom(partition)) return { kind: "rom", partition, offset };
      return { kind: "bank", bank: partition, offset };
    },
    addressesOf(site, slots) {
      const result: number[] = [];
      for (let section = 0; section < 4; section++) {
        if (slots?.[section * 2] === site.bank) result.push(section * 0x4000 + site.offset);
      }
      return result;
    },
    partitionOf: (site) => site.bank,
    candidateAddresses: (site) => [0, 1, 2, 3].map((section) => section * 0x4000 + site.offset),
    // --- Where a program runs them (`common/samcoupe/codePlacement.ts`): page 0 at $4000, page 1 at
    // --- $8000, page 2 at $C000; any other page at $8000, where HMPR pages it
    defaultOffsetIndex: (bank) => (bank === 0 ? 1 : bank === 2 ? 3 : 2),
    romBase: (partition) => (partition === SAM_ROM1_PARTITION ? 0xc000 : partition === SAM_ROM0_PARTITION ? 0x0000 : undefined),
    isRomPartition: isSamRom
  };
}

// ------------------------------------------------------------------------------------------------
// The Cambridge Z88: 256 banks, any of them in any segment

/** The banks of slot 0, which holds the ROM (OZ): $00-$1F. */
export const Z88_ROM_BANK_COUNT = 0x20;

/** The first bank of the internal RAM (slot 0's RAM half). */
export const Z88_FIRST_RAM_BANK = 0x20;

/** The internal RAM's size in bytes for an `MC_Z88_INTRAM` mask (`z88InternalRamSizeInBytes`'s rule). */
function z88InternalRamBytes(mask: unknown): number {
  switch (mask) {
    case 0x00:
      return 0;
    case 0x01:
      return 0x8000;
    case 0x03:
      return 0x10000;
    case 0x07:
      return 0x20000;
    case 0x0f:
      return 0x40000;
    default:
      return 0x80000;
  }
}

/**
 * The bank and offset behind each 8K page, by the core's own rule (`z88SetMemoryPageInfo` in
 * `z88-memory.c`): page 0 is the lower half of bank $00 (or $20), page 1 the half of `SR0 & $FE`
 * that bit 0 of SR0 picks, and pages 2-7 are the halves of the bank their segment shows.
 */
function z88PageSite(slots: SlotPaging, page: number): BankSite | undefined {
  const bank = slots?.[page];
  if (bank === undefined) return undefined;
  if (page === 0) return { bank, offset: 0 };
  if (page === 1) return { bank: bank & 0xfe, offset: (bank & 0x01) * 0x2000 };
  return { bank, offset: (page & 1) * 0x2000 };
}

/** The Z88 bank space, with `ramBytes` of internal RAM from bank $20 */
export function z88BankSpace(ramBytes: number): BankSpace {
  const ramBanks = Array.from({ length: Math.max(0, ramBytes >> 14) }, (_, i) => Z88_FIRST_RAM_BANK + i);
  const isRom = (bank: number) => bank >= 0 && bank < Z88_ROM_BANK_COUNT;
  return {
    id: "z88",
    bankSize: BANK_SIZE,
    maxBank: 0xff,
    ramBanks,
    extendedSet: false,
    bankBreakpoints: true,
    siteAt(address, slots) {
      const page = (address >> 13) & 0x07;
      const site = z88PageSite(slots, page);
      if (!site) return undefined;
      const offset = site.offset + (address & 0x1fff);
      return isRom(site.bank)
        ? { kind: "rom", partition: site.bank, offset }
        : { kind: "bank", bank: site.bank, offset };
    },
    addressesOf(site, slots) {
      const result: number[] = [];
      for (let page = 0; page < 8; page++) {
        const shown = z88PageSite(slots, page);
        if (!shown || shown.bank !== site.bank) continue;
        if (site.offset >= shown.offset && site.offset < shown.offset + 0x2000) {
          result.push(page * 0x2000 + site.offset - shown.offset);
        }
      }
      return result;
    },
    partitionOf: (site) => site.bank,
    // --- Segment 0's two halves, then segments 1-3
    candidateAddresses: (site) => [
      ...(site.offset < 0x2000 ? [site.offset] : []),
      0x2000 + (site.offset & 0x1fff),
      0x4000 + site.offset,
      0x8000 + site.offset,
      0xc000 + site.offset
    ],
    // --- OZ runs most of its code (and applications) in segment 3
    defaultOffsetIndex: () => 3,
    isRomPartition: isRom
  };
}

// ------------------------------------------------------------------------------------------------
// Choosing one

/** The ZX80/ZX81 model a machine configuration describes (`resolveZx8081Hardware`'s rule). */
export function zx8081MemoryModelOf(
  machineId: string,
  config: Record<string, any> | undefined
): Zx8081MemoryModel {
  const isZx81 = machineId === MI_ZX81;
  const mem = Number(config?.[MC_MEM_SIZE] ?? 16);
  return {
    ramKb: mem >= 64 && isZx81 ? 64 : mem >= 16 ? 16 : 1,
    rom8k: isZx81 || config?.[MC_ZX80_ROM8K] === true
  };
}

/**
 * The bank space of a machine, or `undefined` for one whose memory cannot be annotated.
 * **The only place a machine id is checked** for annotation arithmetic.
 *
 * @param config the machine's model configuration; only the ZX80/ZX81 need it
 */
export function bankSpaceFor(
  machineId: string | undefined,
  config?: Record<string, any>
): BankSpace | undefined {
  switch (machineId) {
    case MI_ZXNEXT:
      return nextBankSpace;
    case MI_SPECTRUM_48:
      return sp48BankSpace;
    case MI_SPECTRUM_128:
      return sp128BankSpace;
    case MI_SPECTRUM_3E:
      return plus3BankSpace;
    case MI_SCORPION:
      return scorpionBankSpace;
    case MI_TIMEX:
      return timexBankSpace;
    case MI_ZX81:
    case MI_ZX80:
      return zx8081BankSpace(machineId, zx8081MemoryModelOf(machineId, config));
    case MI_HT1080Z:
      return ht1080zBankSpace(Number(config?.[MC_MEM_SIZE] ?? 16) >= 48 ? 48 : 16);
    case MI_TVC:
      return tvcBankSpace(config?.[MC_TVC_MODEL] === "64p");
    case MI_ENTERPRISE:
      return epBankSpace(config?.[MC_EP_MODEL] !== "64");
    case MI_SAM_COUPE:
      return samBankSpace(config?.[MC_SAM_MODEL] === "256" ? 16 : 32);
    case MI_Z88:
      return z88BankSpace(z88InternalRamBytes(config?.[MC_Z88_INTRAM]));
    case MI_C64:
      return c64BankSpace;
    default:
      return undefined;
  }
}

/**
 * The bank space of another CPU's address space (`CpuDescriptor.addressSpace`), or `undefined` when its memory
 * cannot be annotated. The machine's own (`cpu`) is `bankSpaceFor`'s; a Commodore machine's drive 8 has the only other one.
 */
export function bankSpaceForAddressSpace(
  machineId: string | undefined,
  addressSpace: string | undefined
): BankSpace | undefined {
  return CBM_MACHINE_IDS.includes(machineId ?? "") && addressSpace === CBM_DRIVE8_ADDRESS_SPACE ? c64Drive8BankSpace : undefined;
}

/** The bank space a sidecar's `machine` names, for the machines whose space needs no configuration. */
export function bankSpaceForAnnotationMachine(machine: AnnotationMachine): BankSpace | undefined {
  switch (machine) {
    case "next":
      return nextBankSpace;
    case "sp48":
      return sp48BankSpace;
    case "sp128":
      return sp128BankSpace;
    case "plus3":
      return plus3BankSpace;
    case "scorpion":
      return scorpionBankSpace;
    case "timex":
      return timexBankSpace;
    case "zx81":
      return zx8081BankSpace("zx81", { ramKb: 16, rom8k: true });
    case "zx80":
      return zx8081BankSpace("zx80", { ramKb: 16, rom8k: false });
    case "ht1080z":
      return ht1080zBankSpace(48);
    case "tvc":
      return tvcBankSpace(true);
    case "ep":
      return epBankSpace(true);
    case "sam":
      return samBankSpace(32);
    case "z88":
      return z88BankSpace(z88InternalRamBytes(undefined));
    case "c64":
      return c64BankSpace;
    default:
      return undefined;
  }
}

/** The `machine` a new sidecar for this machine id is written with. */
export function annotationMachineFor(machineId: string | undefined): AnnotationMachine | undefined {
  return bankSpaceFor(machineId)?.id;
}

/**
 * Whether a sidecar written for `fileMachine` reads correctly on a machine with `current` bank
 * space, and the warning to show when it might not. A 48K file on a 128K is the normal case (A3):
 * banks 5, 2 and 0 mean the same on both, so that pair warns about nothing.
 */
export function annotationMachineWarning(
  fileMachine: AnnotationMachine,
  current: AnnotationMachine | undefined
): string | undefined {
  if (!current || fileMachine === current) return undefined;
  const spectrum48Like = new Set<AnnotationMachine>(["sp48", "timex"]);
  const spectrumBanked = new Set<AnnotationMachine>(["sp48", "timex", "sp128", "plus3", "scorpion"]);
  if (spectrum48Like.has(fileMachine) && spectrumBanked.has(current)) return undefined;
  return t("media.annotations.machineMismatch", { file: fileMachine, current });
}
