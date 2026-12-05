import { useEffect, useReducer, useRef } from "react";

import { MachineControllerState } from "@abstractions/MachineControllerState";
import { useSelector } from "@renderer/core/RendererProvider";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useMainApi } from "@renderer/core/MainApi";
import { useAppServices } from "@renderer/appIde/services/AppServicesProvider";

import { subscribeAnnotationSession } from "./annotationSession";
import { loadRomPartitions } from "./romAnnotationLoader";
import { machineCpus } from "@common/machines/machine-registry";
import type { RomPartitionInfo } from "./romAnnotationLoader";
import {
  setAddressSpaceRomPartitions,
  setRomPartitions,
  subscribeRomAnnotationsReload
} from "./romAnnotations";
import { migrateLegacyOverlays } from "./romWorkingCopy";
import { mergeRomLayers } from "./symbolResolver";
import { pushConditionSymbols, setRomConditionSymbols } from "@renderer/appIde/utils/condition-symbols";

/**
 * Keeps the ROM annotations of the machine running now loaded
 * (`dev/patterns/annotations.md`, "ROM Annotations"): read again when the machine, its model or
 * configuration changes (a ROM property) or the machine starts, whenever a working copy is edited
 * (working copies are sessions like any annotation file, so an edit reaches the listing the way a
 * program edit does — and so does a change another program makes to the file, which the session
 * re-reads), and when one is made or removed (`requestRomAnnotationsReload`).
 *
 * Renders nothing.
 */
export function RomAnnotationsHost() {
  const emuApi = useEmuApi();
  const mainApi = useMainApi();
  const { projectService } = useAppServices();
  const machineId = useSelector((s) => s.emulatorState?.machineId);
  const modelId = useSelector((s) => s.emulatorState?.modelId);
  const config = useSelector((s) => s.emulatorState?.config);
  const machineState = useSelector((s) => s.emulatorState?.machineState);
  const started =
    machineState !== undefined &&
    machineState !== null &&
    machineState !== MachineControllerState.None &&
    machineState !== MachineControllerState.Stopped;
  // --- Bumped by an edit to a working copy, or when one appears or goes
  const [edits, edited] = useReducer((count: number) => count + 1, 0);
  useEffect(() => subscribeRomAnnotationsReload(edited), []);

  const deps = useRef({ emuApi, mainApi, projectService });
  deps.current = { emuApi, mainApi, projectService };

  useEffect(() => {
    let cancelled = false;
    let unsubscribes: (() => void)[] = [];
    void (async () => {
      const infos = await loadRomPartitions({
        emuApi: deps.current.emuApi,
        files: deps.current.mainApi,
        projectService: deps.current.projectService,
        machineId
      });
      if (cancelled) return;
      // --- An additive overlay an earlier build wrote becomes a working copy, once (§4.2)
      const migrated = await migrateLegacyOverlays(
        deps.current.mainApi,
        deps.current.projectService,
        infos
      ).catch(() => []);
      if (cancelled) return;
      if (migrated.length > 0) {
        edited();
        return;
      }
      // --- Every other CPU's address space (the C64's drive 8) with its own ROMs, kept apart (`romAnnotations.ts`)
      const otherInfos = new Map<string, RomPartitionInfo[]>();
      for (const cpu of machineId ? machineCpus(machineId) : []) {
        if (cpu.index === 0) continue;
        otherInfos.set(
          cpu.addressSpace,
          await loadRomPartitions({
            emuApi: deps.current.emuApi,
            files: deps.current.mainApi,
            projectService: deps.current.projectService,
            machineId,
            addressSpace: cpu.addressSpace
          })
        );
      }
      if (cancelled) return;
      setRomPartitions(infos);
      setAddressSpaceRomPartitions(otherInfos);
      // --- `ROM:<name>` in conditions reads the paged ROM's labels (§5.5)
      setRomConditionSymbols(
        infos.flatMap((info) =>
          (mergeRomLayers(info.layers)?.bankAnnotation.localLabels ?? []).map((label) => ({
            name: label.name,
            address: label.value
          }))
        )
      );
      void pushConditionSymbols(deps.current.emuApi);
      // --- Follow every working copy in effect — a page's own, and the ones it inherits (an edit to
      // --- a working sp48 renames on every ROM that inherits it). Only an *edit* re-reads (it
      // --- publishes a new, dirty model): the session's own loading and writing snapshots change
      // --- nothing the layers hold.
      const followed = [...infos, ...[...otherInfos.values()].flat()].flatMap((info) => [
        info.workingPath,
        ...info.layers.filter((layer) => layer.kind === "working").map((layer) => layer.path)
      ]);
      unsubscribes = [...new Set(followed)].map((path) => {
        let seen: unknown;
        return subscribeAnnotationSession(deps.current.projectService, path, undefined, (snapshot) => {
          // --- An edit here, or the file changed by another program (`reloaded`)
          if ((!snapshot.dirty && !snapshot.reloaded) || snapshot.annotations === seen) return;
          seen = snapshot.annotations;
          if (!cancelled) edited();
        });
      });
    })();
    return () => {
      cancelled = true;
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [machineId, modelId, config, started, edits]);

  return null;
}
