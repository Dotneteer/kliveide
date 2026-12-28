import { useEffect, useRef, useState } from "react";

import { useT } from "@common/i18n/useT";
import type { Rc2014WasmV2Machine } from "@emu/machines/rc2014/Rc2014WasmV2Machine";
import styles from "./BoardStrip.module.scss";

/** Bit 7 on the left, as a byte is written */
const BITS = [7, 6, 5, 4, 3, 2, 1, 0];
/** The module's LEDs in the core's lights: bit 0 is the fourth one (`rc2014-lights.c`) */
const FIRST_LIGHT = 3;
/** How often the LEDs are drawn, in ms: the core's 50 frames a second */
const DRAW_MS = 20;

/**
 * The Digital I/O module at port 0 (`dev/plans/RC2014_PLAN.md` §3.8): a program lights the LEDs with an `OUT` and reads the
 * buttons with an `IN`. A button is down while the mouse holds it; Shift+click keeps it down until the next click. The
 * buttons are the core's own state, so a state file and Step Back carry them.
 */
export const Rc2014DigitalIo = ({ machine }: { machine: Rc2014WasmV2Machine }) => {
  const t = useT();
  const glows = useRef<(HTMLSpanElement | null)[]>([]);
  const [buttons, setButtons] = useState(0);

  useEffect(() => {
    const draw = () => {
      setButtons(machine.getDigitalButtons() ?? 0);
      const levels = machine.getIndicatorBuffer?.();
      for (const bit of BITS) {
        const glow = glows.current[bit];
        const opacity = String((levels?.[FIRST_LIGHT + bit] ?? 0) / 255);
        if (glow && glow.style.opacity !== opacity) glow.style.opacity = opacity;
      }
    };
    draw();
    const id = setInterval(draw, DRAW_MS);
    return () => clearInterval(id);
  }, [machine]);

  const hold = (bit: number, down: boolean) => {
    machine.setDigitalButton(bit, down);
    setButtons(machine.getDigitalButtons() ?? 0);
  };
  // --- The button a Shift+click keeps down: its release is not the end of it
  const kept = useRef<number>();

  return (
    <div
      className={`${styles.strip} ${styles.byteRows}`}
      data-testid="rc2014-digital-io"
      onMouseDown={(e) => e.preventDefault()}
    >
      <span className={styles.caption}>OUT</span>
      {BITS.map((bit) => (
        <span
          key={`led${bit}`}
          className={styles.led}
          title={t("emu.rc2014.strip.led", { bit })}
          data-testid={`rc2014-led-${bit}`}
        >
          <span className={styles.glow} ref={(el) => (glows.current[bit] = el)} />
        </span>
      ))}
      <span className={styles.caption}>IN</span>
      {BITS.map((bit) => {
        const down = ((buttons >> bit) & 1) !== 0;
        return (
          <button
            key={`button${bit}`}
            type="button"
            className={styles.key}
            aria-pressed={down}
            title={t("emu.rc2014.strip.button", { bit })}
            data-testid={`rc2014-button-${bit}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              kept.current = e.shiftKey && !down ? bit : undefined;
              hold(bit, !(e.shiftKey && down));
            }}
            onPointerUp={() => kept.current !== bit && hold(bit, false)}
            onPointerCancel={() => kept.current !== bit && hold(bit, false)}
          >
            {bit}
          </button>
        );
      })}
    </div>
  );
};
