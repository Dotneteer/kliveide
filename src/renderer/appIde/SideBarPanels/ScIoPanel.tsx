import { useState } from "react";

import { Separator } from "@renderer/controls/layout/Separator";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import type { ScIoState } from "@common/messaging/EmuApi";
import { Bit8Value, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { useT } from "@common/i18n/useT";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

/** The digit 85h bits 0-5 light, leftmost first as on the board: 5 is the leftmost */
function litDigit(scan: number): string {
  const bits = scan & 0x3f;
  if (bits === 0) return "-";
  return [5, 4, 3, 2, 1, 0]
    .filter((b) => (bits >> b) & 1)
    .map((b) => String(5 - b + 1))
    .join(",");
}

/**
 * The Southern Cross's ports (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6, D12): the segment latch (84h), the
 * digit, TX and speaker latch (85h) and when each was last written, the keypad buffer (86h) as the CPU
 * would read it now, and the clock. The labels are the board's port names, as in the I/O Log.
 */
export const ScIoPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<ScIoState>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getScIoState()));

  const seg = state?.segments;
  const scan = state?.scan;
  const keys = state?.keys;
  const bit = (v: number | undefined, n: number) => (v === undefined ? undefined : ((v >> n) & 1) !== 0);

  return (
    <DataPanel autoHeight>
      <DataRow dense>
        <Bit8Value label="84h" value={seg} tooltip={t("panels.side.scIo.segments")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="AT"
          value={state ? `${state.segmentsWriteFrame}:${state.segmentsWriteTact}` : undefined}
          tooltip={t("panels.side.scIo.lastWrite")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        {["a", "b", "c", "d"].map((name, i) => (
          <FlagValue key={name} label={name} value={bit(seg, i)} tooltip={t("panels.side.scIo.segment")} iconFill={VALUE_FILL} />
        ))}
      </DataRow>
      <DataRow dense>
        {["e", "f", "g", "dp"].map((name, i) => (
          <FlagValue key={name} label={name} value={bit(seg, i + 4)} tooltip={t("panels.side.scIo.segment")} iconFill={VALUE_FILL} />
        ))}
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value label="85h" value={scan} tooltip={t("panels.side.scIo.scan")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="AT"
          value={state ? `${state.scanWriteFrame}:${state.scanWriteTact}` : undefined}
          tooltip={t("panels.side.scIo.lastWrite")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="DIG"
          value={scan === undefined ? undefined : litDigit(scan)}
          tooltip={t("panels.side.scIo.digit")}
          valueXclass={regStyles.stateValue}
        />
        <FlagValue label="TX" value={bit(scan, 6)} tooltip={t("panels.side.scIo.tx")} iconFill={VALUE_FILL} />
        <FlagValue label="SPK" value={bit(scan, 7)} tooltip={t("panels.side.scIo.speaker")} iconFill={VALUE_FILL} />
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value label="86h" value={keys} tooltip={t("panels.side.scIo.keys")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="KEY"
          value={keys === undefined ? undefined : `${(keys & 0x1f).toString(16).toUpperCase().padStart(2, "0")}h`}
          tooltip={t("panels.side.scIo.keyCode")}
          valueXclass={regStyles.stateValue}
        />
        <FlagValue label="DA" value={bit(keys, 5)} tooltip={t("panels.side.scIo.da")} iconFill={VALUE_FILL} />
        <FlagValue label="RX" value={bit(keys, 7)} tooltip={t("panels.side.scIo.rx")} iconFill={VALUE_FILL} />
      </DataRow>
      <Separator />
      <DataRow dense>
        <SimpleValue
          label="CLK"
          value={state ? `${state.clockHz.toLocaleString("en")} Hz` : undefined}
          tooltip={t("panels.side.scIo.clock")}
          valueXclass={regStyles.stateValue}
        />
        <FlagValue label="SLOW" value={state?.slowClock} tooltip={t("panels.side.scIo.slow")} iconFill={VALUE_FILL} />
      </DataRow>
    </DataPanel>
  );
};
