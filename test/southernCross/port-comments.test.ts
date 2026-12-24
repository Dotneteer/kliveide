import { describe, expect, it } from "vitest";

import { MBC2_PORT_MAP } from "@common/mbc2/portMap";
import { rc2014PortMapOf } from "@common/rc2014/portMap";
import { RC2014_PROFILES } from "@emu/machines/rc2014/rc2014Profiles";
import { SC_PORT_MAP } from "@common/southernCross/portMap";
import { MemoryMap, MemorySection } from "@renderer/appIde/disassemblers/common-types";
import {
  PortCommentDisassembler,
  portInstructionComment
} from "@renderer/appIde/disassemblers/z80-disassembler/port-comment-disassembler";
import { Z80Disassembler } from "@renderer/appIde/disassemblers/z80-disassembler/z80-disassembler";

/* The disassembly names the board's ports by the port map */

describe("Southern Cross port comments", () => {
  it("names IN A,(n) and OUT (n),A ports, mirrors included, and nothing else", async () => {
    const memory = new Uint8Array(0x10000);
    // --- OUT (84h),A; OUT (BDh),A; IN A,(86h); IN A,(40h); IN A,(C); NOP
    memory.set([0xd3, 0x84, 0xd3, 0xbd, 0xdb, 0x86, 0xdb, 0x40, 0xed, 0x78, 0x00], 0x2000);
    const map = new MemoryMap();
    map.add(new MemorySection(0x2000, 0x200a));
    const disassembler = new Z80Disassembler(map.sections, memory, undefined, { getRomPage: () => -1, decimalMode: false });
    disassembler.setCustomDisassembler(new PortCommentDisassembler(SC_PORT_MAP));
    const output = await disassembler.disassemble();
    expect(output!.outputItems.map((i) => i.hardComment)).toEqual([
      "DISPLAY: segment latch",
      "SCAN: digit, TX and speaker latch",
      "KEYS: keypad buffer",
      undefined,
      undefined,
      undefined
    ]);
  });

  it("says what a control byte sets in the RC2014's serial chip", async () => {
    const memory = new Uint8Array(0x10000);
    // --- LD A,03h; OUT (80h),A; LD A,96h; OUT (80h),A; IN A,(9Eh); IN A,(81h)
    memory.set([0x3e, 0x03, 0xd3, 0x80, 0x3e, 0x96, 0xd3, 0x80, 0xdb, 0x9e, 0xdb, 0x81], 0);
    const map = new MemoryMap();
    map.add(new MemorySection(0, 11));
    const disassembler = new Z80Disassembler(map.sections, memory, undefined, { getRomPage: () => -1, decimalMode: false });
    disassembler.setCustomDisassembler(new PortCommentDisassembler(rc2014PortMapOf(RC2014_PROFILES[0], { digitalIo: true })));
    const output = await disassembler.disassemble();
    expect(output!.outputItems.map((i) => i.hardComment)).toEqual([
      undefined,
      "ACIA CONTROL: master reset",
      undefined,
      "ACIA CONTROL: /64, 8N1, RX interrupt",
      "ACIA STATUS: 68B50 status",
      "ACIA DATA: the received character"
    ]);
  });

  it("names the operation a Z80-MBC2 program stores, when A was loaded just before", async () => {
    const memory = new Uint8Array(0x10000);
    // --- LD A,09h; OUT (01h),A; OUT (00h),A; OUT (01h),A; LD A,42h; OUT (01h),A; IN A,(01h)
    memory.set([0x3e, 0x09, 0xd3, 0x01, 0xd3, 0x00, 0xd3, 0x01, 0x3e, 0x42, 0xd3, 0x01, 0xdb, 0x01], 0);
    const map = new MemoryMap();
    map.add(new MemorySection(0, 13));
    const disassembler = new Z80Disassembler(map.sections, memory, undefined, { getRomPage: () => -1, decimalMode: false });
    disassembler.setCustomDisassembler(new PortCommentDisassembler(MBC2_PORT_MAP));
    const output = await disassembler.disassemble();
    expect(output!.outputItems.map((i) => i.hardComment)).toEqual([
      undefined,
      "STORE: SELDISK",
      "EXECUTE: a data byte for the stored operation",
      "STORE: stores the IOS operation to run",
      undefined,
      "STORE: stores the IOS operation to run",
      "SERIAL RX: a received character, FFh if none"
    ]);
  });

  it("names no port when the decoder's mask reaches the upper address byte", () => {
    expect(portInstructionComment({ mask: 0x80ff, ports: [{ device: 0, port: 0xfe, name: "ULA" }] }, [0xdb, 0xfe])).toBe(
      undefined
    );
  });
});
