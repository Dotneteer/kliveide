/*
 * The TypeScript side of the TEC-1G's GPIO SD card (`wasm/tec1g/cards/card-sd.c`). The card is the shared SPI-mode SD
 * card the Next and the DivMMC use; this is the DivMMC bridge's SD half (`divMmcCoreBridge.ts`) for the 1G's exports.
 * A sector the card asks for stops the core's frame; it becomes a frame command, which the controller answers through
 * the main process's sector API, naming the 1G's own card (`SD_CARD_TEC1G`, the slot **Machine › Cards** fills).
 * Written sectors are kept in the reverse-debugging undo log while a timeline runs (REVERSE_DEBUGGING_PLAN D14).
 */

import type { MessengerBase } from "@common/messaging/MessengerBase";
import { createMainApi } from "@common/messaging/MainApi";
import { SD_CARD_TEC1G } from "@common/structs/project-const";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { revertSdWrites, type SdRevertResult, type SdUndoEntry, type SdUndoLog } from "@emu/machines/reverse/SdUndoLog";

export const TEC1G_SD_SECTOR_SIZE = 512;

/** The shared card's host commands (`zx-spectrum-sd.h`) */
const SD_HOST_READ = 1;
const SD_HOST_WRITE = 2;

export type Tec1gSdFrameCommand =
  | { command: "tec1g-sd-info" }
  | { command: "tec1g-sd-read"; sector: number }
  | { command: "tec1g-sd-write"; sector: number; data: Uint8Array };

type CoreFunctions = Record<string, (...args: number[]) => number>;

/** What the bridge needs from the machine */
export interface Tec1gSdHost {
  getSdRuntime(): { exports: { memory: WebAssembly.Memory } } | undefined;
  /** Is the card fitted (Machine › Cards)? */
  sdFitted(): boolean;
  invalidateCheckpoints?(): void;
}

export class Tec1gSdSupport {
  private frameCommand: Tec1gSdFrameCommand | undefined;
  private undoLog?: SdUndoLog;

  constructor(private readonly host: Tec1gSdHost) {}

  private call(name: string, ...args: number[]): number {
    const fn = (this.host.getSdRuntime()?.exports as unknown as CoreFunctions | undefined)?.[`tec1g${name}`];
    return typeof fn === "function" ? ((fn(...args) as number) ?? 0) : 0;
  }

  /** Tells the card its size; 0 is an empty slot, which never answers */
  setCardSectors(totalSectors: number): void {
    this.call("SetSdCardInfo", totalSectors >>> 0);
  }

  /** At power-on: the image's size from the main process, or an empty slot */
  async loadCardInfo(messenger: MessengerBase | undefined): Promise<void> {
    if (!this.host.sdFitted()) return;
    if (!messenger) {
      this.setCardSectors(0);
      return;
    }
    try {
      const info = await createMainApi(messenger).getSdCardInfo(SD_CARD_TEC1G);
      this.setCardSectors(info.totalSectors);
    } catch {
      this.setCardSectors(0);
    }
  }

  /**
   * After a power-on from the controller (a start, a hard reset): the card's size is asked for again before the CPU
   * runs, since MON3 looks for the card at once and the image may have been swapped while the machine was stopped
   */
  requestCardInfo(): void {
    if (this.host.sdFitted()) this.frameCommand = { command: "tec1g-sd-info" };
  }

  /** Is the size request still open (the machine runs no instruction until it is answered)? */
  get infoPending(): boolean {
    return this.frameCommand?.command === "tec1g-sd-info";
  }

  answerInfo(totalSectors: number): void {
    this.setCardSectors(totalSectors);
    if (this.infoPending) this.frameCommand = undefined;
  }

  getFrameCommand(): Tec1gSdFrameCommand | undefined {
    return this.frameCommand;
  }

  setFrameCommand(command: unknown): void {
    this.frameCommand = (command ?? undefined) as Tec1gSdFrameCommand | undefined;
  }

  /** Is the core waiting for a sector? */
  get hostWaiting(): boolean {
    return this.host.sdFitted() && this.call("GetSdHostCommand") !== 0;
  }

