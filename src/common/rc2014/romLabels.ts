import type { MessageKey } from "@common/i18n/keys.generated";
import { romCrc32 } from "@common/roms/romIdentity";

/*
 * The kits' factory ROM chips are named by what their eight 8K banks hold, a character for each, bank 0 first: `R0000009` has
 * BASIC in bank 0 and the Small Computer Monitor in bank 7 (`dev/research/rc2014/README.md` §11). The image files of the
 * RC2014's repository have the same names. The Mini II's chip has no such label and is known by its content.
 */

/** Software in a chip, and the jumpers that choose it: the first 8K bank of the window, and its 8K pages */
export type Rc2014RomEntry = { bank: number; pages: number; name: MessageKey };

const BANK_NAMES: Record<string, MessageKey> = {
  "0": "emu.rc2014.bank.empty",
  R: "emu.rc2014.bank.basic32Acia",
  K: "emu.rc2014.bank.basic56Acia",
  "1": "emu.rc2014.bank.cpmAcia",
  "2": "emu.rc2014.bank.basic32Sio",
  "4": "emu.rc2014.bank.basic56Sio",
  "6": "emu.rc2014.bank.cpmSio",
  "8": "emu.rc2014.bank.monitorBasic",
  "9": "emu.rc2014.bank.monitor"
};

/** What each bank of a factory image holds, from its file's name; undefined for any other file */
export function rc2014FactoryBanks(file: string): MessageKey[] | undefined {
  const label = /(?:^|[\\/])([0RK124689]{8})\.(?:bin|rom|hex)$/i.exec(file)?.[1].toUpperCase();
  return label && Array.from(label, (c) => BANK_NAMES[c]);
}

/** The Mini II's 128K chip, `Mini II v1.2.HEX` (RP §4's table) */
const MINI2_CHIP = { size: 0x20000, crc32: "5ece3f85" };
const MINI2_ENTRIES: Rc2014RomEntry[] = [
  { bank: 0, pages: 1, name: "emu.rc2014.bank.basicStevens" },
  { bank: 2, pages: 1, name: "emu.rc2014.bank.basicGreen" },
  { bank: 6, pages: 1, name: "emu.rc2014.bank.monitor" },
  { bank: 8, pages: 1, name: "emu.rc2014.bank.camelForth" },
  { bank: 12, pages: 1, name: "emu.rc2014.bank.basicSearle" },
  { bank: 14, pages: 1, name: "emu.rc2014.bank.monitor" },
  { bank: 4, pages: 2, name: "emu.rc2014.bank.cpmAcia" },
  { bank: 6, pages: 2, name: "emu.rc2014.bank.monitorBasic" }
];

/**
 * What a known chip holds, in the order the kit's documents list it; undefined for any other file
 * @param image The chip's content (`readRc2014RomFile`)
 */
export function rc2014RomEntries(file: string, image: Uint8Array | undefined): Rc2014RomEntry[] | undefined {
  const banks = rc2014FactoryBanks(file);
  if (banks) {
    const entries: Rc2014RomEntry[] = [];
    for (let bank = 0; bank < banks.length; bank++) {
      // --- "88" is one program of 16K
      const pages = banks[bank] === BANK_NAMES["8"] && banks[bank + 1] === BANK_NAMES["8"] ? 2 : 1;
      entries.push({ bank, pages, name: banks[bank] });
      bank += pages - 1;
    }
    return entries;
  }
  return image?.length === MINI2_CHIP.size && romCrc32(image) === MINI2_CHIP.crc32 ? MINI2_ENTRIES : undefined;
}
