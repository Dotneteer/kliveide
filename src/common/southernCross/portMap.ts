import type { IoPortMap } from "@common/ioLog/ioLog";

/*
 * The Southern Cross's ports (`dev/research/southern-cross/README.md` §5; `wasm/sc/sc-ports.c`): IC3
 * decodes A0-A2 when A7 = 1 and A6 = 0, so the mask is C7h and each port answers at eight addresses in
 * 80h-BFh, whatever the upper byte. The device numbers are the core's (`scDecodePort`). The names are
 * the board's terms, as the schematic prints them.
 */
export const SC_PORT_MAP: IoPortMap = {
  mask: 0xc7,
  ports: [
    { device: 0, port: 0x80, name: "IO0" },
    { device: 1, port: 0x81, name: "IO1" },
    { device: 2, port: 0x82, name: "IO2" },
    { device: 3, port: 0x83, name: "IO3" },
    {
      device: 4,
      port: 0x84,
      name: "DISPLAY",
      write: "segment latch",
      read: "latches the open bus",
      bits: ["a", "b", "c", "d", "e", "f", "g", "dp"]
    },
    {
      device: 5,
      port: 0x85,
      name: "SCAN",
      write: "digit, TX and speaker latch",
      read: "latches the open bus",
      bits: ["digit 0", "digit 1", "digit 2", "digit 3", "digit 4", "digit 5", "TX", "speaker"]
    },
    {
      device: 6,
      port: 0x86,
      name: "KEYS",
      read: "keypad buffer",
      bits: ["key 0", "key 1", "key 2", "key 3", "key 4", "DA", "", "RX"]
    },
    { device: 7, port: 0x87, name: "IO7" }
  ]
};
