/*
 * The RC2014's Compact Flash card on the TypeScript side (`common/wasm/cf-ide.c`). The card is an image file in its slot
 * (**Machine › Compact Flash**), read and written through the main process's sector API as card `SD_CARD_RC2014`. The core
 * stops its frame when a command needs a sector; that request is the machine's frame command, and the controller has the
 * answer before the next instruction. Sectors written while a timeline runs go to the undo log first.
 */

import type { MessengerBase } from "@common/messaging/MessengerBase";
import type { Rc2014WasmV2Runtime } from "./wasm/Rc2014WasmV2Loader";
import type { NewDiskFile } from "@common/diskfs/types";
import { cpmProgramDrive, type CpmProgramDrive } from "@common/diskfs/cpmCard";
import { createMainApi } from "@common/messaging/MainApi";
import { SD_CARD_RC2014 } from "@common/structs/project-const";
import { writeCoreBytes } from "@emu/machines/reverse/coreMemoryWrites";
import { revertSdWrites, type SdRevertResult, type SdUndoEntry, type SdUndoLog } from "@emu/machines/reverse/SdUndoLog";

export const CF_SECTOR_SIZE = 512;
/** The undo log's number for the program's drive; the card is 0 */
const PROGRAM_DRIVE = 1;

/** The core's requests (`cf-ide.c`) */
const HOST_READ = 1;

export type Rc2014CfFrameCommand =
  | { command: "rc2014-cf-info" }
  | { command: "rc2014-cf-read"; sector: number }
  | { command: "rc2014-cf-write"; sector: number; data: Uint8Array };

export interface Rc2014CfHost {
  runtime(): Rc2014WasmV2Runtime | undefined;
  /** The kit has the Compact Flash module */
  fitted(): boolean;
  isWriteProtected(): boolean;
}

export class Rc2014CfCard {
  private frameCommand: Rc2014CfFrameCommand | undefined;
  private undoLog?: SdUndoLog;
  /** Run under CP/M: the sectors Klive answers itself, in place of a drive of the card */
  private program?: NewDiskFile;
  private programDrive?: CpmProgramDrive;
  /** Its command has been typed: the Run is over with the next power-on */
  private programTyped = false;

  constructor(private readonly host: Rc2014CfHost) {}

  /** The next Run's program, or none: its drive takes the place of the card's last. What it writes there never reaches the card */
  setProgram(program: NewDiskFile | undefined): void {
    this.program = program;
    this.programDrive = undefined;
    this.programTyped = false;
  }

  programStarted(): void {
    this.programTyped = true;
  }

  /** A power-on gives the user's own drive back, but for the ones a Run makes before CP/M is up */
  powerOn(): void {
    if (this.programTyped) this.setProgram(undefined);
  }

  /** The program's drive; undefined without one, or without a card that has room for it. The card's size may come after the program */
  getProgramDrive(): CpmProgramDrive | undefined {
    if (this.program && !this.infoPending) {
      this.programDrive ??= cpmProgramDrive(this.host.runtime()?.core.CfGetSectors() ?? 0, this.program);
    }
    return this.programDrive;
  }

  /** A sector of the program's drive, in its image; undefined for one of the card's */
  private ownSector(sector: number): Uint8Array | undefined {
    const drive = this.getProgramDrive();
    const at = drive ? (sector - drive.firstLba) * CF_SECTOR_SIZE : -1;
    return at >= 0 && at < drive!.image.length ? drive!.image.subarray(at, at + CF_SECTOR_SIZE) : undefined;
  }

  /** Answers a request for the program's drive; false when it is for the card */
  serveOwn(): boolean {
    const command = this.frameCommand;
    if (!command || command.command === "rc2014-cf-info") return false;
    const own = this.ownSector(command.sector);
    if (!own) return false;
    if (command.command === "rc2014-cf-read") {
      this.answerRead(own.slice());
    } else {
      this.undoLog?.record(PROGRAM_DRIVE, command.sector, own.slice());
      own.set(command.data);
      this.answerWrite(true);
    }
    return true;
  }

  /** The size of the card in the slot; 0 is an empty slot */
  setSectors(sectors: number): void {
    this.host.runtime()?.core.CfSetCard(sectors >>> 0, this.host.isWriteProtected() ? 1 : 0);
  }

  pushWriteProtection(): void {
    const core = this.host.runtime()?.core;
    if (core && this.host.fitted()) this.setSectors(core.CfGetSectors());
  }

  /** At setup: the image's size from the main process */
  async loadInfo(messenger: MessengerBase | undefined): Promise<void> {
    this.setSectors(this.host.fitted() && messenger ? await this.askSectors(messenger) : 0);
  }

