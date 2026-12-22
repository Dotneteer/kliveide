import type { IoPortMap } from "@common/ioLog/ioLog";
import { IOS_DEVICE_SERIAL_RX, IOS_DEVICE_STORE } from "./iosOperations";

/*
 * The Z80-MBC2's ports (`dev/research/z80-mbc2/README.md` §5.1): A0 alone tells them apart, so every even port is EXECUTE and
 * every odd one STORE (an OUT) or SERIAL RX (an IN). The core logs the operation as the device of an EXECUTE access; the
 * I/O log names it from `iosOperations.ts` in milestone (f) (plan G2).
 */
export const MBC2_PORT_MAP: IoPortMap = {
  mask: 0x01,
  ports: [
    {
      device: IOS_DEVICE_STORE,
      port: 0x01,
      name: "STORE",
      write: "stores the IOS operation to run",
      read: "SERIAL RX: a received character, FFh if none"
    },
    {
      device: IOS_DEVICE_SERIAL_RX + 1,
      port: 0x00,
      name: "EXECUTE",
      write: "a data byte for the stored operation",
      read: "a data byte from the stored operation"
    }
  ]
};
