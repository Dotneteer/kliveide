import { useState } from "react";

import { Separator } from "@renderer/controls/layout/Separator";
import { Secondary } from "@renderer/controls/layout/Secondary";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import type { Tec1gIoState } from "@common/messaging/EmuApi";
import { Bit8Value, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { useT } from "@common/i18n/useT";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

const hex = (n: number, digits: number) => `${n.toString(16).toUpperCase().padStart(digits, "0")}h`;
const bit = (v: number | undefined, n: number) => (v === undefined ? undefined : ((v >> n) & 1) !== 0);

/**
 * The TEC-1G's ports (`dev/plans/TEC1G_PLAN.md` §6): the digit/speaker/TX latch (01h), the segment latch (02h), the
 * system latch (FFh) with the board's bit names, port 00h and the system input (03h) as the CPU would read them now,
 * the LCD's state, the serial line, JP1 and the NMIs, the ROM switches and the clock. Names are the board's print
 * (RP §5); every read is side-effect free, so a paused machine is not disturbed.
 */
export const Tec1gIoPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<Tec1gIoState>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getTec1gIoState()));

  const latch = state?.systemLatch;
  const input = state?.systemInput;
  const flag = (label: string, value: boolean | undefined, tooltip: string) => (
    <FlagValue key={label} label={label} value={value} tooltip={tooltip} iconFill={VALUE_FILL} />
  );

  return (
    <DataPanel autoHeight>
      {state?.mon3Missing && (
        <>
          <DataRow>
            <Secondary text={t("emu.tec1g.noMon3")} />
          </DataRow>
          <Separator />
        </>
      )}
      <DataRow dense>
        <Bit8Value label="01h" value={state?.digits} tooltip={t("panels.side.tec1gIo.digits")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="AT"
          value={state ? `${state.digitsWriteFrame}:${state.digitsWriteTact}` : undefined}
          tooltip={t("panels.side.tec1Io.lastWrite")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="02h" value={state?.segments} tooltip={t("panels.side.tec1Io.segments")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value label="FFh" value={latch} tooltip={t("panels.side.tec1gIo.systemLatch")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        {[
          flag("SHD", latch === undefined ? undefined : !bit(latch, 0), t("panels.side.tec1gIo.shadow")),
          flag("PRT", bit(latch, 1), t("panels.side.tec1gIo.protect")),
          flag("EXP", bit(latch, 2), t("panels.side.tec1gIo.expand")),
          flag("CAPS", bit(latch, 7), t("panels.side.tec1gIo.caps"))
        ]}
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value label="00h" value={state?.keys} tooltip={t("panels.side.tec1gIo.keys")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="KEY"
          value={state ? hex(state.keys & 0x1f, 2) : undefined}
          tooltip={t("panels.side.tec1Io.keyCode")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="03h" value={input} tooltip={t("panels.side.tec1gIo.systemInput")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        {[
          flag("K", bit(input, 0), t("panels.side.tec1gIo.configK")),
          flag("P", bit(input, 1), t("panels.side.tec1gIo.configP")),
          flag("E", bit(input, 2), t("panels.side.tec1gIo.configE")),
          flag("CART", bit(input, 4), t("panels.side.tec1gIo.cart"))
        ]}
      </DataRow>
      <DataRow dense>
        {[
          flag("GIN", bit(input, 5), t("panels.side.tec1gIo.gInput")),
          flag("KDA", input === undefined ? undefined : !bit(input, 6), t("panels.side.tec1gIo.kda"))
        ]}
      </DataRow>
      <Separator />
      <DataRow dense>
        <SimpleValue label="AC" value={state ? hex(state.lcdAc, 2) : undefined} tooltip={t("panels.side.tec1gIo.lcdAc")} valueXclass={regStyles.stateValue} />
        {flag("ON", bit(state?.lcdFlags, 0), t("panels.side.tec1gIo.lcdOn"))}
        {flag("BUSY", bit(state?.lcdFlags, 6), t("panels.side.tec1gIo.lcdBusy"))}
      </DataRow>
      <DataRow dense>
        {flag("CUR", bit(state?.lcdFlags, 1), t("panels.side.tec1gIo.lcdCursor"))}
        {flag("8BIT", bit(state?.lcdFlags, 3), t("panels.side.tec1gIo.lcdEightBit"))}
        {flag("INC", bit(state?.lcdEntryMode, 1), t("panels.side.tec1gIo.lcdIncrement"))}
        <SimpleValue
          label="LOST"
          value={state?.lcdWritesWhileBusy}
          tooltip={t("panels.side.tec1gIo.lcdLost")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <Separator />
      <DataRow dense>
        {flag("TX", state?.serialTx, t("panels.side.tec1gIo.tx"))}
        {flag("RX", state?.serialRx, t("panels.side.tec1gIo.rx"))}
        <SimpleValue label="BAUD" value={state?.serialBaud} tooltip={t("panels.side.tec1gIo.baud")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="QUEUE" value={state?.serialPending} tooltip={t("panels.side.tec1gIo.queue")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="FERR"
          value={state?.serialFramingErrors}
          tooltip={t("panels.side.tec1gIo.framingErrors")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <Separator />
      <DataRow dense>
        <SimpleValue label="JP1" value={state?.nmiSource.toUpperCase()} tooltip={t("panels.side.tec1gIo.jp1")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="NMI" value={state?.nmiCount} tooltip={t("panels.side.tec1Io.nmiCount")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="PC"
          value={state && state.nmiCount ? hex(state.lastNmiPc, 4) : undefined}
          tooltip={t("panels.side.tec1Io.lastNmiPc")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <Separator />
      <DataRow dense>
        {flag("SW3", state?.romA14, t("panels.side.tec1gIo.sw3"))}
        {flag("SW4", state?.romA15, t("panels.side.tec1gIo.sw4"))}
        <SimpleValue
          label="NEXT"
          value={state ? `${state.pendingRomA14 ? 1 : 0}${state.pendingRomA15 ? 1 : 0}` : undefined}
          tooltip={t("panels.side.tec1gIo.pendingSwitches")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="CHIP"
          value={state ? `${state.chipSize / 1024}K` : undefined}
          tooltip={t("panels.side.tec1gIo.chip")}
          valueXclass={regStyles.stateValue}
        />
        <SimpleValue
          label="CLK"
          value={state ? `${state.clockHz.toLocaleString("en")} Hz` : undefined}
          tooltip={t("panels.side.tec1Io.clock")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
    </DataPanel>
  );
};