  private async askSectors(messenger: MessengerBase): Promise<number> {
    try {
      return (await createMainApi(messenger).getSdCardInfo(SD_CARD_RC2014)).totalSectors;
    } catch {
      return 0;
    }
  }

  /** After a power-on the size is asked for again before the CPU runs: the card may be another one by then */
  requestInfo(): void {
    if (this.host.fitted()) this.frameCommand = { command: "rc2014-cf-info" };
  }

  get infoPending(): boolean {
    return this.frameCommand?.command === "rc2014-cf-info";
  }

  answerInfo(sectors: number): void {
    this.setSectors(sectors);
    if (this.infoPending) this.frameCommand = undefined;
  }

  getFrameCommand(): Rc2014CfFrameCommand | undefined {
    return this.frameCommand;
  }

  setFrameCommand(command: unknown): void {
    this.frameCommand = (command ?? undefined) as Rc2014CfFrameCommand | undefined;
  }

  /** After the core ran: the request it stopped for; one that a replay answered, or a RESET dropped, goes */
  sync(): Rc2014CfFrameCommand | undefined {
    if (this.infoPending) return this.frameCommand;
    const runtime = this.host.runtime();
    const request = runtime?.core.CfGetHostRequest() ?? 0;
    if (!request) {
      this.frameCommand = undefined;
    } else if (!this.frameCommand) {
      const sector = runtime!.core.CfGetHostSector() >>> 0;
      this.frameCommand =
        request === HOST_READ
          ? { command: "rc2014-cf-read", sector }
          : { command: "rc2014-cf-write", sector, data: this.buffer(runtime!).slice() };
    }
    return this.frameCommand;
  }

  private buffer(runtime: Rc2014WasmV2Runtime): Uint8Array {
    const ptr = runtime.core.CfBufferPtr();
    return new Uint8Array(runtime.exports.memory.buffer).subarray(ptr, ptr + CF_SECTOR_SIZE);
  }

  /** Answers the request. One that a power-on or a RESET replaced while the main process worked takes no answer */
  async process(messenger: MessengerBase): Promise<void> {
    const command = this.frameCommand;
    if (!command || this.serveOwn()) return;
    const api = createMainApi(messenger);
    if (command.command === "rc2014-cf-info") {
      const sectors = await this.askSectors(messenger);
      if (this.frameCommand === command) this.answerInfo(sectors);
    } else if (command.command === "rc2014-cf-read") {
      let data: Uint8Array | undefined;
      try {
        data = new Uint8Array(await api.readSdCardSector(command.sector, SD_CARD_RC2014));
      } catch (err) {
        console.log("Compact Flash read error", err);
      }
      if (this.frameCommand === command) this.answerRead(data);
    } else {
      const written = !this.host.isWriteProtected() && (await this.writeSector(api, command.sector, command.data));
      if (this.frameCommand === command) this.answerWrite(written);
    }
  }

  private async writeSector(api: ReturnType<typeof createMainApi>, sector: number, data: Uint8Array): Promise<boolean> {
    try {
      if (this.undoLog) {
        let before: Uint8Array | undefined;
        try {
          before = new Uint8Array(await api.readSdCardSector(sector, SD_CARD_RC2014));
        } catch {
          before = undefined;
        }
        this.undoLog.record(0, sector, before);
      }
      return !!(await api.writeSdCardSector(sector, data, SD_CARD_RC2014))?.persistenceConfirmed;
    } catch (err) {
      console.log("Compact Flash write error", err);
      return false;
    }
  }

  /** The sector the program asked for, or undefined when the image gave none */
  answerRead(data: Uint8Array | undefined): void {
    const runtime = this.host.runtime();
    if (runtime && data) writeCoreBytes(runtime, this.buffer(runtime), data.subarray(0, CF_SECTOR_SIZE));
    this.answer(!!data);
  }

  answerWrite(success: boolean): void {
    this.answer(success);
  }

  private answer(ok: boolean): void {
    this.host.runtime()?.core.CfHostAnswer(ok ? 1 : 0);
    this.frameCommand = undefined;
  }

  attachUndoLog(log: SdUndoLog | undefined): void {
    this.undoLog = log;
  }

  async revertWrites(entries: readonly SdUndoEntry[], messenger: MessengerBase): Promise<SdRevertResult> {
    if (entries.length === 0) return { reverted: 0, failed: [] };
    const api = createMainApi(messenger);
    return revertSdWrites(entries, {
      writeSector: async (card, sector, data) => {
        if (card !== PROGRAM_DRIVE) return !!(await api.writeSdCardSector(sector, data, SD_CARD_RC2014))?.success;
        // --- A drive that is gone needs nothing back
        this.ownSector(sector)?.set(data);
        return true;
      }
    });
  }
}
