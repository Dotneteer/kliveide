import type { MachineMenuRenderer } from "@common/machines/info-types";

import { SETTING_EMU_SC_LATCH_VIEW, SETTING_EMU_SC_SLOW_CLOCK } from "@common/settings/setting-const";
import { createBooleanSettingsMenu } from "@main/menus/menu-utils";
import { t } from "@common/i18n/i18n";
import { getIdeApi } from "@messaging/MainToIdeMessenger";

/**
 * The Southern Cross's hardware items (`dev/plans/SOUTHERN_CROSS_PLAN.md` D5, §3.2): the FAST/SLOW clock
 * switch, and the front panel's latch view, which shows what the latches light at this instant instead
 * of what the eye sees of the scan (most useful on a paused machine). The RESET key is on the front panel
 * itself, and the IDE's Reset presses it too. The I/O Log document lists every port access (§3.6).
 */
export const scHardwareRenderer: MachineMenuRenderer = () => [
  { type: "separator" },
  createBooleanSettingsMenu(SETTING_EMU_SC_SLOW_CLOCK, { label: t("menu.scross.slowClock") }) as any,
  createBooleanSettingsMenu(SETTING_EMU_SC_LATCH_VIEW, { label: t("menu.scross.latchView") }) as any,
  { type: "separator" },
  {
    id: "scross_io_log",
    label: t("menu.scross.ioLog"),
    click: async () => {
      await getIdeApi().executeCommand("show-io-log");
    }
  }
];
