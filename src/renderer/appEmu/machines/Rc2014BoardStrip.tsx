import { useEffect, useState } from "react";

import { MachineControllerState } from "@abstractions/MachineControllerState";
import { useT } from "@common/i18n/useT";
import { Rc2014KeyCode } from "@emu/machines/rc2014/Rc2014KeyCode";
import type { Rc2014RomName, Rc2014WasmV2Machine } from "@emu/machines/rc2014/Rc2014WasmV2Machine";
import { rc2014HasPageRegister } from "@emu/machines/rc2014/rc2014Profiles";
import type { IAnyMachine } from "@renderer/abstractions/IAnyMachine";
import { useSelector } from "@renderer/core/RendererProvider";
import { type BoardLight, BoardLights, BoardStripRow } from "./BoardStrip";
import styles from "./BoardStrip.module.scss";
import { Rc2014DigitalIo } from "./Rc2014DigitalIo";

/** The first of the core's lights (`rc2014-lights.c`); the Digital I/O module has the others */
const HALT: BoardLight = { name: "HALT", title: "emu.rc2014.strip.halt" };
const PLAIN_LIGHTS: readonly BoardLight[] = [HALT];
const CARD_LIGHTS: readonly BoardLight[] = [HALT, { name: "CF", title: "emu.rc2014.strip.cf" }];
const PAGED_LIGHTS: readonly BoardLight[] = [
  ...CARD_LIGHTS,
  { name: "RAM", title: "emu.rc2014.strip.page" }
];

/** How often the strip looks at the ROM window and the module, in ms: they change at a RESET or a menu command */
const STATE_MS = 100;

/**
 * The RC2014's lights and its RESET button under the terminal (`dev/plans/RC2014_PLAN.md` §3.8, D13), with what the ROM
 * window holds, and the Digital I/O module when it is plugged in. An empty ROM socket says what the machine needs (§3.6).
 */
export const Rc2014BoardStrip = ({ machine: anyMachine }: { machine: IAnyMachine }) => {
  const t = useT();
  const machine = anyMachine as unknown as Rc2014WasmV2Machine;
  const running = useSelector((s) => s.emulatorState?.machineState) === MachineControllerState.Running;
  const [rom, setRom] = useState<Rc2014RomName>();
  const [digitalIo, setDigitalIo] = useState(false);

  useEffect(() => {
    const look = () => {
      const now = machine.romName;
      setRom((old) => (JSON.stringify(old) === JSON.stringify(now) ? old : now));
      setDigitalIo(machine.getDigitalButtons() !== undefined);
    };
    look();
    const id = setInterval(look, STATE_MS);
    return () => clearInterval(id);
  }, [machine]);

  return (
    <div className={styles.board}>
      <BoardStripRow testId="rc2014-board-strip">
        <BoardLights machine={anyMachine} lights={rc2014HasPageRegister(machine.profile.memory) ? PAGED_LIGHTS : machine.profile.compactFlash ? CARD_LIGHTS : PLAIN_LIGHTS} testIdPrefix="rc2014-light" />
        {rom ? (
          <span className={styles.light} title={t("emu.rc2014.strip.rom")} data-testid="rc2014-rom-name">
            <span className={styles.caption}>ROM</span>
            {"key" in rom ? t(rom.key) : "file" in rom ? rom.file : t("emu.rc2014.strip.bank", { bank: rom.bank })}
          </span>
        ) : (
          <span className={styles.notice} data-testid="rc2014-rom-notice">{t(machine.profile.runsMonitor ? "emu.rc2014.romMissing" : "emu.rc2014.romMissingZed")}</span>
        )}
        <span className={styles.gap} />
        <button
          type="button"
          className={styles.key}
          disabled={!running}
          title={t("emu.rc2014.strip.reset")}
          onClick={() => machine.setKeyStatus(Rc2014KeyCode.Reset, true)}
        >
          RESET
        </button>
      </BoardStripRow>
      {digitalIo && <Rc2014DigitalIo machine={machine} />}
    </div>
  );
};
