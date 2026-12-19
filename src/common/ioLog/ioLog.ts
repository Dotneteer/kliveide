/*
 * The I/O log (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.6, D12): the ring of CPU port accesses a core keeps
 * with `src/emu/z80/wasm/z80-io-log.c`, decoded, and the port map a machine describes its ports with.
 * Pure and text-free: the emulator process copies the ring, the IDE decodes it and the document formats it.
 */

/** The size of one record in the core's ring (`z80-io-log.c`) */
export const IO_LOG_RECORD_SIZE = 16;
/** The device byte of an access nothing answers */
export const IO_LOG_NO_DEVICE = 0xff;

const FLAG_READ = 0x01;
/** An event row, not a port access: the CPU took an NMI (`Z80_IO_LOG_EVENT_NMI`, `dev/plans/TEC1_PLAN.md` §3.7) */
const FLAG_EVENT_NMI = 0x02;
/**
 * An event row: a byte on a bit-banged serial line (`Z80_IO_LOG_EVENT_SERIAL`, `dev/plans/TEC1G_PLAN.md` §3.7, G4),
 * decoded from TX, or (with the read flag) starting on RX; the framing-error flag beside it
 */
const FLAG_EVENT_SERIAL = 0x04;
const FLAG_EVENT_SERIAL_ERROR = 0x08;

/** The ring's records as the machine hands them over (`IAnyMachine.getIoLog`) */
export type IoLog = {
  enabled: boolean;
  capacity: number;
  /** Records written since the last clear (only ever grows) */
  count: number;
  /** The sequence number of the first record in `records` */
  firstSeq: number;
  records: Uint8Array;
};

/** One CPU port access, or an event row (`event`) */
export type IoLogRecord = {
  seq: number;
  frame: number;
  /** The T-state in the frame */
  tact: number;
  /** The address of the instruction that made the access */
  pc: number;
  /** The full 16-bit port address */
  port: number;
  value: number;
  read: boolean;
  /** The machine's own number for the device that answered (`IoPortMap`), or `IO_LOG_NO_DEVICE` */
  device: number;
  /**
   * Set on an event row: `nmi`, the CPU took an NMI at `pc` (the interrupted instruction); `port` is the vector,
   * 0066h, `read` is false and `value` is the machine's (the TEC-1's key code); `serial`, a byte on a bit-banged
   * serial line: `port` is the line's, `value` the byte, `read` set for a byte the machine receives
   */
  event?: "nmi" | "serial";
  /** On a serial row the machine sent: the stop bit was 0 (00h with it is a line break) */
  framingError?: boolean;
};

/**
 * A machine's ports, for the I/O log, the port breakpoints and the disassembly's comments. A port matches
 * an address when `(address & mask) === (port & mask)`, where `mask` is the port's own (`IoPortInfo.mask`) or
 * the map's. Names and bit names are hardware terms (the board's or the chip's), shown as they are, not
 * translated.
 *
 * Device numbers are the machine's own, independent of port numbers (`dev/plans/TEC1G_PLAN.md` §4.2 G3): the
 * TEC-1G's system latch is port FFh, which is also `IO_LOG_NO_DEVICE`, so its device is 17.
 */
export type IoPortMap = {
  /** The address bits the board decodes, for a port with no mask of its own (and an address no port answers) */
  mask: number;
  ports: IoPortInfo[];
  /** What raises the NMI and what an NMI row's byte is, for a board whose core logs NMI events */
  nmi?: { source: string; value?: string };
};

export type IoPortInfo = {
  /** The device number the core logs for this port */
  device: number;
  /** The canonical address */
  port: number;
  /**
   * The address bits this port's decoder looks at, when they are not the map's: the TEC-1G's U10 ignores A7 for
   * ports 00h-03h (so 81h is 01h) but not for the LCD at 04h/84h, where A7 is RS
   */
  mask?: number;
  name: string;
  /** What a read does; absent when a read has no effect of its own */
  read?: string;
  /** What a write does; absent when a write has no effect of its own */
  write?: string;
  /** Bit 0 first; an empty string for a bit with no use */
  bits?: string[];
};

/** Copies the records written since `since` out of a ring, oldest first */
export function copyIoLogRing(
  ring: Uint8Array,
  capacity: number,
  count: number,
  since = 0
): { firstSeq: number; records: Uint8Array } {
  const first = Math.max(since, count - capacity, 0);
  const n = Math.max(0, count - first);
  const out = new Uint8Array(n * IO_LOG_RECORD_SIZE);
  for (let k = 0; k < n; ) {
    const slot = (first + k) % capacity;
    const run = Math.min(n - k, capacity - slot);
    out.set(ring.subarray(slot * IO_LOG_RECORD_SIZE, (slot + run) * IO_LOG_RECORD_SIZE), k * IO_LOG_RECORD_SIZE);
    k += run;
  }
  return { firstSeq: first, records: out };
}

/** Decodes the machine's records */
export function decodeIoLog(log: IoLog): IoLogRecord[] {
  const out: IoLogRecord[] = [];
  const b = log.records;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = Math.floor(b.length / IO_LOG_RECORD_SIZE);
  for (let i = 0; i < n; i++) {
    const o = i * IO_LOG_RECORD_SIZE;
    out.push({
      seq: log.firstSeq + i,
      frame: view.getUint32(o, true),
      tact: view.getUint32(o + 4, true),
      pc: view.getUint16(o + 8, true),
      port: view.getUint16(o + 10, true),
      value: b[o + 12],
      read: (b[o + 13] & FLAG_READ) !== 0,
      device: b[o + 14],
      ...(b[o + 13] & FLAG_EVENT_NMI ? { event: "nmi" as const } : {}),
      ...(b[o + 13] & FLAG_EVENT_SERIAL ? { event: "serial" as const } : {}),
      ...(b[o + 13] & FLAG_EVENT_SERIAL_ERROR ? { framingError: true } : {})
    });
  }
  return out;
}

/** The port map's entry for an address, if a device answers it */
export function portInfoOf(map: IoPortMap | undefined, address: number): IoPortInfo | undefined {
  if (!map) return undefined;
  return map.ports.find((p) => {
    const mask = p.mask ?? map.mask;
    return (address & mask) === (p.port & mask);
  });
}

/**
 * The address bits the decoder looks at for an address: its port's own mask, or the map's. A port breakpoint with
 * no mask of its own takes this one (`DebugSupport.defaultIoMask`), so it catches the mirrors the board answers.
 */
export function ioMaskOf(map: IoPortMap, address: number): number {
  return portInfoOf(map, address)?.mask ?? map.mask;
}

/** The port breakpoints' default mask for a machine's map (`DebugSupport`), or undefined for the full 16 bits */
export function defaultIoMaskOf(map: IoPortMap | undefined): ((address: number) => number) | undefined {
  return map ? (address) => ioMaskOf(map, address) : undefined;
}

/** The bits of a value set, by the port's bit names: `["bit 5 DA", ...]` for the named set bits */
export function setBitNames(info: IoPortInfo | undefined, value: number): string[] {
  if (!info?.bits) return [];
  return info.bits.flatMap((name, bit) => (name && (value >> bit) & 1 ? [name] : []));
}

/** The machines whose cores keep the shared I/O log (`Z80_IO_LOG`) */
export const IO_LOG_MACHINES: readonly string[] = ["scross", "tec1", "tec1g"];
