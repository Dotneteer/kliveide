import type { IoOperation, IoPortMap } from "@common/ioLog/ioLog";
import { IOS_DEVICE_SERIAL_RX, IOS_DEVICE_STORE, IOS_NO_OPERATION, IOS_OPERATIONS } from "./iosOperations";

/*
 * The Z80-MBC2's ports (`dev/research/z80-mbc2/README.md` §5.1): A0 alone tells them apart, so every even port is EXECUTE and
 * every odd one STORE (an OUT) or SERIAL RX (an IN). The port says little, so the core logs the operation as the device
 * of an EXECUTE access, and the I/O log names the row by it (`IoPortMap.operations`, plan G2).
 */

/** What a STORE's byte is: an operation's name */
const OPERATION_NAMES = Object.fromEntries(IOS_OPERATIONS.map((op) => [op.code, op.name]));

/** READSECT and WRITESECT: one row for a sector of 512 bytes, 32 to a track (RP §6.2) */
const SECTORS_PER_TRACK = 32;

export const MBC2_PORT_MAP: IoPortMap = {
  mask: 0x01,
  ports: [
    {
      device: IOS_DEVICE_STORE,
      port: 0x01,
      name: "STORE",
      write: "stores the IOS operation to run",
      readName: "SERIAL RX",
      read: "a received character, FFh if none",
      values: OPERATION_NAMES
    },
    {
      device: IOS_DEVICE_SERIAL_RX + 1,
      port: 0x00,
      name: "EXECUTE",
      write: "a data byte for the stored operation",
      read: "a data byte from the stored operation"
    }
  ],
  operations: [
    { device: IOS_DEVICE_STORE, name: "STORE", effect: "the operation to run", values: OPERATION_NAMES },
    { device: IOS_DEVICE_SERIAL_RX, name: "SERIAL RX", effect: "a received character, FFh if none", text: true },
    { device: IOS_NO_OPERATION, name: "EXECUTE", effect: "no operation is stored" },
    ...IOS_OPERATIONS.map(
      ({ code, name, effect, bits, text, values, bytes }): IoOperation => ({
        device: code,
        name,
        effect,
        bits,
        text,
        values,
        block: bytes === 512 ? { bytes, perTrack: SECTORS_PER_TRACK } : undefined
      })
    )
  ]
};
