import type { TFunction } from "@common/i18n/useT";
import { machineCpus } from "@common/machines/machine-registry";

/*
 * The CPUs a machine's panels can show and the debugger can step (`MachineInfo.cpus`,
 * `dev/plans/commodore/IDE_INTEGRATION.md` step 7g): the C64 and its drive 8. A machine with one CPU has no
 * choice, and its panels show no selector.
 */

export type CpuChoice = {
  /** The index in the machine's `cpus` (`BreakpointInfo.cpuIndex`, `getCpuState({ cpuIndex })`) */
  value: number;
  text: string;
  title: string;
  /** The `bp-set` prefix of its breakpoints (`drive8`); undefined for the machine's own CPU */
  breakpointPrefix?: string;
};

/** The machine's CPUs as a panel's selector offers them; empty when it has only one */
export function cpuChoices(t: TFunction, machineId: string | undefined): CpuChoice[] {
  const cpus = machineCpus(machineId ?? "");
  if (cpus.length < 2) return [];
  return cpus.map((cpu) =>
    cpu.index === 0
      ? { value: 0, text: t("panels.cpus.computer"), title: t("panels.cpus.computerTitle") }
      : cpu.label === "drive8"
        ? { value: cpu.index, text: t("panels.cpus.drive8"), title: t("panels.cpus.drive8Title"), breakpointPrefix: "drive8" }
        : { value: cpu.index, text: cpu.label, title: cpu.label, breakpointPrefix: cpu.label }
  );
}
