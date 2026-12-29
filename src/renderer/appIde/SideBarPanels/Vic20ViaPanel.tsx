import { useState } from "react";
import { HistoryPresentBanner } from "../debugger/history/HistoryPresentBanner";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useT } from "@common/i18n/useT";
import { Segmented } from "@renderer/features/memoryMap/FrameControls";
import { Separator } from "@renderer/controls/layout/Separator";
import { DataPanel, DataRow, EmptyState } from "@renderer/controls/data";
import type { CbmViaDebugState } from "@emu/machines/commodore/cbmViaState";
import { CbmViaSections } from "./CbmViaSections";

/**
 * The VIC-20's two VIAs (`dev/plans/commodore/VIC20.md`, step 9l), one at a time, drawn as the drive panel draws a
 * drive's. Read without side effects: the panel never clears an interrupt flag.
 */
export const Vic20ViaPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [index, setIndex] = useState(0);
  const [state, setState] = useState<CbmViaDebugState>(null);

  // --- The listener's callback is renewed every render, so it reads the VIA selected now
  useEmuStateListener(emuApi, async () => setState(await emuApi.getVic20ViaState(index)));
  const select = (via: number) => {
    setIndex(via);
    void emuApi.getVic20ViaState(via).then(setState);
  };

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="vic20Via" />
      <DataRow dense>
        <Segmented
          label={t("panels.side.vic20Via.selectorLabel")}
          value={index}
          options={[
            { value: 0, text: "VIA 1", title: t("panels.side.vic20Via.via1") },
            { value: 1, text: "VIA 2", title: t("panels.side.vic20Via.via2") }
          ]}
          onChange={select}
        />
      </DataRow>
      <Separator />
      {state?.number === index + 1 ? (
        <CbmViaSections
          via={state}
          irqLabel={index ? "IRQ" : "NMI"}
          irqTooltip={index ? "panels.side.vic20Via.irqIrq" : "panels.side.vic20Via.irqNmi"}
        />
      ) : (
        <EmptyState message={t("panels.side.vic20Via.notAvailable")} />
      )}
    </DataPanel>
  );
};
