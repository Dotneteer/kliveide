import type { MachineConfigSet } from "@common/machines/info-types";
import type { Rc2014RomEntry } from "@common/rc2014/romLabels";
import type { Rc2014Profile } from "./rc2014Profiles";

import { MC_RC2014_ROM_BANK, MC_RC2014_ROM_PAGE } from "@common/machines/constants";
import { isIntelHexProblem, readIntelHex } from "@common/utils/intelHex";

const WINDOW = 0x2000;
/** The Zed's 39SF040 */
const LARGEST_CHIP = 0x80000;

/** What is in the ROM socket (`MC_RC2014_ROM`): the shipped monitor, or the user's file */
export type Rc2014RomChoice = "scm" | "file";

export function rc2014RomChoiceOf(value: unknown): Rc2014RomChoice {
  return value === "file" ? "file" : "scm";
}

/** The chip's bytes from a ROM file: raw, or Intel HEX (`.hex`), whose gaps are FFh. Undefined when the HEX is damaged */
export function readRc2014RomFile(name: string, bytes: Uint8Array): Uint8Array | undefined {
  if (!name.toLowerCase().endsWith(".hex")) return bytes;
  const image = readIntelHex(new TextDecoder("latin1").decode(bytes), LARGEST_CHIP);
  if (isIntelHexProblem(image)) return undefined;
  const last = image.segments[image.segments.length - 1];
  const rom = new Uint8Array(last.address + last.data.length).fill(0xff);
  for (const { address, data } of image.segments) rom.set(data, address);
  return rom;
}

/** How many 8K banks a chip with an image of this size has */
export function rc2014BankCount(size: number): number {
  let banks = 1;
  while (banks * WINDOW < size) banks *= 2;
  return banks;
}

const MONITOR_NAME = "Small Computer Monitor";

/** Whether the ROM window holds the Small Computer Monitor, any version: it says its name at every RESET */
export function isRc2014Monitor(image: Uint8Array, bank: number, pages = 1): boolean {
  return windowHasText(image, bank, pages, MONITOR_NAME);
}

/** How the software in the ROM window starts CP/M from the card (RP §9): the monitor's `CPM`, or the CP/M monitor's `X` */
export type Rc2014CpmLoader = "monitor" | "console";

export function rc2014CpmLoaderOf(image: Uint8Array, { bank, pages }: Rc2014RomWindow): Rc2014CpmLoader | undefined {
  if (windowHasText(image, bank, pages, "Boot CP/M?")) return "console";
  return isRc2014Monitor(image, bank, pages) && windowHasText(image, bank, pages, "Load CP/M") ? "monitor" : undefined;
}

function windowHasText(image: Uint8Array, bank: number, pages: number, text: string): boolean {
  const chip = image.subarray((bank % rc2014BankCount(image.length)) * WINDOW).subarray(0, pages * WINDOW);
  const first = text.charCodeAt(0);
  for (let at = chip.indexOf(first); at >= 0; at = chip.indexOf(first, at + 1)) {
    if (String.fromCharCode(...chip.subarray(at, at + text.length)) === text) return true;
  }
  return false;
}

/** Whether a file can be a chip in this socket */
export function isRc2014RomSize(size: number, socketSize: number): boolean {
  return size > 0 && size <= socketSize;
}

/**
 * The ROM socket's content with an image in it: the image is burnt into the smallest chip that holds it, from 8K up, whose
 * rest reads FFh, as an erased EPROM does. A chip smaller than the socket allows does not look at the upper address
 * lines, so it answers in every bank the jumpers choose.
 */
export function fillRc2014Socket(image: Uint8Array, socketSize: number): Uint8Array {
  const chipSize = rc2014BankCount(image.length) * WINDOW;
  const chip = new Uint8Array(chipSize).fill(0xff);
  chip.set(image);
  const socket = new Uint8Array(socketSize);
  for (let at = 0; at < socketSize; at += chipSize) socket.set(chip, at);
  return socket;
}

/** The ROM window: the first 8K bank of the chip in it, and its 8K pages */
export type Rc2014RomWindow = { bank: number; pages: number };

/**
 * The jumpers of a configuration. Without a page size of its own (`MC_RC2014_ROM_PAGE`, in K) the window is as large as the
 * software of a known chip needs, else 8K. A window starts at a multiple of its size
 */
export function rc2014RomWindowOf(
  config: MachineConfigSet | undefined,
  profile: Rc2014Profile,
  entries: readonly Rc2014RomEntry[] | undefined
): Rc2014RomWindow {
  if (!profile.romJumpers) return { bank: 0, pages: profile.maxRomPages };
  const bank = Math.max(0, Math.trunc(Number(config?.[MC_RC2014_ROM_BANK]) || 0)) & (profile.romSocketSize / WINDOW - 1);
  const chosen = Number(config?.[MC_RC2014_ROM_PAGE]) / 8;
  const wanted = [1, 2, 4].includes(chosen)
    ? chosen
    : (entries?.find((e) => e.bank <= bank && bank < e.bank + e.pages)?.pages ?? 1);
  const pages = Math.min(wanted, profile.maxRomPages);
  return { bank: bank & ~(pages - 1), pages };
}
