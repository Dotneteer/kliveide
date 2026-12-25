import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { MC_RC2014_ROM, MC_RC2014_ROM_FILE } from "@common/machines/constants";
import { createRc2014Session, memoryCard, REPO_ROOT, type Rc2014SessionOptions, type Rc2014TestSession } from "./session";

/*
 * The kits' own software, which is not Klive's to ship: `npm run rc2014-roms:fetch` gets it into `.local/rc2014/`, and
 * without it the tests that need it skip.
 */

const LOCAL = join(REPO_ROOT, ".local/rc2014");
export const hasRc2014Roms = existsSync(join(LOCAL, "roms"));
export const hasRc2014Cards = hasRc2014Roms && existsSync(join(LOCAL, "cards"));

/** The machine with a factory chip, as the user chooses it: the file, and the jumpers at a bank */
export function bootFactoryChip(model: string, file: string, bank: number, options: Rc2014SessionOptions = {}): Promise<Rc2014TestSession> {
  return createRc2014Session({
    ...options,
    model,
    rom: "scm",
    bank,
    config: { ...options.config, [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: join(LOCAL, "roms", file) },
    readFile: (path) => readFileSync(path)
  });
}

const ROMWBW = join(LOCAL, "romwbw");
export const hasRomWbw = existsSync(join(ROMWBW, "RCZ80_std.rom")) && existsSync(join(ROMWBW, "hd1k_combo.img"));

/** The Zed Pro, or another Zed (`options.model`), with the ROM of RomWBW's release for these kits */
export function bootRomWbw(card?: Rc2014SessionOptions["card"], options: Rc2014SessionOptions = {}): Promise<Rc2014TestSession> {
  return createRc2014Session({
    model: "zedpro",
    ...options,
    rom: "scm",
    card,
    config: { ...options.config, [MC_RC2014_ROM]: "file", [MC_RC2014_ROM_FILE]: join(ROMWBW, "RCZ80_std.rom") },
    readFile: (path) => readFileSync(path)
  });
}

/** The release's card with all its systems; what a test writes stays in memory */
export function romWbwCard() {
  const image = readFileSync(join(ROMWBW, "hd1k_combo.img"));
  return memoryCard(image.length / 512, image);
}

/** One of the designer's CP/M cards, `cpm-sio.img` or `cpm-acia.img`; what a test writes stays in memory */
export function cpmCard(file: string) {
  const image = readFileSync(join(LOCAL, "cards", file));
  return memoryCard(image.length / 512, image);
}
