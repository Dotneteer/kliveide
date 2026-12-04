import {
  cbmBlockPayload,
  decodeCbmTape,
  tapPulses
} from "@emu/machines/commodore/TapFile";

import type { C64Session } from "../harness/c64/session";

/* Shared by `tape-load.test.ts` and `tape-save.test.ts` (step 7m) */

export const BASIC = [0x01, 0x08, 0x0b, 0x08, 0x0a, 0x00, 0x99, 0x22, 0x48, 0x49, 0x22, 0x00, 0x00, 0x00]; // --- 10 PRINT"HI"

export function screen(c64: C64Session): string {
  return c64.screenText().join("\n");
}

export function load(c64: C64Session, command = 'LOAD\n'): C64Session {
  c64.typeText(command);
  c64.runUntil(() => c64.tape.motor, { maxFrames: 300 }, "the motor");
  c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 4000 }, "READY after the LOAD");
  return c64;
}

export function saved(c64: C64Session): { recording: Uint8Array; payloads: number[][] } {
  const recording = c64.recording();
  const blocks = decodeCbmTape(tapPulses(recording, 1));
  return { recording, payloads: blocks.map((block) => cbmBlockPayload(block) ?? []) };
}
