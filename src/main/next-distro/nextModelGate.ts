import path from "path";

import { NEXT_DISTRO_DIALOG } from "@common/messaging/dialog-ids";
import { getEmuApi } from "@common/messaging/MainToEmuMessenger";
import { MI_ZXNEXT } from "@common/machines/constants";
import { favoriteKey } from "@common/machines/machine-favorites";
import { getMachineName } from "@common/machines/machine-registry";
import type { NextDistroDialogData, NextDistroDialogResult } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { NEW_PROJECT_NEXT_PROFILE_ID, NEXT_PROFILE_IDS, nextProfileOf } from "@emu/machines/zxNext/nextProfiles";
import { defaultDistroFolder, distributionImage, distributionState, offeredDistroFolder } from "./nextDistributions";
import { nextDistroUrl } from "./obtainDistribution";
import { isFile, romSetIdOf } from "./workingCards";

/*
 * The gate in front of every ZX Spectrum Next (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D7): a model runs only
 * when its distribution is on this computer, and when it is not, the download dialog opens in the emulator
 * window.
 */

/** What the download dialog shows for a model */
export function nextDistroDialogData(modelId: string | undefined): NextDistroDialogData {
  const profile = nextProfileOf(modelId);
  const setId = romSetIdOf(modelId);
  const { distribution, nextZxOs } = NEXT_ROM_SETS[setId];
  return {
    modelId: profile.id,
    modelName: getMachineName(MI_ZXNEXT, profile.id),
    setId,
    nextZxOs,
    downloadSize: distribution.approxDownloadSize,
    spaceNeeded: distribution.approxDownloadSize + 2 * distribution.imageSize,
    folder: offeredDistroFolder(),
    defaultFolder: defaultDistroFolder(),
    url: nextDistroUrl(setId),
    ...(distributionState(setId) === "damaged" ? { damagedImage: distributionImage(setId) } : {})
  };
}

/** The dialogs that are open, by set: whoever asks for the same set meanwhile gets the same answer */
const open = new Map<NextRomSetId, Promise<boolean>>();

/**
 * Makes sure a model's distribution is on this computer, offering the download when it is not
 * @returns false when the user declined, or the dialog could not be shown
 */
export async function ensureNextDistribution(modelId: string | undefined): Promise<boolean> {
  const setId = romSetIdOf(modelId);
  if (distributionState(setId) === "ready") return true;
  let answer = open.get(setId);
  if (!answer) {
    answer = offerDownload(modelId, setId).finally(() => open.delete(setId));
    open.set(setId, answer);
  }
  return await answer;
}

/** The same for a ROM set, whichever model uses it: the ROM annotations */
export async function ensureNextRomSet(setId: NextRomSetId): Promise<boolean> {
  const users = NEXT_PROFILE_IDS.filter((id) => romSetIdOf(id) === setId);
  return await ensureNextDistribution(users.find((id) => id === NEW_PROJECT_NEXT_PROFILE_ID) ?? users[0]);
}

async function offerDownload(modelId: string | undefined, setId: NextRomSetId): Promise<boolean> {
  try {
    // --- The IDE may cover the emulator window. Loaded here: the app's entry module must not load with this one
    const { focusEmuWindow } = await import("../index");
    focusEmuWindow();
    const result = (await getEmuApi().displayDialog(NEXT_DISTRO_DIALOG, nextDistroDialogData(modelId))) as
      | NextDistroDialogResult
      | undefined;
    return result === "ready" && distributionState(setId) === "ready";
  } catch (err) {
    console.error("Could not show the ZX Spectrum Next download dialog", err);
    return false;
  }
}

/**
 * The Next models that need a download before they run, for the model lists: their `favoriteKey` and the
 * download's size in bytes. Cheap (a file lookup); the image is checked when a model is chosen.
 */
export function nextModelsNeedingDownload(): Record<string, number> {
  const result: Record<string, number> = {};
  for (const modelId of NEXT_PROFILE_IDS) {
    const setId = romSetIdOf(modelId);
    if (isFile(distributionImage(setId))) continue;
    result[favoriteKey({ machineId: MI_ZXNEXT, modelId })] = NEXT_ROM_SETS[setId].distribution.approxDownloadSize;
  }
  return result;
}

/** The Next model that can stand in for one without its distribution (D8): the newest first */
export function readyNextModel(): string | undefined {
  return [NEW_PROJECT_NEXT_PROFILE_ID, ...NEXT_PROFILE_IDS].find((id) => distributionState(romSetIdOf(id)) === "ready");
}

// --- The download declined at startup, and the project the IDE is about to reopen: one "no" is enough
let declinedAtStartup: { setId: NextRomSetId; folder: string } | undefined;

/** Records that the user declined a model's download at startup, before the IDE reopens its last project */
export function noteDeclinedAtStartup(modelId: string | undefined, projectFolder: string | undefined): void {
  declinedAtStartup = projectFolder
    ? { setId: romSetIdOf(modelId), folder: path.resolve(projectFolder) }
    : undefined;
}

/**
 * Whether opening this project would ask again what the user just declined. It answers once: opening the
 * project later asks.
 */
export function wasDeclinedAtStartup(projectFolder: string, machineId: string, modelId: string | undefined): boolean {
  const declined = declinedAtStartup;
  declinedAtStartup = undefined;
  return (
    !!declined &&
    machineId === MI_ZXNEXT &&
    romSetIdOf(modelId) === declined.setId &&
    path.resolve(projectFolder) === declined.folder &&
    distributionState(declined.setId) !== "ready"
  );
}
