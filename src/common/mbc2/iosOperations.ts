/*
 * The operations IOS, the Z80-MBC2's firmware, offers the Z80 (`dev/research/z80-mbc2/README.md` §5.2, §5.3): the one table
 * the port map, the I/O log, the disassembly and the panels read. The numbers and names are the board's interface; the
 * core's own are in `wasm/mbc2/mbc2-ios.c`, and `test/mbc2-hw/ios.test.ts` checks the two against each other.
 */

export type IosOperation = {
  code: number;
  name: string;
  /** Which way its data bytes go: `write`, from the Z80 (OUT to an even port); `read`, to it (IN from one) */
  direction: "write" | "read";
  /** How many data bytes it takes or gives */
  bytes: number;
};

const write = (code: number, name: string, bytes = 1): IosOperation => ({ code, name, direction: "write", bytes });
const read = (code: number, name: string, bytes = 1): IosOperation => ({ code, name, direction: "read", bytes });

export const IOS_OPERATIONS: readonly IosOperation[] = [
  write(0x00, "USER LED"),
  write(0x01, "SERIAL TX"),
  write(0x03, "GPIOA WRITE"),
  write(0x04, "GPIOB WRITE"),
  write(0x05, "IODIRA WRITE"),
  write(0x06, "IODIRB WRITE"),
  write(0x07, "GPPUA WRITE"),
  write(0x08, "GPPUB WRITE"),
  write(0x09, "SELDISK"),
  write(0x0a, "SELTRACK", 2),
  write(0x0b, "SELSECT"),
  write(0x0c, "WRITESECT", 512),
  write(0x0d, "SETBANK"),
  write(0x0e, "SETIRQ"),
  write(0x0f, "SETTICK"),
  write(0x10, "SETOPT"),
  write(0x11, "SETSPP"),
  write(0x12, "WRSPP"),
  read(0x80, "USER KEY"),
  read(0x81, "GPIOA READ"),
  read(0x82, "GPIOB READ"),
  read(0x83, "SYSFLAGS"),
  read(0x84, "DATETIME", 7),
  read(0x85, "ERRDISK"),
  read(0x86, "READSECT", 512),
  read(0x87, "SDMOUNT"),
  read(0x88, "ATXBUFF"),
  read(0x89, "SYSIRQ"),
  read(0x8a, "GETSPP")
];

/** The stored opcode when IOS waits for one */
export const IOS_NO_OPERATION = 0xff;

/** The I/O log's device numbers for the two accesses that are not an operation (`mbc2-ios.c`) */
export const IOS_DEVICE_STORE = 0xf0;
export const IOS_DEVICE_SERIAL_RX = 0xf1;

/** An operation by its number */
export function iosOperation(code: number): IosOperation | undefined {
  return IOS_OPERATIONS.find((op) => op.code === code);
}