  /** After the core ran: the request it stopped for, as the frame command (one a replay answered goes) */
  syncFrameCommand(): Tec1gSdFrameCommand | undefined {
    if (this.infoPending) return this.frameCommand;
    const hostCommand = this.host.sdFitted() ? this.call("GetSdHostCommand") : 0;
    if (hostCommand === 0) {
      this.frameCommand = undefined;
      return undefined;
    }
    if (this.frameCommand) return this.frameCommand;
    const sector = this.call("GetSdHostSector") >>> 0;
    if (hostCommand === SD_HOST_READ) {
      this.frameCommand = { command: "tec1g-sd-read", sector };
    } else if (hostCommand === SD_HOST_WRITE) {
      const runtime = this.host.getSdRuntime();
      const ptr = this.call("GetSdWriteBufferPtr");
      const length = this.call("GetSdWriteBufferLength");
      this.frameCommand = {
        command: "tec1g-sd-write",
        sector,
        data: new Uint8Array(runtime!.exports.memory.buffer).slice(ptr, ptr + length)
      };
    }
    return this.frameCommand;
  }

  handles(command: unknown): command is Tec1gSdFrameCommand {
    const name = (command as { command?: string } | undefined)?.command;
    return name === "tec1g-sd-info" || name === "tec1g-sd-read" || name === "tec1g-sd-write";
  }

  /** Answers the core's request through the main process */
  async processFrameCommand(messenger: MessengerBase): Promise<void> {
    const command = this.frameCommand;
    if (!command) return;
    const api = createMainApi(messenger);
    if (command.command === "tec1g-sd-info") {
      let sectors = 0;
      try {
        sectors = (await api.getSdCardInfo(SD_CARD_TEC1G)).totalSectors;
      } catch {
        sectors = 0;
      }
      this.answerInfo(sectors);
    } else if (command.command === "tec1g-sd-read") {
      try {
        const data = await api.readSdCardSector(command.sector, SD_CARD_TEC1G);
        this.answerRead(data instanceof Uint8Array ? data : new Uint8Array(data));
      } catch (err) {
        console.log("TEC-1G SD card sector read error", err);
        this.answerRead(undefined);
      }
    } else {
      // --- The card is a host file: once written, no checkpoint taken before matches it
      this.host.invalidateCheckpoints?.();
      let success = false;
      try {
        if (this.undoLog) {
          let before: Uint8Array | undefined;
          try {
            const old = await api.readSdCardSector(command.sector, SD_CARD_TEC1G);
            before = old instanceof Uint8Array ? old : new Uint8Array(old);
          } catch {
            before = undefined;
          }
          this.undoLog.record(0, command.sector, before);
        }
        const result = await api.writeSdCardSector(command.sector, command.data, SD_CARD_TEC1G);
        success = !!result?.persistenceConfirmed;
      } catch (err) {
        console.log("TEC-1G SD card sector write error", err);
      }
      this.answerWrite(success);
    }
    this.frameCommand = undefined;
  }

  /** The sector's data (journaled into the core) and the response; undefined answers an error token */
  answerRead(data: Uint8Array | undefined): void {
    const runtime = this.host.getSdRuntime();
    if (!runtime) return;
    const ptr = this.call("GetSdWriteBufferPtr");
    const view = new Uint8Array(runtime.exports.memory.buffer);
    const bytes = data ? data.slice(0, TEC1G_SD_SECTOR_SIZE) : Uint8Array.from([0x0d, 0xff, 0xff]);
    writeCoreBytes(runtime, view, bytes, ptr);
    this.call("SetSdReadResponse", ptr, bytes.length);
    this.call("ClearSdHostCommand");
    this.frameCommand = undefined;
  }

  answerWrite(success: boolean): void {
    this.call("SetSdWriteResponse", success ? 1 : 0);
    this.call("ClearSdHostCommand");
    this.frameCommand = undefined;
  }

  attachSdUndoLog(log: SdUndoLog | undefined): void {
    this.undoLog = log;
  }

  async revertSdWrites(entries: readonly SdUndoEntry[], messenger: MessengerBase): Promise<SdRevertResult> {
    if (entries.length === 0) return { reverted: 0, failed: [] };
    this.host.invalidateCheckpoints?.();
    const api = createMainApi(messenger);
    return revertSdWrites(entries, {
      writeSector: async (_card, sector, data) => !!(await api.writeSdCardSector(sector, data, SD_CARD_TEC1G))?.success
    });
  }
}
