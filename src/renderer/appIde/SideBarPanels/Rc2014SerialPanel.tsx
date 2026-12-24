import { Fragment, useState } from "react";

import { Separator } from "@renderer/controls/layout/Separator";
import { Secondary } from "@renderer/controls/layout/Secondary";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import type { Rc2014State, Rc2014SerialPort } from "@common/messaging/EmuApi";
import { ACIA_STATUS_BITS, SIO_CAUSES, SIO_RR0_BITS, SIO_RR1_BITS, aciaControlText, sioWriteText } from "@common/rc2014/uartRegisters";
import { setBitNames } from "@common/ioLog/ioLog";
import { toHexa2 } from "@renderer/appIde/services/ide-commands";
import { FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { useT } from "@common/i18n/useT";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

const named = (bits: string[], value: number) => setBitNames({ bits }, value).join(" ") || "-";

/**
 * The RC2014's serial chip (`dev/plans/RC2014_PLAN.md` §6): the 68B50, or both ports of the SIO/2, each register with what it
 * says, the buffers, RTS, the interrupts and what was lost. The registers' words are the chip's names, so they are not
 * translated (`uartRegisters.ts`); every read is free of side effects, so a paused machine is not disturbed.
 */
export const Rc2014SerialPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<Rc2014State>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getRc2014State()));

  const value = (label: string, shown: string | number | undefined, tooltip: string) => (
    <SimpleValue label={label} value={shown} tooltip={tooltip} valueXclass={regStyles.stateValue} />
  );
  const flag = (label: string, on: boolean | undefined, tooltip: string) => (
    <FlagValue label={label} value={on} tooltip={tooltip} iconFill={VALUE_FILL} />
  );
  // --- A register in words takes the rest of its row; the tooltip has all of them when the panel is narrow
  const register = (label: string, byte: number, words: string) => (
    <DataRow dense key={label}>
      <SimpleValue
        label={label}
        value={`${toHexa2(byte)} ${words}`}
        tooltip={`${label} ${toHexa2(byte)}: ${words}`}
        valueXclass={regStyles.stateValue}
        fullWidth
      />
    </DataRow>
  );

  const line = (port: Rc2014SerialPort | undefined) => (
    <>
      <DataRow dense>
        {value("BAUD", port?.baud, t("panels.side.rc2014Serial.baud"))}
        {flag("RTS", port && !port.rtsHigh, t("panels.side.rc2014Serial.rts"))}
      </DataRow>
      <DataRow dense>
        {value("RX", port?.received, t("panels.side.rc2014Serial.received"))}
        {value("WAIT", port?.waiting, t("panels.side.rc2014Serial.waiting"))}
      </DataRow>
      <DataRow dense>{value("LOST", port?.lost, t("panels.side.rc2014Serial.lost"))}</DataRow>
    </>
  );

  const acia = state?.acia;
  return (
    <DataPanel autoHeight>
      <DataRow dense>
        <SimpleValue
          label="CHIP"
          value={state ? (state.sio ? "SIO/2" : "68B50") : undefined}
          tooltip={t("panels.side.rc2014Serial.chip")}
          valueXclass={regStyles.stateValue}
        />
        {flag("INT", state?.irqLine, t("panels.side.rc2014Serial.int"))}
      </DataRow>
      <Separator />
      {acia && (
        <>
          {register("CR", acia.control, aciaControlText(acia.control))}
          {register("SR", acia.status, named(ACIA_STATUS_BITS, acia.status))}
        </>
      )}
      {!state?.sio && line(state?.ports[0])}
      {state?.sio && (
        <>
          <DataRow dense>
            <SimpleValue
              label="SRV"
              value={named(SIO_CAUSES, state.sio.underService)}
              tooltip={t("panels.side.rc2014Serial.service")}
              valueXclass={regStyles.stateValue}
              fullWidth
            />
          </DataRow>
          <DataRow dense>
            {value("VEC", toHexa2(state.sio.vector), t("panels.side.rc2014Serial.vector"))}
            {value("SYNC", state.sio.syncModes, t("panels.side.rc2014Serial.sync"))}
          </DataRow>
          {state.sio.channels.map(({ write, read }, ch) => (
            <Fragment key={ch}>
              <Separator />
              <DataRow>
                <Secondary text={t("panels.side.rc2014Serial.port", { port: "AB"[ch] })} />
              </DataRow>
              {[1, 3, 4, 5].map((n) => register(`WR${n}`, write[n], sioWriteText(n, write[n])))}
              {register("RR0", read[0], named(SIO_RR0_BITS, read[0]))}
              {register("RR1", read[1], named(SIO_RR1_BITS, read[1]))}
              {line(state.ports[ch])}
            </Fragment>
          ))}
        </>
      )}
    </DataPanel>
  );
};
