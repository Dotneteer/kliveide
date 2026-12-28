import { useEffect } from "react";

import { MachineControllerState } from "@abstractions/MachineControllerState";
import { useT } from "@common/i18n/useT";
import { Mbc2KeyCode } from "@emu/machines/mbc2/Mbc2KeyCode";
import type { Mbc2WasmV2Machine } from "@emu/machines/mbc2/Mbc2WasmV2Machine";
import type { IAnyMachine } from "@renderer/abstractions/IAnyMachine";
import { useSelector } from "@renderer/core/RendererProvider";
import { type BoardLight, BoardLights, BoardStripRow } from "./BoardStrip";
import styles from "./BoardStrip.module.scss";
import { Mbc2GpioPanel } from "./Mbc2GpioPanel";

/** The board's lights in the core's order (`mbc2-lights.c`), by the names printed on the board */
const LIGHTS: readonly BoardLight[] = [
  { name: "HALT", title: "emu.mbc2.light.halt" },
  { name: "IO_OP", title: "emu.mbc2.light.ioOp" },
  { name: "IOS", title: "emu.mbc2.light.ios" },
  { name: "USER", title: "emu.mbc2.light.user" },
  { name: "SD", title: "emu.mbc2.light.sd" }
];

/**
 * The Z80-MBC2's lights and buttons under its screen (`dev/plans/Z80_MBC2_PLAN.md` §3.8, D12). The core integrates each
 * light's lit time (`indicators.c`), so IO_OP glows by how much I/O the program does.
 */
export const Mbc2BoardStrip = ({ machine }: { machine: IAnyMachine }) => {
  const t = useT();
  const running =
    useSelector((s) => s.emulatorState?.machineState) === MachineControllerState.Running;

  const user = (down: boolean) => machine.setKeyStatus(Mbc2KeyCode.User, down);
  // --- A key held while the machine stops is let go
  useEffect(() => {
    if (!running) machine.setKeyStatus(Mbc2KeyCode.User, false);
  }, [machine, running]);

  return (
    <div className={styles.board}>
      <BoardStripRow testId="mbc2-board-strip">
        <BoardLights machine={machine} lights={LIGHTS} testIdPrefix="mbc2-light" />
        <span className={styles.gap} />
        <button
          type="button"
          className={styles.key}
          disabled={!running}
          title={t("emu.mbc2.key.user")}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            user(true);
          }}
          onPointerUp={() => user(false)}
          onPointerCancel={() => user(false)}
        >
          USER
        </button>
        <button
          type="button"
          className={styles.key}
          disabled={!running}
          title={t("emu.mbc2.key.reset")}
          onClick={(e) => {
            // --- USER held at a RESET opens IOS's menu: with one mouse, Shift holds USER
            if (e.shiftKey) user(true);
            machine.setKeyStatus(Mbc2KeyCode.Reset, true);
            if (e.shiftKey) user(false);
          }}
        >
          RESET
        </button>
      </BoardStripRow>
      <Mbc2GpioPanel machine={machine as unknown as Mbc2WasmV2Machine} />
    </div>
  );
};
