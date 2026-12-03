import { Separator } from "@renderer/controls/layout/Separator";
import { useMemo, useState } from "react";
import { useSelector } from "@renderer/core/RendererProvider";
import { Segmented } from "@renderer/features/memoryMap/FrameControls";
import { cpuChoices } from "@renderer/features/cpus/cpuChoices";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import { isZ80CpuState, type M6502CpuState } from "@common/messaging/EmuApi";
import {
  Bit16Value,
  Bit8Value,
  FlagLetter,
  FlagValue,
  SimpleValue,
  VerticalFlagValue
} from "@renderer/controls/data/registers";
import { DataPanel, DataRow } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { useT } from "@common/i18n/useT";

/*
 * The 6502 family's CPU panel (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3): P's flags NV-BDIZC,
 * A, X, Y, S, PC, the last memory accesses, JAM and the interrupt lines, the processor port on a CPU
 * that has one, and the cycle counters. Built like `Z80CpuPanel`, from the same data controls and the
 * shared `--color-state-value`.
 *
 * On a machine with several CPUs (the C64 and its drive 8, `IDE_INTEGRATION.md` step 7g) a selector on top picks
 * the one the panel shows, which is also the debug target: the CPU Step Into, Over and Out step.
 */

const REG16_ONLY_TOOLTIP = "{r16N}: {r16v}";
const REG8_TOOLTIP = "{r8N}: {r8v}";

/** `m6502.h`'s NMOS variant: the one without a processor port */
const M6502_NMOS = 0;

export const M6502CpuPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [cpuState, setCpuState] = useState<M6502CpuState>(null);
  const machineId = useSelector((s) => s.emulatorState?.machineId);
  const choices = useMemo(() => cpuChoices(t, machineId), [t, machineId]);
  const [target, setTarget] = useState(0);

  const refresh = async () => {
    // --- The debug target is the emulator's: a machine with one CPU has none
    const cpuIndex = choices.length > 0 ? await emuApi.getDebugTarget() : 0;
    const state = await emuApi.getCpuState(cpuIndex ? { cpuIndex } : undefined);
    setTarget(cpuIndex);
    setCpuState(state && !isZ80CpuState(state) ? state : null);
  };

  useEmuStateListener(emuApi, refresh);

  const selectTarget = async (cpuIndex: number) => {
    await emuApi.setDebugTarget(cpuIndex);
    await refresh();
  };

  const flag = (bitNo: number) => (cpuState ? !!(cpuState.p & (1 << bitNo)) : undefined);
  const hasPort = !!cpuState && cpuState.variant !== M6502_NMOS;

  return (
    <DataPanel autoHeight>
      {choices.length > 0 && (
        <>
          <DataRow dense>
            <span title={t("panels.cpus.debugTargetTitle")}>
              <Segmented
                label={t("panels.cpus.label")}
                value={target}
                options={choices}
                onChange={(cpuIndex) => void selectTarget(cpuIndex)}
              />
            </span>
          </DataRow>
          <Separator />
        </>
      )}
      <DataRow dense>
        <FlagLetter label="P" />
        <VerticalFlagValue label="N" value={flag(7)} tooltip={t("panels.side.m6502Cpu.flag.negative")} iconFill="--color-state-value" />
        <VerticalFlagValue label="V" value={flag(6)} tooltip={t("panels.side.m6502Cpu.flag.overflow")} iconFill="--color-state-value" />
        <VerticalFlagValue label="-" value={flag(5)} tooltip={t("panels.side.m6502Cpu.flag.unused")} iconFill="--color-state-value" />
        <VerticalFlagValue label="B" value={flag(4)} tooltip={t("panels.side.m6502Cpu.flag.break")} iconFill="--color-state-value" />
        <VerticalFlagValue label="D" value={flag(3)} tooltip={t("panels.side.m6502Cpu.flag.decimal")} iconFill="--color-state-value" />
        <VerticalFlagValue
          label="I"
          value={flag(2)}
          tooltip={t("panels.side.m6502Cpu.flag.interruptDisable")}
          iconFill="--color-state-value"
        />
        <VerticalFlagValue label="Z" value={flag(1)} tooltip={t("panels.side.cpu.flag.zero")} iconFill="--color-state-value" />
        <VerticalFlagValue label="C" value={flag(0)} tooltip={t("panels.side.cpu.flag.carry")} iconFill="--color-state-value" />
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value label="A" value={cpuState?.a} tooltip={REG8_TOOLTIP} valueXclass={regStyles.stateValue} />
        <Bit8Value label="X" value={cpuState?.x} tooltip={REG8_TOOLTIP} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="Y" value={cpuState?.y} tooltip={REG8_TOOLTIP} valueXclass={regStyles.stateValue} />
        <Bit8Value
          label="S"
          value={cpuState?.s}
          tooltip={t("panels.side.m6502Cpu.stackPointer")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <Bit16Value
          label="PC"
          reg16Label="PC"
          value={cpuState?.pc}
          tooltip={REG16_ONLY_TOOLTIP}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value
          label="LMR"
          value={cpuState?.lastMemoryReadValue ?? 0}
          tooltip={t("panels.side.cpu.lastMemoryRead", { value: "{r8v}" })}
          valueXclass={regStyles.stateValue}
        />
        <Bit8Value
          label="LMW"
          value={cpuState?.lastMemoryWriteValue ?? 0}
          tooltip={t("panels.side.cpu.lastMemoryWrite", { value: "{r8v}" })}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      {hasPort && (
        <DataRow dense>
          <Bit8Value
            label="DDR"
            value={cpuState?.portDdr}
            tooltip={t("panels.side.m6502Cpu.portDirection")}
            valueXclass={regStyles.stateValue}
          />
          <Bit8Value
            label="PRT"
            value={cpuState?.portData}
            tooltip={t("panels.side.m6502Cpu.portData")}
            valueXclass={regStyles.stateValue}
          />
        </DataRow>
      )}
      <Separator />
      <DataRow dense>
        <FlagValue
          label="IRQ"
          value={cpuState?.irqLine}
          tooltip={t("panels.side.m6502Cpu.irqLine")}
          iconFill="--color-state-value"
        />
        <FlagValue
          label="NMI"
          value={cpuState?.nmiLine}
          tooltip={t("panels.side.m6502Cpu.nmiLine")}
          iconFill="--color-state-value"
        />
      </DataRow>
      <DataRow dense>
        <FlagValue
          label="JAM"
          value={cpuState?.jammed}
          tooltip={t("panels.side.m6502Cpu.jammed")}
          iconFill="--color-state-value"
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="CLK"
          value={cpuState?.tacts ?? 0}
          tooltip={t("panels.side.cpu.clock")}
          fullWidth
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="CSP"
          value={(cpuState?.tacts ?? 0) - (cpuState?.tactsAtLastStart ?? 0)}
          tooltip={t("panels.side.m6502Cpu.cyclesSinceStart")}
          fullWidth
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
    </DataPanel>
  );
};
