/**
 * How host input reaches an emulated machine: the joystick connectors, a pointing device and a light pen.
 *
 * The renderer's hooks (`useEmulatorJoystick`, `useEmulatorMouse`, `useEmulatorLightPen`) find these methods on the running
 * machine by duck typing: a machine with `setJoystickState` takes the joystick bindings, one with
 * `mousePacket` takes the captured mouse, one with `setLightPen` the pointer's place on its screen. What a machine makes of the pins and the packets is its own
 * business (the Next's NextReg `$05` joystick modes, the Timex's AY port, the C64's CIA lines).
 *
 * This file imports nothing, so a renderer hook can type against it without pulling emulation into a
 * WASM machine's import graph - which `test/wasm/zxNext/wasm-next-separation.test.ts` fails on, even for
 * a type import.
 */

/** The host's two joystick sides: the bindings' `left` and `right` (each machine maps them to its ports) */
export type JoystickConnector = "left" | "right";

/**
 * A connector's 12 pins, active high, in the order of an MD (Mega Drive) pad's report
 * (`md6_joystick_connector_x2.vhd` on the Next). An Atari-style stick uses the four directions and fire 1.
 */
export const JOY_RIGHT = 0x001;
export const JOY_LEFT = 0x002;
export const JOY_DOWN = 0x004;
export const JOY_UP = 0x008;
/** Fire 1 (pin 6). */
export const JOY_B = 0x010;
/** Fire 2 (pin 9). */
export const JOY_C = 0x020;
/** MD pads only, from here down. */
export const JOY_A = 0x040;
export const JOY_START = 0x080;
export const JOY_Y = 0x100;
export const JOY_Z = 0x200;
export const JOY_X = 0x400;
export const JOY_MODE = 0x800;

/** Mouse buttons as a packet carries them: 1 = pressed. */
export const MOUSE_LEFT = 0x01;
export const MOUSE_RIGHT = 0x02;
export const MOUSE_MIDDLE = 0x04;

/** A machine with joystick connectors */
export interface IHostJoystickMachine {
  /**
   * Hold exactly these connector bits. The value is the whole pin state, not a change: releasing a
   * direction means sending the word without it.
   */
  setJoystickState(side: JoystickConnector, bits: number): void;
}

/** A machine with a pointing device the host's captured mouse drives */
export interface IHostMouseMachine {
  /**
   * Deliver one mouse report: `buttons` (`MOUSE_*`) are held until the next report names them; `dx` / `dy`
   * are **right and up positive**, so a host that works in screen coordinates negates Y; `dz` is a wheel
   * delta of -8..7. The host keeps each delta within ±63 and splits a larger movement across reports.
   */
  mousePacket(buttons: number, dx: number, dy: number, dz: number): void;

  /**
   * How many times software has read the pointing device since power-on, if the machine knows: rising
   * means a program draws its own pointer, so the host hides its indicator.
   */
  mousePortReadCount?(): number;

  /** What the machine multiplies each delta by before using it, if not 1 (the host's indicator follows it) */
  mouseDeltaScale?(): number;
}

/** Where the host's pointer is over the machine's picture, as fractions of its width and height, 0 to below 1 */
export type HostLightPen = { x: number; y: number; /** The left mouse button is down */ pressed: boolean };

/** A machine with a light pen, which the host's pointer holds while the mouse is not captured */
export interface IHostLightPenMachine {
  /** The pen's place on the picture; undefined: off the screen */
  setLightPen(pen: HostLightPen | undefined): void;
}
