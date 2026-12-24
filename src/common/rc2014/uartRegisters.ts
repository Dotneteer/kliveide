/*
 * The registers of the RC2014's serial chips in words, one table for the I/O log and the disassembly
 * (`dev/plans/RC2014_PLAN.md` §5.3, §6). The facts are `dev/research/rc2014/README.md` §7; the names are the chip's, so they
 * are not translated.
 */

/** The 68B50's status register, bit 0 first */
export const ACIA_STATUS_BITS = ["RDRF", "TDRE", "DCD", "CTS", "FE", "OVRN", "PE", "IRQ"];

const DIVIDERS = ["/1", "/16", "/64"];
const FORMATS = ["7E2", "7O2", "7E1", "7O1", "8N2", "8N1", "8E1", "8O1"];
const TRANSMIT = ["", "TX interrupt", "RTS high", "break"];

/** What a byte written to the 68B50's control register sets */
export function aciaControlText(value: number): string {
  if ((value & 3) === 3) return "master reset";
  return [DIVIDERS[value & 3], FORMATS[(value >> 2) & 7], TRANSMIT[(value >> 5) & 3], value & 0x80 ? "RX interrupt" : ""]
    .filter(Boolean)
    .join(", ");
}

const everyValue = (text: (value: number) => string): Record<number, string> =>
  Object.fromEntries(Array.from({ length: 256 }, (_, value) => [value, text(value)]));

/** Every control byte's text */
export const ACIA_CONTROL_VALUES = everyValue(aciaControlText);

/** The SIO's read registers 0 and 1, bit 0 first */
export const SIO_RR0_BITS = ["RX", "INT", "TX EMPTY", "DCD", "SYNC", "CTS", "UNDERRUN", "BREAK"];
export const SIO_RR1_BITS = ["ALL SENT", "", "", "", "PE", "OVRN", "FE", ""];

/** What the SIO interrupts for, the first one first */
export const SIO_CAUSES = ["A RX", "A TX", "B RX", "B TX"];

const SIO_COMMANDS = ["", "send abort", "reset external", "channel reset", "RX interrupt on next", "reset TX interrupt", "error reset", "RETI"];
const SIO_RX_INTERRUPTS = ["", "RX interrupt on first", "RX interrupt, parity special", "RX interrupt"];
const SIO_BITS = [5, 7, 6, 8];
const SIO_PARITY = ["N", "O", "N", "E"];
const SIO_STOP = ["sync", "1", "1.5", "2"];
const SIO_CLOCK = ["/1", "/16", "/32", "/64"];

const listed = (...parts: (string | false)[]) => parts.filter(Boolean).join(", ") || "all off";

/** What a byte written to one of the SIO's write registers sets; the pointer's own (WR0) names the register it points at */
export function sioWriteText(register: number, value: number): string {
  switch (register) {
    case 0:
      return [SIO_COMMANDS[(value >> 3) & 7], `register ${value & 7}`].filter(Boolean).join(", ");
    case 1:
      return listed(
        SIO_RX_INTERRUPTS[(value >> 3) & 3],
        !!(value & 0x02) && "TX interrupt",
        !!(value & 0x01) && "external interrupt",
        !!(value & 0x04) && "status in vector"
      );
    case 3:
      return listed(`RX ${value & 1 ? "on" : "off"}`, `${SIO_BITS[value >> 6]} bits`, !!(value & 0x20) && "auto enables");
    case 4:
      return listed(SIO_CLOCK[value >> 6], `parity ${SIO_PARITY[value & 3]}`, value & 0x0c ? `stop ${SIO_STOP[(value >> 2) & 3]}` : "synchronous");
    case 5:
      return listed(
        `TX ${value & 8 ? "on" : "off"}`,
        `${SIO_BITS[(value >> 5) & 3]} bits`,
        `RTS ${value & 2 ? "low" : "high"}`,
        !!(value & 0x10) && "break",
        !!(value & 0x80) && "DTR low"
      );
    default:
      return "";
  }
}

/** Every byte's text for the registers that have one: the interrupt vector (2) and the sync characters (6, 7) are numbers */
export const SIO_WRITE_VALUES: Record<number, Record<number, string>> = Object.fromEntries(
  [0, 1, 3, 4, 5].map((register) => [register, everyValue((value) => sioWriteText(register, value))])
);
