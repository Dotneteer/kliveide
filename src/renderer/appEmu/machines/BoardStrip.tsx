import { useEffect, useRef, type ReactNode } from "react";

import type { MessageKey } from "@common/i18n/keys.generated";
import { useT } from "@common/i18n/useT";
import type { IAnyMachine } from "@renderer/abstractions/IAnyMachine";
import styles from "./BoardStrip.module.scss";

/*
 * The parts of a board strip: the lights and buttons of a Z80 board whose screen is a terminal, under that screen. The
 * Z80-MBC2's is `Mbc2BoardStrip.tsx`, the RC2014's `Rc2014BoardStrip.tsx`.
 */

/** A light: the name printed on the board and what it says */
export type BoardLight = { name: string; title: MessageKey };

/** How often the lights are drawn, in ms: about the core's 50 frames a second */
const LIGHTS_MS = 20;

/** One row of lights and buttons. A click must not take the keyboard from the terminal, so the focus never moves */
export const BoardStripRow = ({ testId, children }: { testId: string; children: ReactNode }) => (
  <div className={styles.strip} data-testid={testId} onMouseDown={(e) => e.preventDefault()}>
    {children}
  </div>
);

/** The board's lights in the core's order. The core integrates each light's lit time (`indicators.c`) */
export const BoardLights = ({
  machine,
  lights,
  testIdPrefix
}: {
  machine: IAnyMachine;
  lights: readonly BoardLight[];
  testIdPrefix: string;
}) => {
  const t = useT();
  const glows = useRef<(HTMLSpanElement | null)[]>([]);

  // --- Drawn straight into the elements: 50 changes a second are no business of React's
  useEffect(() => {
    const draw = () => {
      const levels = machine.getIndicatorBuffer?.();
      lights.forEach((_, i) => {
        const glow = glows.current[i];
        const opacity = String((levels?.[i] ?? 0) / 255);
        if (glow && glow.style.opacity !== opacity) glow.style.opacity = opacity;
      });
    };
    draw();
    const id = setInterval(draw, LIGHTS_MS);
    return () => clearInterval(id);
  }, [machine, lights]);

  return (
    <>
      {lights.map(({ name, title }, i) => (
        <span key={name} className={styles.light} title={t(title)} data-testid={`${testIdPrefix}-${name}`}>
          <span className={styles.led}>
            <span className={styles.glow} ref={(el) => (glows.current[i] = el)} />
          </span>
          {name}
        </span>
      ))}
    </>
  );
};
