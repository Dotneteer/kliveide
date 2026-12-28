import { useState } from "react";

import { Separator } from "@renderer/controls/layout/Separator";
import { Secondary } from "@renderer/controls/layout/Secondary";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import type { Rc2014State } from "@common/messaging/EmuApi";
import { CF_ERROR_BITS, CF_STATUS_BITS } from "@common/rc2014/cfRegisters";
import { setBitNames } from "@common/ioLog/ioLog";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import { FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { useT } from "@common/i18n/useT";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

/**
 * What the RC2014's CPU sees (`dev/plans/RC2014_PLAN.md` §6): the paging, each part of the 64K, and the Compact Flash card's
 * registers. The names of the partitions and of the card's bits are not translated; no read has a side effect.
 */
export const Rc2014MemoryPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<Rc2014State>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getRc2014State()));

  const memory = state?.memory;
  const card = state?.card;
  const value = (label: string, shown: string | number | undefined, tooltip: string) => (
    <SimpleValue label={label} value={shown} tooltip={tooltip} valueXclass={regStyles.stateValue} />
  );
  const flag = (label: string, on: boolean | undefined, tooltip: string) => (
    <FlagValue label={label} value={on} tooltip={tooltip} iconFill={VALUE_FILL} />
  );
  const bits = (label: string, names: string[], byte: number, tooltip: string) => (
    <DataRow dense>
      <SimpleValue
        label={label}
        value={`${toHexa2(byte)} ${setBitNames({ bits: names }, byte).join(" ")}`}
        tooltip={tooltip}
        valueXclass={regStyles.stateValue}
        fullWidth
      />
    </DataRow>
  );

  return (
    <DataPanel autoHeight>
      {memory?.page !== undefined && (
        <DataRow dense>
          {flag("PAGE", memory.page, t(memory.windows ? "panels.side.rc2014Memory.paging" : "panels.side.rc2014Memory.page"))}
        </DataRow>
      )}
      {memory && !memory.windows && (
        <DataRow dense>
          {value("BANK", memory.romBank, t("panels.side.rc2014Memory.bank"))}
          {value("ROM", `${memory.romPages * 8}K`, t("panels.side.rc2014Memory.window"))}
        </DataRow>
      )}
      {memory?.windows && (
        <>
          <DataRow dense>
            {[0, 1].map((w) => (
              <SimpleValue
                key={w}
                label={`PG${w}`}
                value={toHexa2(memory.windows[w])}
                tooltip={t("panels.side.rc2014Memory.number")}
                valueXclass={regStyles.stateValue}
              />
            ))}
          </DataRow>
          <DataRow dense>
            {[2, 3].map((w) => (
              <SimpleValue
                key={w}
                label={`PG${w}`}
                value={toHexa2(memory.windows[w])}
                tooltip={t("panels.side.rc2014Memory.number")}
                valueXclass={regStyles.stateValue}
              />
            ))}
          </DataRow>
        </>
      )}
      <Separator />
      {memory?.map.map(({ start, end, label }) => (
        <DataRow dense key={start}>
          <SimpleValue
            label={toHexa4(start)}
            value={label ?? "-"}
            tooltip={
              label
                ? t("panels.side.rc2014Memory.part", { start: toHexa4(start), end: toHexa4(end), partition: label })
                : t("panels.side.rc2014Memory.nothing", { start: toHexa4(start), end: toHexa4(end) })
            }
            valueXclass={regStyles.stateValue}
          />
        </DataRow>
      ))}
      {card && (
        <>
          <Separator />
          <DataRow>
            <Secondary text={t("panels.side.rc2014Memory.card")} />
          </DataRow>
          <DataRow dense>
            {flag("CARD", card.sectors > 0, t("panels.side.rc2014Memory.present"))}
            {flag("PROT", card.isProtected, t("panels.side.rc2014Memory.protected"))}
          </DataRow>
          <DataRow dense>
            {value("LBA", card.lba, t("panels.side.rc2014Memory.lba"))}
            {value("CNT", card.count, t("panels.side.rc2014Memory.count"))}
          </DataRow>
          <DataRow dense>
            {value("POS", card.position, t("panels.side.rc2014Memory.position"))}
            {flag("8BIT", card.eightBit, t("panels.side.rc2014Memory.eightBit"))}
          </DataRow>
          {bits("STAT", CF_STATUS_BITS, card.status, t("panels.side.rc2014Memory.status"))}
          {bits("ERR", CF_ERROR_BITS, card.error, t("panels.side.rc2014Memory.error"))}
        </>
      )}
    </DataPanel>
  );
};
