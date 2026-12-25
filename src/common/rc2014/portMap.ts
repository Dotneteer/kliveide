import type { IoOperation, IoPortInfo, IoPortMap } from "@common/ioLog/ioLog";
import { RC2014_MEMORY, RC2014_SERIAL, rc2014HasPageRegister, rc2014HasUart, type Rc2014Profile, type Rc2014Sound } from "@emu/machines/rc2014/rc2014Profiles";
import { CF_COMMANDS, CF_ERROR_BITS, CF_FEATURES, CF_STATUS_BITS } from "./cfRegisters";
import {
  ACIA_CONTROL_VALUES,
  ACIA_STATUS_BITS,
  SIO_RR0_BITS,
  SIO_RR1_BITS,
  SIO_WRITE_VALUES,
  UART_CAUSE_VALUES,
  UART_LSR_BITS,
  UART_MSR_BITS,
  UART_WRITE_VALUES
} from "./uartRegisters";

/*
 * The RC2014's ports (`dev/research/rc2014/README.md` §5, §7; `wasm/rc2014/rc2014-config.c`). A module decodes the low byte of
 * the address only, and not all of it. A register is another one to a write, and the SIO's control port is the register its
 * pointer chose, so the core logs which one answered: the `operations` below.
 */

/** The device numbers the core logs */
export const RC2014_DEVICES = {
  aciaStatus: 0,
  aciaControl: 1,
  aciaRx: 2,
  aciaTx: 3,
  digitalIn: 4,
  digitalOut: 5,
  romIn: 6,
  pageFlip: 7,
  /** The Zed's page numbers, plus the window */
  zedWindow: 8,
  zedEnable: 12,
  /** The Compact Flash card's registers: plus the offset, plus 8 for a write */
  compactFlash: 0x10,
  /** The SIO's control ports: plus the register's number, plus 8 for channel B, plus 16 for a read */
  sioControl: 0x20,
  /** The SIO's data ports: plus 1 for a write, plus 2 for channel B */
  sioData: 0x40,
  /** The clock module */
  rtcIn: 0x44,
  rtcOut: 0x45,
  /** The sound module; revision 5 selects and reads at one port, which the port decoder names `psgRegister` */
  psgSelect: 0x46,
  psgData: 0x47,
  psgRead: 0x48,
  psgRegister: 0x49,
  /** The 16C550s: plus the register, plus 8 for a write, plus 16 for the second chip */
  uart: 0x50,
  /** Their divisor, which LCR puts in registers 0 and 1: plus the byte, plus 2 for a write, plus 4 for the second chip */
  uartDivisor: 0x70
} as const;

type PortModule = { ports: IoPortInfo[]; operations: IoOperation[] };

const DIGITAL_IO: PortModule = {
  ports: [
    {
      device: RC2014_DEVICES.digitalOut,
      port: 0x00,
      name: "DIGITAL I/O",
      write: "sets the eight LEDs",
      read: "the eight buttons, 1 = pressed"
    }
  ],
  operations: [
    { device: RC2014_DEVICES.digitalIn, name: "DIGITAL I/O", effect: "the eight buttons, 1 = pressed" },
    { device: RC2014_DEVICES.digitalOut, name: "DIGITAL I/O", effect: "sets the eight LEDs" }
  ]
};

/** The 68B50 answers wherever A7 = 1 and A6 = 0, and A0 picks the register (RP §7.1) */
const ACIA_MASK = 0xc1;
const ACIA: PortModule = {
  ports: [
    {
      device: RC2014_DEVICES.aciaControl,
      port: 0x80,
      mask: ACIA_MASK,
      name: "ACIA CONTROL",
      write: "68B50 control",
      readName: "ACIA STATUS",
      read: "68B50 status",
      values: ACIA_CONTROL_VALUES
    },
    {
      device: RC2014_DEVICES.aciaTx,
      port: 0x81,
      mask: ACIA_MASK,
      name: "ACIA DATA",
      write: "sends a character",
      read: "the received character"
    }
  ],
  operations: [
    { device: RC2014_DEVICES.aciaStatus, name: "ACIA STATUS", effect: "68B50 status", bits: ACIA_STATUS_BITS },
    { device: RC2014_DEVICES.aciaControl, name: "ACIA CONTROL", effect: "68B50 control", values: ACIA_CONTROL_VALUES },
    { device: RC2014_DEVICES.aciaRx, name: "ACIA DATA", effect: "the received character", text: true },
    { device: RC2014_DEVICES.aciaTx, name: "ACIA DATA", effect: "sends a character", text: true }
  ]
};

