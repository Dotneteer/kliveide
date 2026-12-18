import { useState } from "react";

import { Separator } from "@renderer/controls/layout/Separator";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import type { Tec1IoState } from "@common/messaging/EmuApi";
import { Bit8Value, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { useT } from "@common/i18n/useT";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

/** The digits port 1's bits 0-5 light, counted from the left as on the board: bit 5 is the leftmost */
function litDigits(digits: number): string {
  const bits = digits & 0x3f;
  if (bits === 0) return "-";
  return [5, 4, 3, 2, 1, 0]
    .filter((b) => (bits >> b) & 1)
    .map((b) => String(5 - b + 1))
    .join(",");
}

const hex = (n: number, digits: number) => `${n.toString(16).toUpperCase().padStart(digits, "0")}h`;

/**
 * The TEC-1's ports (`dev/plans/TEC1_PLAN.md` §6): the digit and speaker latch (port 1) and the segment latch
 * (port 2) with when each was last strobed, port 0 as the CPU would read it now (the key code, Shift, the JMON
 * resistor's /DA) and the encoder's DA, the keypad's NMIs, MON SELECT, the decoder's mask and the clock. The
 * segment bits are the board's wiring (a0 f1 g2 b3 dp4 c5 e6 d7, RP §5).
 */
export const Tec1IoPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<Tec1IoState>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getTec1IoState()));

  const seg = state?.segments;
  const digits = state?.digits;
  const keys = state?.keys;
  const bit = (v: number | undefined, n: number) => (v === undefined ? undefined : ((v >> n) & 1) !== 0);
  const segment = (name: string, n: number) => (
    <FlagValue key={name} label={name} value={bit(seg, n)} tooltip={t("panels.side.tec1Io.segment")} iconFill={VALUE_FILL} />
  );

  return (
    <DataPanel autoHeight>
      <DataRow dense>
        <Bit8Value label="01h" value={digits} tooltip={t("panels.side.tec1Io.digits")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="AT"
          value={state ? `${state.digitsWriteFrame}:${state.digitsWriteTact}` : undefined}
          tooltip={t("panels.side.tec1Io.lastWrite")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="DIG"
          value={digits === undefined ? undefined : litDigits(digits)}
          tooltip={t("panels.side.tec1Io.digit")}
          valueXclass={regStyles.stateValue}
        />
        <FlagValue label="SPK" value={bit(digits, 7)} tooltip={t("panels.side.tec1Io.speaker")} iconFill={VALUE_FILL} />
      </DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value label="02h" value={seg} tooltip={t("panels.side.tec1Io.segments")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="AT"
          value={state ? `${state.segmentsWriteFrame}:${state.segmentsWriteTact}` : undefined}
          tooltip={t("panels.side.tec1Io.lastWrite")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>{[segment("a", 0), segment("b", 3), segment("c", 5), segment("d", 7)]}</DataRow>
      <DataRow dense>{[segment("e", 6), segment("f", 1), segment("g", 2), segment("dp", 4)]}</DataRow>
      <Separator />
      <DataRow dense>
        <Bit8Value label="00h" value={keys} tooltip={t("panels.side.tec1Io.keys")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="KEY"
          value={keys === undefined ? undefined : hex(keys & 0x1f, 2)}
          tooltip={t("panels.side.tec1Io.keyCode")}
          valueXclass={regStyles.stateValue}
        />
        <FlagValue label="DA" value={state?.da} tooltip={t("panels.side.tec1Io.da")} iconFill={VALUE_FILL} />
        <FlagValue label="SHF" value={keys === undefined ? undefined : !bit(keys, 5)} tooltip={t("panels.side.tec1Io.shift")} iconFill={VALUE_FILL} />
      </DataRow>
      <Separator />
      <DataRow dense>
        <SimpleValue label="NMI" value={state?.nmiCount} tooltip={t("panels.side.tec1Io.nmiCount")} valueXclass={regStyles.stateValue} />
        <SimpleValue
          label="AT"
          value={state && state.nmiCount ? `${state.lastNmiFrame}:${state.lastNmiTact}` : undefined}
          tooltip={t("panels.side.tec1Io.lastNmi")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="PC"
          value={state && state.nmiCount ? hex(state.lastNmiPc, 4) : undefined}
          tooltip={t("panels.side.tec1Io.lastNmiPc")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <Separator />
      <DataRow dense>
        <SimpleValue
          label="CLK"
          value={state ? `${state.clockHz.toLocaleString("en")} Hz` : undefined}
          tooltip={t("panels.side.tec1Io.clock")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="MASK"
          value={state ? hex(state.portMask, 2) : undefined}
          tooltip={t("panels.side.tec1Io.portMask")}
          valueXclass={regStyles.stateValue}
        />
        <FlagValue label="SEL" value={state?.monSelect} tooltip={t("panels.side.tec1Io.monSelect")} iconFill={VALUE_FILL} />
      </DataRow>
    </DataPanel>
  );
};
