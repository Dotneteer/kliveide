/**
 * Intel HEX reader: machine-neutral, for the 16-bit address space
 * of a Z80 machine. Records are `:LLAAAATT<data>CC`; the reader accepts data (00), end of file (01), the
 * extended segment and linear address records (02, 04) and the start address records (03, 05). Reading
 * stops at the end-of-file record: some tools write padding after it.
 */

/** A run of consecutive bytes */
export type IntelHexSegment = {
  address: number;
  data: Uint8Array;
};

export type IntelHexImage = {
  /** Contiguous runs, in address order, adjacent records merged */
  segments: IntelHexSegment[];
  /** The start address of a 03 or 05 record, when the file has one */
  start?: number;
};

export type IntelHexProblem = {
  problem: "empty" | "syntax" | "checksum" | "recordType" | "beyond64K" | "overlap";
  /** The 1-based line of the problem */
  line?: number;
};

export function isIntelHexProblem(r: IntelHexImage | IntelHexProblem): r is IntelHexProblem {
  return (r as IntelHexProblem).problem !== undefined;
}

/**
 * Reads an Intel HEX file's text
 * @param limit The first address that is refused: the CPU's 64K, or the size of a larger chip whose image the file is
 */
export function readIntelHex(text: string, limit = 0x10000): IntelHexImage | IntelHexProblem {
  const bytes = new Map<number, number>();
  let base = 0;
  let start: number | undefined;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const lineNo = i + 1;
    if (!/^:([0-9A-Fa-f]{2})+$/.test(line) || line.length < 11) return { problem: "syntax", line: lineNo };
    const rec: number[] = [];
    for (let p = 1; p < line.length; p += 2) rec.push(parseInt(line.substring(p, p + 2), 16));
    const length = rec[0];
    if (rec.length !== length + 5) return { problem: "syntax", line: lineNo };
    if ((rec.reduce((a, b) => a + b, 0) & 0xff) !== 0) return { problem: "checksum", line: lineNo };
    const offset = (rec[1] << 8) | rec[2];
    const type = rec[3];
    const data = rec.slice(4, 4 + length);
    switch (type) {
      case 0x00:
        for (let k = 0; k < length; k++) {
          const address = base + offset + k;
          if (address >= limit) return { problem: "beyond64K", line: lineNo };
          if (bytes.has(address) && bytes.get(address) !== data[k]) return { problem: "overlap", line: lineNo };
          bytes.set(address, data[k]);
        }
        break;
      case 0x01:
        return image(bytes, start);
      case 0x02:
        if (length !== 2) return { problem: "syntax", line: lineNo };
        base = ((data[0] << 8) | data[1]) << 4;
        break;
      case 0x04:
        if (length !== 2) return { problem: "syntax", line: lineNo };
        base = ((data[0] << 8) | data[1]) * 0x10000;
        break;
      case 0x03:
        // --- CS:IP: the 8086's segmented start. On a Z80 file CS is 0 and IP is the address
        if (length !== 4) return { problem: "syntax", line: lineNo };
        start = ((((data[0] << 8) | data[1]) << 4) + ((data[2] << 8) | data[3])) & 0xffff;
        break;
      case 0x05:
        if (length !== 4) return { problem: "syntax", line: lineNo };
        start = ((data[2] << 8) | data[3]) & 0xffff;
        break;
      default:
        return { problem: "recordType", line: lineNo };
    }
  }
  // --- No end-of-file record: what was read is the file
  return image(bytes, start);
}

function image(bytes: Map<number, number>, start: number | undefined): IntelHexImage | IntelHexProblem {
  if (bytes.size === 0) return { problem: "empty" };
  const addresses = [...bytes.keys()].sort((a, b) => a - b);
  const segments: IntelHexSegment[] = [];
  let runStart = addresses[0];
  let run: number[] = [];
  for (let i = 0; i < addresses.length; i++) {
    const a = addresses[i];
    if (i > 0 && a !== addresses[i - 1] + 1) {
      segments.push({ address: runStart, data: Uint8Array.from(run) });
      runStart = a;
      run = [];
    }
    run.push(bytes.get(a)!);
  }
  segments.push({ address: runStart, data: Uint8Array.from(run) });
  return start === undefined ? { segments } : { segments, start };
}

/**
 * Writes runs of bytes as Intel HEX (`dev/plans/TEC1G_PLAN.md` §3.7: the Serial Terminal's Send Program): data records
 * of at most 16 bytes, CR LF after each, and the end-of-file record. Addresses wrap in 16 bits.
 */
export function writeIntelHex(segments: readonly { address: number; data: ArrayLike<number> }[]): string {
  const hex2 = (v: number) => (v & 0xff).toString(16).toUpperCase().padStart(2, "0");
  const lines: string[] = [];
  for (const { address, data } of segments) {
    for (let offset = 0; offset < data.length; offset += 16) {
      const count = Math.min(16, data.length - offset);
      const at = (address + offset) & 0xffff;
      const bytes = [count, at >> 8, at & 0xff, 0x00];
      for (let i = 0; i < count; i++) bytes.push(data[offset + i] & 0xff);
      const checksum = -bytes.reduce((a, b) => a + b, 0) & 0xff;
      lines.push(`:${bytes.map(hex2).join("")}${hex2(checksum)}`);
    }
  }
  lines.push(":00000001FF");
  return lines.join("\r\n") + "\r\n";
}