/** 80h-83h, and again at 84h: A2 is not decoded (RP §7.2) */
const SIO_MASK = 0xfb;
const SIO_WRITES = [
  "commands, and the next register",
  "interrupts",
  "the interrupt vector",
  "receiver",
  "format and clock",
  "transmitter and RTS",
  "sync character",
  "sync character"
];
const SIO_READS = ["buffers and pins", "errors", "the interrupt vector", "", "", "", "", ""];

const sioChannels = ["A", "B"].map((name, channel) => {
  const control = RC2014_DEVICES.sioControl + 8 * channel;
  const data = RC2014_DEVICES.sioData + 2 * channel;
  return {
    ports: [
      {
        device: control,
        port: 0x80 + 2 * channel,
        mask: SIO_MASK,
        name: `SIO ${name} CONTROL`,
        write: "a write register",
        read: "a read register"
      },
      {
        device: data + 1,
        port: 0x81 + 2 * channel,
        mask: SIO_MASK,
        name: `SIO ${name} DATA`,
        write: "sends a character",
        read: "the received character"
      }
    ],
    operations: [
      ...SIO_WRITES.map((effect, n) => ({ device: control + n, name: `SIO ${name} WR${n}`, effect, values: SIO_WRITE_VALUES[n] })),
      ...SIO_READS.map((effect, n) => ({
        device: control + 16 + n,
        name: `SIO ${name} RR${n}`,
        effect,
        bits: [SIO_RR0_BITS, SIO_RR1_BITS][n]
      })),
      { device: data, name: `SIO ${name} DATA`, effect: "the received character", text: true },
      { device: data + 1, name: `SIO ${name} DATA`, effect: "sends a character", text: true }
    ]
  };
});
const SIO: PortModule = {
  ports: sioChannels.flatMap((c) => c.ports),
  operations: sioChannels.flatMap((c) => c.operations)
};

/** The 16C550's registers (RP §7.3); two are another one to a write */
const UART_REGISTERS = [
  { name: "DATA", write: "sends a character", read: "the received character" },
  { name: "IER", write: "interrupts", read: "interrupts" },
  { name: "FCR", write: "FIFOs", readName: "IIR", read: "the interrupt's cause" },
  { name: "LCR", write: "format, divisor", read: "format, divisor" },
  { name: "MCR", write: "RTS, autoflow", read: "RTS, autoflow" },
  { name: "LSR", read: "buffers and errors" },
  { name: "MSR", read: "modem pins" },
  { name: "SCRATCH", write: "a byte for the program", read: "a byte for the program" }
];
/** The chips at 80h and 88h. ASSUMED: the second one's place (RP Q12) */
const uart = (chip: number, name: string): PortModule => {
  const device = RC2014_DEVICES.uart + 16 * chip;
  const divisor = RC2014_DEVICES.uartDivisor + 4 * chip;
  return {
    ports: UART_REGISTERS.map((r, n) => ({
      device: device + 8 + n,
      port: 0x80 + 8 * chip + n,
      name: `${name} ${r.name}`,
      write: r.write,
      ...(r.readName && { readName: `${name} ${r.readName}` }),
      read: r.read,
      values: UART_WRITE_VALUES[n]
    })),
    operations: [
      ...UART_REGISTERS.flatMap((r, n) => [
        {
          device: device + n,
          name: `${name} ${r.readName ?? r.name}`,
          effect: r.read,
          text: n === 0,
          bits: { 5: UART_LSR_BITS, 6: UART_MSR_BITS }[n],
          values: n === 2 ? UART_CAUSE_VALUES : UART_WRITE_VALUES[n]
        },
        { device: device + 8 + n, name: `${name} ${r.name}`, effect: r.write ?? "nothing", text: n === 0, values: UART_WRITE_VALUES[n] }
      ]),
      ...["DLL", "DLM"].flatMap((r, n) =>
        [0, 2].map((write) => ({ device: divisor + n + write, name: `${name} ${r}`, effect: `the divisor's ${n ? "high" : "low"} byte` }))
      )
    ]
  };
};

