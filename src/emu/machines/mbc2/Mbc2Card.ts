import type { MessengerBase } from "@common/messaging/MessengerBase";

import { createMainApi } from "@common/messaging/MainApi";
import {
  MBC2_BOOT_FILE_MAX,
  MBC2_PROGRAM_DISK_FILE,
  MBC2_SECTOR_SIZE,
  MBC2_TRACK_SIZE,
  Mbc2CardError
} from "@common/mbc2/cardFiles";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { revertSdWrites, type SdRevertResult, type SdUndoEntry, type SdUndoLog } from "@emu/machines/reverse/SdUndoLog";
import type { Mbc2WasmV2Runtime } from "./wasm/Mbc2WasmV2Loader";

/*
 * The TypeScript side of the Z80-MBC2's SD card (`wasm/mbc2/mbc2-disk.c`; plan §3.3). IOS asks for the card only at an OUT,
 * and what it asks for is needed by a later instruction: the core stops its frame, the request becomes a frame
 * command, and the controller has the answer before the Z80 goes on. Written sectors are kept in the reverse-debugging
 * undo log while a timeline runs.
 */

/** The core's requests (`mbc2-disk.c`) */
export const enum Mbc2CardRequest {
  None = 0,
  Mount = 1,
  Open = 2,
  Read = 3,
  Write = 4,
  Boot = 5
}

export type Mbc2CardCommand = {
  command: "mbc2-card";
  request: Mbc2CardRequest;
  file: number;
  sector: number;
  /** The sector to write */
  data?: Uint8Array;
};

/** The card's files: the main process in the app, memory in the tests */
export interface Mbc2CardStore {
  mount(): Promise<Mbc2CardError> | Mbc2CardError;
  open(file: number): Promise<CardOpened> | CardOpened;
  read(file: number, position: number, length: number): Promise<CardData> | CardData;
  writeSector(file: number, sector: number, data: Uint8Array): Promise<Mbc2CardError> | Mbc2CardError;
}
type CardOpened = { error: Mbc2CardError; size: number };
type CardData = { error: Mbc2CardError; data: Uint8Array };

function mainStoreOf(messenger: MessengerBase): Mbc2CardStore {
  const api = createMainApi(messenger);
  return {
    mount: () => api.mbc2CardMount(),
    open: (file) => api.mbc2CardOpen(file),
    read: (file, position, length) => api.mbc2CardRead(file, position, length),
    writeSector: (file, sector, data) => api.mbc2CardWriteSector(file, sector, data)
  };
}

/** The card with Klive's own disk P: beside its files (Run under CP/M 2.2); without one, that disk does not answer */
export function withProgramDisk<T extends Mbc2CardStore>(store: T, disk: Uint8Array | undefined): Mbc2CardStore {
  const own = (file: number) => file === MBC2_PROGRAM_DISK_FILE;
  const none = { error: Mbc2CardError.DiskError };
  return {
    mount: () => store.mount(),
    open: (file) => {
      if (!own(file)) return store.open(file);
      return disk ? { error: Mbc2CardError.None, size: disk.length } : { ...none, size: 0 };
    },
    read: (file, position, length) => {
      if (!own(file)) return store.read(file, position, length);
      return disk
        ? { error: Mbc2CardError.None, data: disk.slice(position, position + length) }
        : { ...none, data: new Uint8Array(0) };
    },
    writeSector: (file, sector, data) => {
      if (!own(file)) return store.writeSector(file, sector, data);
      const position = sector * MBC2_SECTOR_SIZE;
      if (!disk || position + data.length > disk.length) return Mbc2CardError.DiskError;
      disk.set(data, position);
      return Mbc2CardError.None;
    }
  };
}

function requestedPlace(runtime: Mbc2WasmV2Runtime): { file: number; sector: number } {
  return { file: runtime.core.GetHostFile(), sector: runtime.core.GetHostSector() };
}

export interface Mbc2CardHost {
  getRuntime(): Mbc2WasmV2Runtime | undefined;
}

export class Mbc2Card {
  private command: Mbc2CardCommand | undefined;
  private undoLog?: SdUndoLog;
  /** The track read last: a program reads a track's sectors one after the other */
  private track?: { file: number; track: number; data: Uint8Array };

  /** Run under CP/M 2.2: disk P:, with the program. What the program writes there lasts until the next Run */
  programDisk?: Uint8Array;

  constructor(private readonly host: Mbc2CardHost) {}

  /** The next Run's disk P:, or none */
  setProgramDisk(disk: Uint8Array | undefined): void {
    this.programDisk = disk;
    this.track = undefined;
  }

  // --- The request as the machine's frame command

  /** After the core ran: the request it stopped for, as the frame command (one a replay answered goes) */
  sync(): Mbc2CardCommand | undefined {
    const runtime = this.host.getRuntime();
    const request = runtime ? (runtime.core.GetHostRequest() as Mbc2CardRequest) : Mbc2CardRequest.None;
    if (!runtime || request === Mbc2CardRequest.None) return (this.command = undefined);
    this.command = {
      command: "mbc2-card",
      request,
      ...requestedPlace(runtime),
      data: request === Mbc2CardRequest.Write ? this.sectorBuffer(runtime).slice() : undefined
    };
    return this.command;
  }

