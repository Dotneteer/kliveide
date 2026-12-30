/*
 * The Klive test ROM (`dev/plans/commodore/COMMODORE_PLAN.md` Phase 3): an 8K KERNAL image of Klive's own,
 * so hardware tests run a program of their own from reset, with no Commodore code involved.
 *
 * The image holds `program` at $E000 and the three vectors: RESET at $E000, NMI and IRQ at the given
 * handlers (default: an RTI at $FFF0). The C64 and the VIC-20 both have their KERNAL there. The C64's CPU
 * starts with its port's data direction register cleared, so the PLA shows the KERNAL, BASIC and I/O (mode 31)
 * until the program changes $00/$01.
 */
export const TEST_ROM_BASE = 0xe000;
const RTI_AT = 0xfff0;

export type TestRomOptions = {
  /** Bytes placed at `address` (in $E000-$FFEF) besides the program */
  extra?: { address: number; bytes: number[] }[];
  nmi?: number;
  irq?: number;
};

export function buildTestRom(program: number[], { extra = [], nmi = RTI_AT, irq = RTI_AT }: TestRomOptions = {}): Uint8Array {
  const rom = new Uint8Array(0x2000);
  const put = (address: number, bytes: number[]) => {
    if (address < TEST_ROM_BASE || address + bytes.length > RTI_AT) {
      throw new Error(`Test ROM bytes at $${address.toString(16)} fall outside $E000-$FFEF`);
    }
    rom.set(bytes, address - TEST_ROM_BASE);
  };
  put(TEST_ROM_BASE, program);
  for (const { address, bytes } of extra) put(address, bytes);
  rom[RTI_AT - TEST_ROM_BASE] = 0x40; // --- RTI
  const vector = (at: number, target: number) => {
    rom[at - TEST_ROM_BASE] = target & 0xff;
    rom[at + 1 - TEST_ROM_BASE] = target >> 8;
  };
  vector(0xfffa, nmi);
  vector(0xfffc, TEST_ROM_BASE);
  vector(0xfffe, irq);
  return rom;
}

/** `LDA #value; STA address` for each pair: the stores that set up a test */
export function stores(...pairs: [address: number, value: number][]): number[] {
  return pairs.flatMap(([address, value]) => [0xa9, value & 0xff, 0x8d, address & 0xff, address >> 8]);
}

/** A test ROM program: `code` at $E000, then `JMP *` */
export function program(...code: number[]): number[] {
  const end = TEST_ROM_BASE + code.length;
  return [...code, 0x4c, end & 0xff, end >> 8];
}

/** Where `storeRoutine` puts its routine */
export const STORE_ROUTINE = 0xe100;

/**
 * A routine for a session's `storeIn`: `NOP; NOP; <store>; JMP *` at $E100, where `store` is a 4-cycle
 * absolute store (`STA`/`STX`/`STY abs`). Pass it as the test ROM's `extra`.
 */
export function storeRoutine(store: number[]): { address: number; bytes: number[] } {
  const end = STORE_ROUTINE + 2 + store.length;
  return { address: STORE_ROUTINE, bytes: [0xea, 0xea, ...store, 0x4c, end & 0xff, end >> 8] };
}
