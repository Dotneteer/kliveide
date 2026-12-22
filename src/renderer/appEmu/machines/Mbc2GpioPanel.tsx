import { useEffect, useRef, useState } from "react";

import { useT } from "@common/i18n/useT";
import type { Mbc2WasmV2Machine } from "@emu/machines/mbc2/Mbc2WasmV2Machine";
import styles from "./Mbc2BoardStrip.module.scss";

/** The pins in the core's order: port A in the low byte (`Mbc2WasmV2Machine.getGpioPanel`) */
const PINS = Array.from({ length: 16 }, (_, i) => `GP${i < 8 ? "A" : "B"}${i & 7}`);

/** How often the pins are drawn, in ms: the core's 50 frames a second */
const PINS_MS = 20;

/**
 * A panel of LEDs and switches on the port expander's 16 pins (`dev/plans/Z80_MBC2_PLAN.md` milestone (g)). An LED shows
 * its pin's level; a switch connects an input pin to ground, so a program sees it only with a pull-up on that pin. The
 * switches are the core's own state, so a state file and Step Back carry them. Absent without the expander, and with the
 * printer adapter, which takes the pins.
 */
export const Mbc2GpioPanel = ({ machine }: { machine: Mbc2WasmV2Machine }) => {
  const t = useT();
  const leds = useRef<(HTMLSpanElement | null)[]>([]);
  // --- The directions and the switches change seldom, so React draws them; the levels go straight into the elements
  const [wiring, setWiring] = useState<{ inputs: number; grounded: number }>();

  useEffect(() => {
    const draw = () => {
      const panel = machine.getGpioPanel?.();
      setWiring((old) =>
        old?.inputs === panel?.inputs && old?.grounded === panel?.grounded
          ? old
          : panel && { inputs: panel.inputs, grounded: panel.grounded }
      );
      if (!panel) return;
      leds.current.forEach((led, i) => {
        const opacity = (panel.pins >> i) & 1 ? "1" : "0";
        if (led && led.style.opacity !== opacity) led.style.opacity = opacity;
      });
    };
    draw();
    const id = setInterval(draw, PINS_MS);
    return () => clearInterval(id);
  }, [machine]);

  if (!wiring) return null;
  return (
    <div
      className={`${styles.strip} ${styles.pins}`}
      data-testid="mbc2-gpio-panel"
      onMouseDown={(e) => e.preventDefault()}
    >
      {[0, 8].map((first) => (
        <span key={first} className={styles.port}>
          {PINS.slice(first, first + 8).map((name, i) => {
            const pin = first + i;
            const input = ((wiring.inputs >> pin) & 1) !== 0;
            const grounded = ((wiring.grounded >> pin) & 1) !== 0;
            return (
              <button
                key={name}
                type="button"
                className={styles.pin}
                aria-pressed={grounded}
                title={t(input ? "emu.mbc2.gpio.input" : "emu.mbc2.gpio.output", { pin: name })}
                data-testid={`mbc2-pin-${name}`}
                onClick={() => machine.toggleGpioSwitch(pin)}
              >
                <span className={styles.led}>
                  <span className={styles.glow} ref={(el) => (leds.current[pin] = el)} />
                </span>
                {name}
                <span className={styles.direction}>{input ? "\u2190" : "\u2192"}</span>
              </button>
            );
          })}
        </span>
      ))}
    </div>
  );
};