/** The clock module (RP §13): a latch on the chip's three wires */
const RTC_OUT_BITS = ["", "", "", "", "CE", "read", "clock", "data"];
const RTC: PortModule = {
  ports: [{ device: RC2014_DEVICES.rtcOut, port: 0xc0, name: "CLOCK CHIP", write: "the DS1302's wires", read: "bit 0 is its data" }],
  operations: [
    { device: RC2014_DEVICES.rtcIn, name: "CLOCK CHIP", effect: "bit 0 is the DS1302's data" },
    { device: RC2014_DEVICES.rtcOut, name: "CLOCK CHIP", effect: "the DS1302's wires", bits: RTC_OUT_BITS }
  ]
};

/** The YM2149's registers */
const PSG_REGISTERS: Record<number, string> = Object.fromEntries(
  [
    ...["A", "B", "C"].flatMap((c) => [`period ${c} low`, `period ${c} high`]),
    "noise period",
    "mixer",
    ...["A", "B", "C"].map((c) => `volume ${c}`),
    "envelope low",
    "envelope high",
    "envelope shape",
    "port A",
    "port B"
  ].map((name, n) => [n, name])
);
const PSG = {
  select: { device: RC2014_DEVICES.psgSelect, name: "YM2149 REGISTER", effect: "selects a register", values: PSG_REGISTERS },
  data: { device: RC2014_DEVICES.psgData, name: "YM2149 DATA", effect: "sets the register" },
  read: { device: RC2014_DEVICES.psgRead, name: "YM2149 READ", effect: "the selected register" }
};
/** The sound module (RP §14): revision 5's ports leave A2 and A0 out, revision 6 has three */
const sound = (at: Exclude<Rc2014Sound, "none">): PortModule => {
  const base = at === "msx" ? 0xa0 : 0x50;
  const { select, data, read } = PSG;
  return {
    ports:
      at === "rev5"
        ? [
            { device: select.device, port: 0xd8, mask: 0xfa, name: select.name, write: select.effect, readName: read.name, read: read.effect, values: PSG_REGISTERS },
            { device: data.device, port: 0xd0, mask: 0xfa, name: data.name, write: data.effect }
          ]
        : [
            { device: select.device, port: base, name: select.name, write: select.effect, values: PSG_REGISTERS },
            { device: data.device, port: base + 1, name: data.name, write: data.effect },
            { device: read.device, port: base + 2, name: read.name, read: read.effect }
          ],
    operations: [select, data, read]
  };
};

/** What a page number of the Zed is: 00h-1Fh ROM, 20h-3Fh RAM, 40h-7Fh nothing, and bit 7 is not looked at */
const ZED_PAGE_VALUES: Record<number, string> = Object.fromEntries(
  Array.from({ length: 256 }, (_, n) => [n, n & 0x40 ? "nothing" : `${n & 0x20 ? "RAM" : "ROM"} page ${n & 0x1f}`])
);

/** The page register: a read does the same as a write, whatever the byte (RP §5). The Pro's card leaves A7 out */
const pageRegister = (mask: number): PortModule => {
  const registers = [
    { device: RC2014_DEVICES.romIn, port: 0x30, name: "ROM IN", effect: "puts the ROM back at $0000" },
    { device: RC2014_DEVICES.pageFlip, port: 0x38, name: "PAGE FLIP", effect: "swaps the ROM for RAM, or back" }
  ];
  return {
    ports: registers.map(({ effect, ...port }) => ({ ...port, mask, read: effect, write: effect })),
    operations: registers.map(({ device, name, effect }) => ({ device, name, effect }))
  };
};

