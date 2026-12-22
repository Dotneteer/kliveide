import { useState } from "react";

import { Separator } from "@renderer/controls/layout/Separator";
import { Secondary } from "@renderer/controls/layout/Secondary";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import type { Mbc2IosState } from "@common/messaging/EmuApi";
import { IOS_DISK_ERRORS } from "@common/mbc2/iosOperations";
import { Bit8Value, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { useT } from "@common/i18n/useT";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

const hex2 = (n: number) => `${n.toString(16).toUpperCase().padStart(2, "0")}h`;
const bit = (v: number | undefined, n: number) => (v === undefined ? undefined : ((v >> n) & 1) !== 0);

/** The clock module's time as ISO text: seconds since 2000-01-01, local */
export function rtcText(seconds: number): string {
  return new Date(Date.UTC(2000, 0, 1) + seconds * 1000).toISOString().slice(0, 19).replace("T", " ");
}

/**
 * What the Z80-MBC2's firmware, IOS, stands at (`dev/plans/Z80_MBC2_PLAN.md` §6): the operation a program stored and how far
 * it is, the disk, the interrupts, the serial line and the modules. Operation names are IOS's own, so they are not
 * translated; every read is free of side effects, so a paused machine is not disturbed.
 */
export const Mbc2IosPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<Mbc2IosState>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getMbc2IosState()));

  const operation = state?.operation;
  const flag = (label: string, value: boolean | undefined, tooltip: string) => (
    <FlagValue label={label} value={value} tooltip={tooltip} iconFill={VALUE_FILL} />
  );
  const value = (label: string, shown: string | number | undefined, tooltip: string) => (
    <SimpleValue label={label} value={shown} tooltip={tooltip} valueXclass={regStyles.stateValue} />
  );
  // --- A value longer than a register's column takes the rest of its row
  const wide = (label: string, shown: string | undefined, tooltip: string) => (
    <DataRow dense>
      <SimpleValue label={label} value={shown} tooltip={tooltip} valueXclass={regStyles.stateValue} fullWidth />
    </DataRow>
  );

  return (
    <DataPanel autoHeight>
      {state?.held && (
        <>
          <DataRow>
            <Secondary text={t("panels.side.mbc2Ios.held")} />
          </DataRow>
          <Separator />
        </>
      )}
      {wide(
        "OP",
        state
          ? operation
            ? `${hex2(operation.code)} ${operation.name ?? t("panels.side.mbc2Ios.unknown")}`
            : t("panels.side.mbc2Ios.waiting")
          : undefined,
        t("panels.side.mbc2Ios.op")
      )}
      <DataRow dense>
        {value("BYTES", state?.bytesDone, t("panels.side.mbc2Ios.bytes"))}
        {value("BANK", state?.bank, t("panels.side.mbc2Ios.bank"))}
        {flag("USER", state?.userLed, t("panels.side.mbc2Ios.userLed"))}
      </DataRow>
      <Separator />
      <DataRow dense>{flag("MNT", state?.cardMounted, t("panels.side.mbc2Ios.mounted"))}</DataRow>
      {wide("DISK", state ? (state.disk?.name ?? "-") : undefined, t("panels.side.mbc2Ios.disk"))}
      <DataRow dense>
        {value("TRK", state?.track, t("panels.side.mbc2Ios.track"))}
        {value("SEC", state?.sector, t("panels.side.mbc2Ios.sector"))}
      </DataRow>
      {wide(
        "ERR",
        state ? `${state.diskError} ${IOS_DISK_ERRORS[state.diskError] ?? ""}` : undefined,
        t("panels.side.mbc2Ios.error")
      )}
      <Separator />
      <DataRow dense>
        {flag("RXI", bit(state?.irqEnabled, 0), t("panels.side.mbc2Ios.rxIrq"))}
        {flag("TCK", bit(state?.irqEnabled, 1), t("panels.side.mbc2Ios.tickIrq"))}
        {flag("INT", state?.irqLine, t("panels.side.mbc2Ios.int"))}
      </DataRow>
      <DataRow dense>
        {value("IRQ", state ? hex2(state.irqCauses) : undefined, t("panels.side.mbc2Ios.causes"))}
        {value("MS", state?.tickPeriod, t("panels.side.mbc2Ios.period"))}
      </DataRow>
      <Separator />
      <DataRow dense>
        {value("BAUD", state?.baud, t("panels.side.mbc2Ios.baud"))}
        {value("TXF", state?.txFree, t("panels.side.mbc2Ios.tx"))}
      </DataRow>
      <DataRow dense>
        {value("RX", state?.rxWaiting, t("panels.side.mbc2Ios.rx"))}
        {value("LOST", state?.rxLost, t("panels.side.mbc2Ios.lost"))}
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value
          label="FLAG"
          value={state?.sysFlags}
          tooltip={t("panels.side.mbc2Ios.sysFlags")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      {state?.rtc !== undefined && wide("RTC", rtcText(state.rtc), t("panels.side.mbc2Ios.rtc"))}
      {state?.gpio?.map((port, i) => (
        <DataRow dense key={i}>
          <Bit8Value
            label={`P${"AB"[i]}`}
            value={port.pins}
            tooltip={t("panels.side.mbc2Ios.pins")}
            valueXclass={regStyles.stateValue}
          />
          {value(`D${"AB"[i]}`, hex2(port.inputs), t("panels.side.mbc2Ios.inputs"))}
        </DataRow>
      ))}
      {wide("CLK", state ? `${state.clockHz / 1_000_000} MHz` : undefined, t("panels.side.mbc2Ios.clock"))}
    </DataPanel>
  );
};
