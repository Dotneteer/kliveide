import { bankSpaceFor } from "@common/annotations/bankSpace";
import { cpuKindOf } from "@renderer/appIde/disassemblers/createDisassembler";
import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import type { BreakpointEnvironment } from "@renderer/appIde/utils/breakpoint-form";

import { useCallback } from "react";
import { getBreakpointDisplayKey, getBreakpointStorageKey } from "@common/utils/breakpoints";
import { mergedConditionSymbols } from "@renderer/appIde/utils/condition-symbols";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useDispatch, useSelector } from "@renderer/core/RendererProvider";
import { useDialogs } from "@renderer/controls/overlay/DialogProvider";
import { derivePartitionSetup } from "@renderer/features/memory/memoryViewModel";
import { applyBreakpointEdit } from "@renderer/appIde/utils/breakpoint-actions";
import { BreakpointDialog } from "./BreakpointDialog";
import { setIdeStatusMessageAction } from "@state/actions";
import { MI_ZXNEXT } from "@common/machines/constants";
import { t } from "@common/i18n/i18n";

/**
 * Opens the breakpoint dialog and installs whatever it returns.
 *
 * Shared by the Breakpoints panel and the disassembly view so the two cannot drift: one place
 * builds the dialog's environment, and one place decides what an edit does to the emulator.
 *
 * The environment is read **when the dialog opens**, not from whatever the caller happens to be
 * holding. A panel's own copy of the breakpoint list is a render or two old, and the duplicate-key
 * check is only as good as the list it is checked against.
 *
 * The partition chooser comes from `derivePartitionSetup`, the same derivation behind the Memory
 * view's bank selector, so the two cannot decide differently whether a machine has banks or offer
 * different pickers for the same one. It is called here rather than read from
 * `useMemoryMachineSetup` because that hook resolves asynchronously: opening the dialog in the
 * moment before it settled would have shown no partition row on a machine that has banks.
 */
export function useBreakpointDialog() {
  const emuApi = useEmuApi();
  const dispatch = useDispatch();
  const dialogs = useDialogs();
  const machineId = useSelector((s) => s.emulatorState?.machineId);

  return useCallback(
    /**
     * @param initial The breakpoint to edit. Omit to add a new one. A source-bound breakpoint opens
     *   the dialog in source mode: its condition, hit rule and enabled state only (§4.4.2).
     * @param options `focus` picks the first field (the editor margin's "Edit Hit Count…")
     * @returns Whether anything was installed; false when the dialog was cancelled.
     */
    async (
      initial?: BreakpointInfo,
      options: { focus?: "condition" | "hitCount" | "logMessage" } = {}
    ): Promise<boolean> => {
      /*
       * Four IPC calls with a failure path.
       *
       * `Promise.all` rejects as soon as any one of these does — the emulator not running, a
       * machine mid-switch — and nothing caught it, so the rejection escaped this callback
       * unhandled and the dialog simply never opened. No error, no dialog, nothing to click: the
       * command appeared to have been ignored. This is defect class #6 that
       * `DIALOG_MVC_REFACTOR_PLAN.md` records as fixed for `NewProject` and `ExcludedItems`, still
       * live here.
       *
       * Reporting through the status bar rather than a second dialog: the user asked for a dialog
       * and did not get one, and stacking an error dialog on that is more ceremony than the failure
       * deserves.
       */
      let partitionLabels: Awaited<ReturnType<typeof emuApi.getPartitionLabels>>;
      let partitionDescriptions: Awaited<ReturnType<typeof emuApi.getPartitionDescriptions>>;
      let partitionGroups: Awaited<ReturnType<typeof emuApi.getPartitionGroups>>;
      let bpState: Awaited<ReturnType<typeof emuApi.listBreakpoints>>;
      try {
        [partitionLabels, partitionDescriptions, partitionGroups, bpState] = await Promise.all([
          emuApi.getPartitionLabels(),
          emuApi.getPartitionDescriptions(),
          emuApi.getPartitionGroups(),
          emuApi.listBreakpoints()
        ]);
      } catch (err) {
        const message = (err as Error)?.message;
        dispatch(
          setIdeStatusMessageAction(
            message !== undefined && message !== null
              ? t("dialog.breakpoint.openFailed", { error: message })
              : t("dialog.breakpoint.openFailedNoResponse"),
            true
          )
        );
        return false;
      }

      const machineSetup = derivePartitionSetup(
        machineId,
        partitionLabels,
        partitionDescriptions,
        partitionGroups
      );

      /*
       * The breakpoint as the emulator has it *now*: the caller's copy may be a render old, and
       * the live hit count, a condition's state and a source breakpoint's resolution are only
       * current in a fresh listing.
       */
      if (initial) {
        const key = getBreakpointStorageKey(initial);
        initial = (bpState?.breakpoints ?? []).find((bp) => getBreakpointStorageKey(bp) === key) ?? initial;
      }

      const env: BreakpointEnvironment = {
        partitionLabels,
        // --- `banksView` is exactly "this machine declares MF_ROM or MF_BANK".
        supportsPartitions: machineSetup.banksView,
        // --- Every machine with a bank space, matching `bp-set`'s own guard on the grammar.
        supportsBankRelative: !!bankSpaceFor(machineId)?.bankBreakpoints,
        maxBank: bankSpaceFor(machineId)?.maxBank,
        // --- Next-only, matching `bp-set`'s own guard: this flag, the command layer's check and
        // --- `breakpoint-form.ts`'s rule must stay in step.
        supportsNextRegBreakpoints: machineId === MI_ZXNEXT,
        // --- No ports on a 6502, matching `bp-set`'s own guard
        supportsIoBreakpoints: cpuKindOf(machineId) !== "m6502",
        existingKeys: (bpState?.breakpoints ?? []).map((bp) =>
          getBreakpointDisplayKey(bp, partitionLabels)
        ),
        // --- A breakpoint must be allowed to keep its own key while being edited.
        editingKey: initial ? getBreakpointDisplayKey(initial, partitionLabels) : undefined,
        // --- Conditions are checked against this machine and the current symbols (§3.7)
        machineId,
        conditionSymbols: mergedConditionSymbols()
      };
      const edited = initial;

      const result = await dialogs.open(
        BreakpointDialog,
        // --- No `machineId`: `BreakpointDialog` declares no such prop, so it was reaching the
        // --- component and being dropped. It survived only because `dialogs.open`'s generics
        // --- infer the props from the object rather than checking it against the component.
        {
          initial,
          env,
          machineSetup,
          focus: options.focus,
          onResetHits: edited
            ? async () => {
                await emuApi.resetBreakpointHits(edited);
              }
            : undefined
        },
        { title: initial ? t("dialog.breakpoint.editTitle") : t("dialog.breakpoint.addTitle"), width: 680, iconName: "debug-with-bp" }
      );
      // --- A dismissed dialog resolves undefined, which is a cancellation, not an empty edit.
      if (!result) return false;

      await applyBreakpointEdit(emuApi, result);
      return true;
    },
    [emuApi, dialogs, machineId]
  );
}