  get frameCommand(): Mbc2CardCommand | undefined {
    return this.command;
  }

  set frameCommand(command: Mbc2CardCommand | undefined) {
    this.command = command ?? undefined;
  }

  /** The user put another card in, or took it out: IOS finds no file until it mounts the card again */
  changed(): void {
    this.track = undefined;
    this.host.getRuntime()?.core.CardChanged();
  }

  async process(messenger: MessengerBase): Promise<void> {
    await this.serve(mainStoreOf(messenger));
  }

  /** Answers the core's request from the card's files */
  async serve(store: Mbc2CardStore): Promise<void> {
    const command = this.command;
    if (!command) return;
    try {
      await this.answer(command, withProgramDisk(store, this.programDisk));
    } catch (err) {
      // --- A request the main process did not answer is a card that does not
      console.error("The Z80-MBC2's SD card does not answer", err);
      this.reply(command, Mbc2CardError.DiskError);
    }
  }

  private async answer(command: Mbc2CardCommand, store: Mbc2CardStore): Promise<void> {
    const { request, file, sector, data } = command;
    switch (request) {
      case Mbc2CardRequest.Mount:
        this.track = undefined;
        this.reply(command, await store.mount());
        return;
      case Mbc2CardRequest.Open: {
        const { error, size } = await store.open(file);
        this.reply(command, error, size);
        return;
      }
      case Mbc2CardRequest.Boot: {
        this.track = undefined;
        const opened = await store.open(file);
        if (opened.error !== Mbc2CardError.None) {
          this.reply(command, opened.error);
          return;
        }
        const program = await store.read(file, 0, MBC2_BOOT_FILE_MAX);
        this.reply(command, program.error, program.data.length, program.data);
        return;
      }
      case Mbc2CardRequest.Read: {
        const result = await this.readSector(store, file, sector);
        this.reply(command, result.error, result.data.length, result.data);
        return;
      }
      case Mbc2CardRequest.Write: {
        const before = this.undoLog && (await this.readSector(store, file, sector)).data;
        const error = await this.writeSector(store, file, sector, data!);
        if (before && error === Mbc2CardError.None) {
          this.undoLog?.record(file, sector, before.length === MBC2_SECTOR_SIZE ? before : undefined);
        }
        this.reply(command, error);
        return;
      }
    }
  }

  private async readSector(store: Mbc2CardStore, file: number, sector: number): Promise<CardData> {
    const position = sector * MBC2_SECTOR_SIZE;
    const track = Math.floor(position / MBC2_TRACK_SIZE);
    if (this.track?.file !== file || this.track.track !== track) {
      this.track = undefined;
      const read = await store.read(file, track * MBC2_TRACK_SIZE, MBC2_TRACK_SIZE);
      if (read.error !== Mbc2CardError.None) return read;
      this.track = { file, track, data: read.data };
    }
    const offset = position % MBC2_TRACK_SIZE;
    return { error: Mbc2CardError.None, data: this.track.data.slice(offset, offset + MBC2_SECTOR_SIZE) };
  }

  private async writeSector(store: Mbc2CardStore, file: number, sector: number, data: Uint8Array): Promise<Mbc2CardError> {
    // --- The kept track may hold the old sector
    this.track = undefined;
    return store.writeSector(file, sector, data);
  }

  /**
   * The answer goes through the journal, so a replay never asks the card. One that comes after a RESET, when the board
   * waits for something else, is dropped: the next frame asks again.
   */
  private reply(command: Mbc2CardCommand, error: Mbc2CardError, size = 0, data?: Uint8Array): void {
    this.command = undefined;
    const runtime = this.host.getRuntime();
    if (!runtime || runtime.core.GetHostRequest() !== command.request) return;
    const now = requestedPlace(runtime);
    if (now.file !== command.file || now.sector !== command.sector) return;
    if (data?.length) {
      const target =
        command.request === Mbc2CardRequest.Boot
          ? new Uint8Array(runtime.memoryBuffer, runtime.core.BootImagePtr(), runtime.core.GetBootImageCapacity())
          : this.sectorBuffer(runtime);
      writeCoreBytes(runtime, target, data);
    }
    runtime.core.HostAnswer(error, size);
  }

  private sectorBuffer(runtime: Mbc2WasmV2Runtime): Uint8Array {
    return new Uint8Array(runtime.memoryBuffer, runtime.core.SectorBufferPtr(), MBC2_SECTOR_SIZE);
  }

  // --- Reverse debugging: what a discarded future wrote is written back

  attachUndoLog(log: SdUndoLog | undefined): void {
    this.undoLog = log;
  }

  async revertWrites(entries: readonly SdUndoEntry[], messenger: MessengerBase): Promise<SdRevertResult> {
    return this.revert(entries, mainStoreOf(messenger));
  }

  async revert(entries: readonly SdUndoEntry[], store: Mbc2CardStore): Promise<SdRevertResult> {
    if (entries.length === 0) return { reverted: 0, failed: [] };
    const files = withProgramDisk(store, this.programDisk);
    return revertSdWrites(entries, {
      writeSector: async (file, sector, data) =>
        (await this.writeSector(files, file, sector, data)) === Mbc2CardError.None
    });
  }
}
