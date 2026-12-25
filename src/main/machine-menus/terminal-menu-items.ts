import type { MachineMenuItem } from "@common/machines/info-types";
import type { TerminalColor } from "@emu/machines/z80board/terminalScreen";

import { t } from "@common/i18n/i18n";
import { getIdeApi } from "@messaging/MainToIdeMessenger";

/*
 * The menu items of a machine whose screen is a serial terminal (`TerminalBoardWasmMachine`): the Z80-MBC2 and the RC2014.
 * `prefix` starts the items' ids; what a click sets is the machine's own. The texts say "terminal" and "serial line", so
 * both machines use them.
 */

/** The labels, named one by one, so the key check sees them */
const COLOR_LABEL: Record<TerminalColor, () => string> = {
  green: () => t("menu.mbc2.terminal.green"),
  amber: () => t("menu.mbc2.terminal.amber"),
  white: () => t("menu.mbc2.terminal.white")
};

/** What the tube glows in */
export function terminalColorItems(
  prefix: string,
  current: TerminalColor,
  select: (color: TerminalColor) => Promise<void>
): MachineMenuItem[] {
  return (["green", "amber", "white"] as const).map((id) => ({
    id: `${prefix}_terminal_${id}`,
    label: COLOR_LABEL[id](),
    type: "radio" as const,
    checked: current === id,
    click: () => select(id)
  }));
}

/** Backspace sends DEL instead of BS */
export function terminalBackspaceItem(
  prefix: string,
  deletes: boolean,
  select: (sends: "bs" | "del") => Promise<void>
): MachineMenuItem {
  return {
    id: `${prefix}_terminal_backspace`,
    label: t("menu.mbc2.terminal.backspaceDel"),
    type: "checkbox",
    checked: deletes,
    click: () => select(deletes ? "bs" : "del")
  };
}

/** Opens the Serial Terminal document */
export function serialTerminalItem(prefix: string): MachineMenuItem {
  return {
    id: `${prefix}_serial_terminal`,
    label: t("menu.mbc2.serialTerminal"),
    click: async () => {
      await getIdeApi().executeCommand("show-serial-terminal");
    }
  };
}

/** The line loses what comes too fast, as on the board, or waits */
export function serialFlowItem(
  prefix: string,
  none: boolean,
  select: (flow: "none" | "paced") => Promise<void>
): MachineMenuItem {
  return {
    id: `${prefix}_flow`,
    label: t("menu.mbc2.flowNone"),
    type: "checkbox",
    checked: none,
    click: () => select(none ? "paced" : "none")
  };
}
