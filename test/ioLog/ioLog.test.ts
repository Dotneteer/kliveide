import { describe, expect, it } from "vitest";

import { decodeIoLog, IO_LOG_MACHINES, IO_LOG_RECORD_SIZE, portInfoOf, setBitNames } from "@common/ioLog/ioLog";
import { TEC1_PORT_MAP, TEC1D_PORT_MAP, tec1PortMapOf } from "@common/tec1/portMap";

/** One record as `z80-io-log.c` writes it */
function record(frame: number, tact: number, pc: number, port: number, value: number, flags: number, device: number) {
  const b = new Uint8Array(IO_LOG_RECORD_SIZE);
  const v = new DataView(b.buffer);
  v.setUint32(0, frame, true);
  v.setUint32(4, tact, true);
  v.setUint16(8, pc, true);
  v.setUint16(10, port, true);
  b[12] = value;
  b[13] = flags;
  b[14] = device;
  return b;
}

function log(...records: Uint8Array[]) {
  const all = new Uint8Array(records.length * IO_LOG_RECORD_SIZE);
  records.forEach((r, i) => all.set(r, i * IO_LOG_RECORD_SIZE));
  return { enabled: true, capacity: 16, count: records.length, firstSeq: 0, records: all };
}

describe("the I/O log", () => {
  it("decodes serial event rows (flag bit 2), their direction and a framing error (bit 3)", () => {
    const rows = decodeIoLog(
      log(record(4, 10, 0, 0x0001, 0x41, 0x04, 0xff), record(4, 20, 0, 0x0003, 0x3a, 0x05, 0xff), record(4, 30, 0, 0x0001, 0x00, 0x0c, 0xff))
    );
    expect(rows.map((r) => [r.event, r.read, r.value, r.framingError ?? false])).toEqual([
      ["serial", false, 0x41, false],
      ["serial", true, 0x3a, false],
      ["serial", false, 0x00, true]
    ]);
  });

  it("decodes accesses and NMI event rows (flag bit 1)", () => {
    const rows = decodeIoLog(
      log(record(3, 100, 0x0900, 0x0066, 0x12, 0x02, 0xff), record(3, 125, 0x0066, 0xff00, 0xf2, 0x01, 0x00))
    );
    expect(rows[0]).toEqual({ seq: 0, frame: 3, tact: 100, pc: 0x0900, port: 0x0066, value: 0x12, read: false, device: 0xff, event: "nmi" });
    expect(rows[1]).toEqual({ seq: 1, frame: 3, tact: 125, pc: 0x0066, port: 0xff00, value: 0xf2, read: true, device: 0 });
  });

  it("knows the TEC-1's ports per model: mask 07h to the 1B, 0Fh from the 1B Rev.1 on", () => {
    expect(IO_LOG_MACHINES).toContain("tec1");
    expect(portInfoOf(TEC1_PORT_MAP, 0x09)?.name).toBe("DIGITS");
    expect(portInfoOf(TEC1D_PORT_MAP, 0x09)?.name).toBe("PORT9");
    expect(portInfoOf(TEC1D_PORT_MAP, 0xfa02)?.name).toBe("SEGMENTS");
    expect(tec1PortMapOf("tec1b")).toBe(TEC1_PORT_MAP);
    expect(tec1PortMapOf("tec1f")).toBe(TEC1D_PORT_MAP);
    expect(setBitNames(portInfoOf(TEC1_PORT_MAP, 1), 0x81)).toEqual(["digit 0", "speaker"]);
    expect(TEC1_PORT_MAP.nmi?.source).toBe("keypad, 74C923 DA");
  });
});
