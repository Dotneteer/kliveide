import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";

import {
  CART_BANK_SIZE,
  CART_ROMH_BANKS,
  CRT_EASYFLASH,
  isCrtProblem,
  placeCartridge,
  type CartBankChanges,
  type CrtImage
} from "../CrtFile";

/*
 * The C64's expansion port between the media store and the core (`c64-cart.c`; `dev/plans/commodore/IDE_INTEGRATION.md`
 * D-7.17, D-7.19), as `CbmDisks` is for drive 8. A cartridge arrives as a `CrtImage`, its chips laid out as the core
 * reads them. The host power-cycles the machine around the change, so the cartridge boots with it.
 *
 * Write-back: the program can write an EasyFlash. The written 8K banks are published once the flash has stood still
 * for `QUIET_FRAMES`, or when the machine pauses or stops. The emulator window puts them into the media store's image
 * (the next power-on inserts that) and the main process into the `.crt` file.
 */

export type C64CartExports = {
  memory: WebAssembly.Memory;
  c64CartRomLPtr: () => number;
  c64CartRomHPtr: () => number;
  c64CartGetRomLBanks: () => number;
  c64CartGetRomHBanks: () => number;
  c64CartInsert: (type: number, exrom: number, game: number, banks: number) => void;
  c64CartRemove: () => void;
  c64CartGetType: () => number;
  c64CartIsDirty: (index: number) => number;
  c64CartGetWrites: () => number;
  c64CartClearDirty: () => void;
};

/** Half a second: a program that saves writes its bytes milliseconds apart; an erase in between takes a second */
const QUIET_FRAMES = 25;

export class C64CartPort {
  /** The EasyFlash image in the port whose file takes the writes */
  private image?: CrtImage;
  /** The core's write count at the last look, and the frames since it changed */
  private writes = 0;
  private quiet = 0;

  /**
   * @param core Gives the core's exports at each call: a reverse-debugging timeline replaces them with its journaling
   * wrapper
   * @param runtime The core runtime, whose journal records the uploaded banks (`coreMemoryWrites.ts`)
   */
  constructor(
    private readonly core: () => C64CartExports,
    private readonly runtime: object
  ) {}

  /** Puts a cartridge into the port, or empties it */
  insert(value: unknown): void {
    const core = this.core();
    const image = value as CrtImage | undefined;
    const placed =
      image && Array.isArray(image.chips)
        ? placeCartridge(image, core.c64CartGetRomLBanks(), core.c64CartGetRomHBanks())
        : undefined;
    this.image = undefined;
    if (!placed || isCrtProblem(placed)) {
      core.c64CartRemove();
      return;
    }
    const memory = new Uint8Array(core.memory.buffer);
    writeCoreBytes(this.runtime, memory, placed.romL, core.c64CartRomLPtr());
    writeCoreBytes(this.runtime, memory, placed.romH, core.c64CartRomHPtr());
    core.c64CartInsert(placed.coreType, placed.exrom, placed.game, placed.banks);
    if (image!.hardwareType === CRT_EASYFLASH) this.image = image;
    this.writes = core.c64CartGetWrites();
    this.quiet = 0;
  }

  /** The core's memory came from a Klive state, its cartridge too: no file takes that cartridge's writes (D11) */
  afterStateLoad(): void {
    this.image = undefined;
  }

  /**
   * The written banks, when they should be written back
   * @param force Do not wait for the program to finish (a pause, a stop, the cartridge leaving)
   */
  publish(force: boolean): CartBankChanges | undefined {
    if (!this.image) return undefined;
    const core = this.core();
    const writes = core.c64CartGetWrites();
    if (writes !== this.writes) {
      this.writes = writes;
      this.quiet = 0;
    } else if (this.quiet <= QUIET_FRAMES) {
      // --- One past the limit, so a quiet flash is looked at once
      this.quiet++;
    }
    if (!force && this.quiet !== QUIET_FRAMES) return undefined;
    const changes = this.banks((index) => core.c64CartIsDirty(index) !== 0);
    if (!changes) return undefined;
    core.c64CartClearDirty();
    return changes;
  }

  /** After a reverse-debugging fork: every bank the file may hold otherwise goes to the write-back (D13) */
  republish(): CartBankChanges | undefined {
    if (!this.image) return undefined;
    const placed = placeCartridge(this.image, CART_ROMH_BANKS, CART_ROMH_BANKS);
    if (isCrtProblem(placed)) return undefined;
    const changes = this.banks((index, data) => {
      const rom = index >= CART_ROMH_BANKS ? placed.romH : placed.romL;
      const from = (index % CART_ROMH_BANKS) * CART_BANK_SIZE;
      return data.some((byte, i) => byte !== rom[from + i]);
    });
    this.core().c64CartClearDirty();
    return changes;
  }

  private banks(wanted: (index: number, data: Uint8Array) => boolean): CartBankChanges | undefined {
    const core = this.core();
    const memory = new Uint8Array(core.memory.buffer);
    const changes: CartBankChanges = new Map();
    for (let index = 0; index < 2 * CART_ROMH_BANKS; index++) {
      const from =
        (index >= CART_ROMH_BANKS ? core.c64CartRomHPtr() : core.c64CartRomLPtr()) +
        (index % CART_ROMH_BANKS) * CART_BANK_SIZE;
      const data = memory.subarray(from, from + CART_BANK_SIZE);
      if (wanted(index, data)) changes.set(index, data.slice());
    }
    return changes.size ? changes : undefined;
  }
}
