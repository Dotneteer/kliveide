import type { IoPortInfo, IoPortMap } from "@common/ioLog/ioLog";

/*
 * The TEC-1G's ports (`dev/research/tec-1g/README.md` §5; `wasm/tec1g/tec1g-ports.c`). U10 decodes 00h-07h with A3-A6
 * low and A7 ignored, so 00h-03h, 05h and 06h answer at 80h-86h too (mask 7Fh); A7 is the LCD's and the GLCD's RS, so
 * 04h/84h and 07h/87h are two devices each (mask FFh). U12 decodes F8h-FFh. A8-A15 are never decoded (the matrix
 * reads them as its rows). The device numbers are the core's (`tec1gDecodePort`), independent of the ports (G3).
 *
 * Names follow MON3's source (`mon3.z80` L16-30: KEYB, DIGITS, SEGS, SYS_INPUT, LCD_INST, LCD_DATA, LED8X8H/V,
 * GLCD_INST/DATA, MATRIX, SYS_CTRL), the board's print where MON3 has none (SIMP is the schematic's).
 */

const U10 = 0x7f;

export const TEC1G_DEVICES = {
  keys: 0,
  digits: 1,
  segs: 2,
  simp: 3,
  lcdInst: 4,
  exp05: 5,
  exp06: 6,
  glcdInst: 7,
  lcdData: 8,
  glcdData: 9,
  selF8: 10,
  matrix: 16,
  sysLatch: 17
} as const;

const selects: IoPortInfo[] = [0, 1, 2, 3, 4, 5].map((i) => ({
  device: TEC1G_DEVICES.selF8 + i,
  port: 0xf8 + i,
  name: `SEL ${(0xf8 + i).toString(16).toUpperCase()}h`,
  write: "connector select (no device on the board)"
}));

export const TEC1G_PORT_MAP: IoPortMap = {
  mask: 0xff,
  // --- JP1 decides what raises /NMI; the core logs the encoder's last code on an NMI row (`tec1gOnNmiAccepted`)
  nmi: { source: "JP1: keypad /KDA or /HALT", value: "key code" },
  ports: [
    {
      device: TEC1G_DEVICES.keys,
      port: 0x00,
      mask: U10,
      name: "KEYB",
      read: "keypad encoder",
      bits: ["key 0", "key 1", "key 2", "key 3", "key 4", "/Fn", "", ""]
    },
    {
      device: TEC1G_DEVICES.digits,
      port: 0x01,
      mask: U10,
      name: "DIGITS",
      write: "digit, serial TX and speaker latch",
      read: "latches the open bus",
      bits: ["digit 0", "digit 1", "digit 2", "digit 3", "digit 4", "digit 5", "TX/disco", "speaker"]
    },
    {
      device: TEC1G_DEVICES.segs,
      port: 0x02,
      mask: U10,
      name: "SEGS",
      write: "segment latch",
      read: "latches the open bus",
      bits: ["a", "f", "g", "b", "dp", "c", "e", "d"]
    },
    {
      device: TEC1G_DEVICES.simp,
      port: 0x03,
      mask: U10,
      name: "SYS_INPUT",
      read: "system input",
      bits: ["CONFIG K", "CONFIG P", "CONFIG E", "EXPAND", "CART", "G.INPUT", "/KDA", "RX"]
    },
    { device: TEC1G_DEVICES.lcdInst, port: 0x04, name: "LCD_INST", read: "LCD busy flag and address", write: "LCD instruction" },
    { device: TEC1G_DEVICES.lcdData, port: 0x84, name: "LCD_DATA", read: "LCD data", write: "LCD data" },
    { device: TEC1G_DEVICES.exp05, port: 0x05, mask: U10, name: "LED8X8H", write: "TEC Expander select (no device on the board)" },
    { device: TEC1G_DEVICES.exp06, port: 0x06, mask: U10, name: "LED8X8V", write: "TEC Expander select (no device on the board)" },
    { device: TEC1G_DEVICES.glcdInst, port: 0x07, name: "GLCD_INST", write: "GLCD card (not fitted)" },
    { device: TEC1G_DEVICES.glcdData, port: 0x87, name: "GLCD_DATA", write: "GLCD card (not fitted)" },
    ...selects,
    {
      device: TEC1G_DEVICES.matrix,
      port: 0xfe,
      name: "MATRIX",
      read: "matrix columns, rows on A8-A15",
      bits: ["col 0", "col 1", "col 2", "col 3", "col 4", "col 5", "col 6", "col 7"]
    },
    {
      device: TEC1G_DEVICES.sysLatch,
      port: 0xff,
      name: "SYS_CTRL",
      write: "system latch",
      read: "latches the open bus",
      bits: ["/SHADOW", "PROTECT", "EXPAND", "FF-D3", "FF-D4", "FF-D5", "FF-D6", "CAPS"]
    }
  ]
};
