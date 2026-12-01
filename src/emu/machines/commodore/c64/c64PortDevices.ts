/*
 * The C64's control-port devices (`dev/plans/commodore/C64.md` §5), shared by the machine and the Machine menu.
 * This module imports nothing, so the main process's menu does not pull the machine or its core in.
 */

/** What a control port can have plugged in (`MC_C64_PORT1_DEVICE`, `MC_C64_PORT2_DEVICE`) */
export type C64PortDevice = "joystick" | "paddles" | "mouse" | "none";
export const C64_PORT_DEVICES: readonly C64PortDevice[] = ["joystick", "paddles", "mouse", "none"];

/** A configuration value as a device: anything unknown (or absent) is the default, a joystick */
export function c64PortDevice(value: unknown): C64PortDevice {
  return (C64_PORT_DEVICES as readonly unknown[]).includes(value) ? (value as C64PortDevice) : "joystick";
}

/**
 * The count a 1351 makes the SID latch for a position (1351 guide, C64_SYSTEM.md §4.4): the position modulo
 * 64 in bits 6-1, bit 0 (the noise bit) 0, and bit 7 chosen to keep the count in $40-$BF, the mouse's range,
 * so a still mouse at the wrap reads $7E/$80 as the guide's "between $7F and $80"
 */
export function c1351Count(position: number): number {
  const bits = ((((position % 64) + 64) % 64) << 1) & 0x7e;
  return bits < 0x40 ? bits | 0x80 : bits;
}
