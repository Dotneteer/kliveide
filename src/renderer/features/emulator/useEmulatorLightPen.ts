import { type MutableRefObject, useEffect } from "react";

import type { IHostLightPenMachine } from "@emu/machines/IHostInputMachine";
import type { IMachineController } from "@renderer/abstractions/IMachineController";

/**
 * Holds the machine's light pen where the host pointer is over its screen (`IHostLightPenMachine`): a pen points at a
 * place, so it takes the pointer's position and needs no captured mouse. While the mouse is captured there is no
 * position, and the pen is off the screen.
 *
 * It listens on the document, not on the canvas: the overlays above the canvas would hide it, and a machine without a
 * screen has none. A machine without a light pen gets nothing.
 */
export function useEmulatorLightPen(
  screenRef: MutableRefObject<HTMLElement | undefined | null>,
  controllerRef: MutableRefObject<IMachineController>
): void {
  useEffect(() => {
    const penMachine = (): IHostLightPenMachine | undefined => {
      const machine = controllerRef.current?.machine as Partial<IHostLightPenMachine> | undefined;
      return typeof machine?.setLightPen === "function" ? (machine as IHostLightPenMachine) : undefined;
    };

    const onPointer = (e: MouseEvent): void => {
      const machine = penMachine();
      const bounds = screenRef.current?.getBoundingClientRect();
      if (!machine || !bounds?.width || !bounds.height) return;
      const x = (e.clientX - bounds.left) / bounds.width;
      const y = (e.clientY - bounds.top) / bounds.height;
      const over = !document.pointerLockElement && x >= 0 && x < 1 && y >= 0 && y < 1;
      if (over) machine.setLightPen({ x, y, pressed: (e.buttons & 1) !== 0 });
      else machine.setLightPen(undefined);
    };
    const onGone = (): void => penMachine()?.setLightPen(undefined);

    document.addEventListener("mousemove", onPointer);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("mouseup", onPointer);
    document.addEventListener("pointerlockchange", onGone);
    document.documentElement.addEventListener("mouseleave", onGone);
    window.addEventListener("blur", onGone);
    return () => {
      document.removeEventListener("mousemove", onPointer);
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("mouseup", onPointer);
      document.removeEventListener("pointerlockchange", onGone);
      document.documentElement.removeEventListener("mouseleave", onGone);
      window.removeEventListener("blur", onGone);
    };
  }, [controllerRef, screenRef]);
}
