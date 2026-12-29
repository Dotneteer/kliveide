/*
 * What the VIC-20's control port can have plugged in (`dev/plans/commodore/VIC20.md` step 9g), shared by the machine and
 * the Machine menu. This module imports nothing, so the main process's menu does not pull the machine or its core in.
 */

/** The devices of `MC_VIC20_PORT_DEVICE` */
export type Vic20PortDevice = "joystick" | "paddles" | "lightpen" | "none";
export const VIC20_PORT_DEVICES: readonly Vic20PortDevice[] = ["joystick", "paddles", "lightpen", "none"];

/** A configuration value as a device: anything unknown (or absent) is the default, a joystick */
export function vic20PortDevice(value: unknown): Vic20PortDevice {
  return (VIC20_PORT_DEVICES as readonly unknown[]).includes(value) ? (value as Vic20PortDevice) : "joystick";
}
