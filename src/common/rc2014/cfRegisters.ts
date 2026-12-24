/*
 * A Compact Flash card's registers in words, for the I/O log, the disassembly and the panels. The facts are
 * `dev/research/rc2014/README.md` §8; the names are the card's, so they are not translated.
 */

/** The status register, bit 0 first */
export const CF_STATUS_BITS = ["ERR", "", "CORR", "DRQ", "DSC", "FAULT", "RDY", "BSY"];
/** The error register, bit 0 first */
export const CF_ERROR_BITS = ["GENERAL", "", "ABRT", "", "NOT FOUND", "", "UNCORRECTABLE", "BAD BLOCK"];

export const CF_COMMANDS: Record<number, string> = {
  0x20: "READ SECTORS",
  0x30: "WRITE SECTORS",
  0x90: "DIAGNOSTIC",
  0xec: "IDENTIFY",
  0xef: "SET FEATURES"
};
export const CF_FEATURES: Record<number, string> = {
  0x01: "8-bit transfers",
  0x81: "16-bit transfers",
  0x82: "no write cache"
};