/**
 * The Compact Flash card's registers (RP §8): name and meaning, and at the offsets where a write is another register, that
 * one's. The Pro's module leaves A7 out
 */
const CF_REGISTERS = [
  { name: "CF DATA", read: "a byte of the sector" },
  { name: "CF FEATURES", write: "for SET FEATURES", readName: "CF ERROR", read: "what went wrong" },
  { name: "CF COUNT", read: "sectors to transfer" },
  { name: "CF LBA 0-7", read: "sector number" },
  { name: "CF LBA 8-15", read: "sector number" },
  { name: "CF LBA 16-23", read: "sector number" },
  { name: "CF LBA 24-27", read: "sector number, drive, LBA mode" },
  { name: "CF COMMAND", write: "starts a command", readName: "CF STATUS", read: "card status" }
];
const compactFlash = (mask: number): PortModule => ({
  ports: CF_REGISTERS.map(({ name, readName, read, write }, n) => ({
    device: RC2014_DEVICES.compactFlash + 8 + n,
    port: 0x10 + n,
    mask,
    name,
    write: write ?? read,
    ...(readName && { readName }),
    read,
    ...(n === 7 && { values: CF_COMMANDS })
  })),
  operations: CF_REGISTERS.flatMap(({ name, readName, read, write }, n) => [
    { device: RC2014_DEVICES.compactFlash + n, name: readName ?? name, effect: read, bits: { 1: CF_ERROR_BITS, 7: CF_STATUS_BITS }[n] },
    { device: RC2014_DEVICES.compactFlash + 8 + n, name, effect: write ?? read, values: { 1: CF_FEATURES, 7: CF_COMMANDS }[n] }
  ])
});

/** The Zed's paging (RP §6): four page numbers at 78h-7Bh, and the latch at 7Ch; A3 is not decoded, and a read does nothing */
const ZED_PAGING: PortModule = (() => {
  const windows = [0, 1, 2, 3].map((n) => ({
    device: RC2014_DEVICES.zedWindow + n,
    port: 0x70 + n,
    mask: 0xf7,
    name: `PAGE ${n}`,
    effect: `16K page at $${(n * 4).toString(16).toUpperCase()}000`,
    values: ZED_PAGE_VALUES
  }));
  const enable = { device: RC2014_DEVICES.zedEnable, port: 0x74, mask: 0xf4, name: "PAGE ENABLE", effect: "paging on or off", values: { 0: "off", 1: "on" } };
  const all = [...windows, enable];
  return {
    ports: all.map(({ effect, ...port }) => ({ ...port, write: effect })),
    operations: all.map(({ device, name, effect, values }) => ({ device, name, effect, values }))
  };
})();

/** The ports of a kit with the modules plugged in beside it */
export function rc2014PortMapOf(
  kit: Pick<Rc2014Profile, "memory" | "serial" | "compactFlash">,
  options: { digitalIo: boolean; rtc?: boolean; sound?: Rc2014Sound }
): IoPortMap {
  const modules: PortModule[] = [];
  if (options.digitalIo) modules.push(DIGITAL_IO);
  if (rc2014HasPageRegister(kit.memory)) modules.push(pageRegister(kit.memory === RC2014_MEMORY.pro ? 0x78 : 0xf8));
  if (kit.memory === RC2014_MEMORY.zed) modules.push(ZED_PAGING);
  if (kit.compactFlash) modules.push(compactFlash(kit.memory === RC2014_MEMORY.mini2cpm ? 0xff : 0x7f));
  if (kit.serial === RC2014_SERIAL.acia) modules.push(ACIA);
  if (kit.serial === RC2014_SERIAL.sio) modules.push(SIO);
  if (rc2014HasUart(kit.serial)) {
    const two = kit.serial === RC2014_SERIAL.uart2;
    modules.push(uart(0, two ? "UART A" : "UART"));
    if (two) modules.push(uart(1, "UART B"));
  }
  if (options.rtc) modules.push(RTC);
  if (options.sound && options.sound !== "none") modules.push(sound(options.sound));
  return { mask: 0xff, ports: modules.flatMap((m) => m.ports), operations: modules.flatMap((m) => m.operations) };
}
