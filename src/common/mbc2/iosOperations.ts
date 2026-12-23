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
  /** What they are, for the I/O log */
  effect: string;
  /** The names of the byte's bits, bit 0 first */
  bits?: string[];
  /** The byte is a character */
  text?: boolean;
  /** What the byte's values mean */
  values?: Record<number, string>;
};

type Extra = Partial<Pick<IosOperation, "bytes" | "bits" | "text" | "values">>;
const write = (code: number, name: string, effect: string, extra: Extra = {}): IosOperation => ({
  code,
  name,
  direction: "write",
  bytes: 1,
  effect,
  ...extra
});
const read = (code: number, name: string, effect: string, extra: Extra = {}): IosOperation => ({
  ...write(code, name, effect, extra),
  direction: "read"
});

/** ERRDISK's and SDMOUNT's results (RP §6.3) */
export const IOS_DISK_ERRORS: Record<number, string> = {
  0: "no error",
  1: "disk error",
  2: "no card",
  3: "no such file",
  4: "no disk open",
  5: "card not mounted",
  6: "no FAT file system",
  16: "illegal disk number",
  17: "illegal track number",
  18: "illegal sector number",
  19: "end of file"
};

const IRQ_BITS = ["serial Rx", "Systick"];

export const IOS_OPERATIONS: readonly IosOperation[] = [
  write(0x00, "USER LED", "the USER light", { bits: ["on"] }),
  write(0x01, "SERIAL TX", "a character to the terminal", { text: true }),
  write(0x03, "GPIOA WRITE", "port A's outputs"),
  write(0x04, "GPIOB WRITE", "port B's outputs"),
  write(0x05, "IODIRA WRITE", "port A's directions, 1 an input"),
  write(0x06, "IODIRB WRITE", "port B's directions, 1 an input"),
  write(0x07, "GPPUA WRITE", "port A's pull-ups"),
  write(0x08, "GPPUB WRITE", "port B's pull-ups"),
  write(0x09, "SELDISK", "the disk"),
  write(0x0a, "SELTRACK", "the track, low byte first", { bytes: 2 }),
  write(0x0b, "SELSECT", "the sector"),
  write(0x0c, "WRITESECT", "a byte of the sector", { bytes: 512 }),
  write(0x0d, "SETBANK", "the bank at 0000h-7FFFh"),
  write(0x0e, "SETIRQ", "the interrupts to turn on", { bits: IRQ_BITS }),
  write(0x0f, "SETTICK", "the Systick's period in ms"),
  write(0x10, "SETOPT", "options", { bits: ["warm boot message"] }),
  write(0x11, "SETSPP", "printer port setup"),
  write(0x12, "WRSPP", "a character to the printer", { text: true }),
  read(0x80, "USER KEY", "the USER key", { bits: ["down"] }),
  read(0x81, "GPIOA READ", "port A's pins"),
  read(0x82, "GPIOB READ", "port B's pins"),
  read(0x83, "SYSFLAGS", "the system flags", {
    bits: ["Autoexec", "clock module", "character waiting", "last Rx empty", "warm boot message"]
  }),
  read(0x84, "DATETIME", "seconds, minutes, hours, day, month, year, temperature", { bytes: 7 }),
  read(0x85, "ERRDISK", "the last disk error", { values: IOS_DISK_ERRORS }),
  read(0x86, "READSECT", "a byte of the sector", { bytes: 512 }),
  read(0x87, "SDMOUNT", "the result of mounting the card", { values: IOS_DISK_ERRORS }),
  read(0x88, "ATXBUFF", "free places in the transmit buffer"),
  read(0x89, "SYSIRQ", "the interrupts' causes", { bits: IRQ_BITS }),
  read(0x8a, "GETSPP", "printer port status")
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
