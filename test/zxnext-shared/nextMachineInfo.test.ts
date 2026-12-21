import { describe, expect, it } from "vitest";

import { ZxNextWasmV2Machine } from "@emu/machines/zxNext/ZxNextWasmV2Machine";
import {
  buildNextCodeInjectionFlow,
  nextPartitionLabels,
  parseNextPartitionLabel,
  z80nCallInstructionLength
} from "@emu/machines/zxNext/nextMachineInfo";
import { NEXT_ROM_SETS } from "@common/zxnext/romSets";

const ZXNEXT_MAIN_WAITING_LOOP = NEXT_ROM_SETS["nextzxos-2.08"].facts.mainWaitingLoop;

/*
 * `nextMachineInfo.ts` is what the ZX Spectrum Next machine tells the IDE and the debugger about
 * itself: partition names, disassembly sections, the code-injection flow, step-over lengths. It was
 * extracted so the WASM host and the TypeScript machine could not drift apart; the TypeScript
 * machine is gone, and the module stays as the machine's own description, pinned here.
 */

describe("nextMachineInfo", () => {
  const wasm = new ZxNextWasmV2Machine();

  it("names, describes and groups the same set of partitions", () => {
    // --- 4 Next ROMs + 2 alt ROMs + DivMMC ROM + 16 DivMMC RAM pages + 224 banks. A partition the
    // --- machine names but does not describe or group leaves a blank cell in the bank chooser.
    const labels = wasm.getPartitionLabels();
    expect(Object.keys(labels)).toHaveLength(4 + 2 + 1 + 16 + 224);
    expect(Object.keys(wasm.getPartitionDescriptions()).sort()).toEqual(Object.keys(labels).sort());
    expect(Object.keys(wasm.getPartitionGroups()).sort()).toEqual(Object.keys(labels).sort());
    const parsed = ["R0", "x1", "dm", "m0", "MF", "0A", "df", "E0", "UN", "Q1", "zz"].map((l) =>
      wasm.parsePartitionLabel(l)
    );
    expect(parsed).toEqual([-1, -6, -7, -8, -23, 0x0a, 0xdf, undefined, undefined, -6, undefined]);
  });

  it("reports the Next ROM at pages 0-1 to the memory view", () => {
    expect(wasm.getRomFlags()).toEqual([true, true, false, false, false, false, false, false]);
  });

  it("every partition label parses back to its partition", () => {
    for (const [partition, label] of Object.entries(nextPartitionLabels())) {
      expect(parseNextPartitionLabel(label), label).toBe(Number(partition));
    }
    for (const [partition, label] of Object.entries(nextPartitionLabels({ upperRam: true }))) {
      expect(parseNextPartitionLabel(label, { upperRam: true }), label).toBe(Number(partition));
    }
  });

  it("the KS3 adds its upper 2 MB as partitions 256-511, U00-UFF; the other models do not", () => {
    // --- `dev/plans/ZXNEXT_KS3_FOLLOWUP_PLAN.md` phase 3: physical $200000-$3FFFFF, no MMU page reaches it
    const ks3 = new ZxNextWasmV2Machine({ modelId: "ks3-30303", displayName: "", config: {} } as any);
    const ks2 = new ZxNextWasmV2Machine({ modelId: "ks2-30303", displayName: "", config: {} } as any);
    const labels = ks3.getPartitionLabels();
    expect(Object.keys(labels)).toHaveLength(4 + 2 + 1 + 16 + 224 + 256);
    expect(Object.keys(ks3.getPartitionDescriptions()).sort()).toEqual(Object.keys(labels).sort());
    expect(Object.keys(ks3.getPartitionGroups()).sort()).toEqual(Object.keys(labels).sort());
    expect([labels[256], labels[511]]).toEqual(["U00", "UFF"]);
    expect(ks3.getPartitionDescriptions()[257]).toBe("Upper RAM page $01 (physical $202000)");
    expect(ks3.getPartitionGroups()[300]).toBe("Upper RAM");
    expect(["U00", "uff", "U1", "U100"].map((l) => ks3.parsePartitionLabel(l))).toEqual([256, 511, 257, undefined]);
    // --- 224 stays "no partition" (the history context), not an upper page
    expect(labels[224]).toBeUndefined();
    expect(Object.keys(ks2.getPartitionLabels())).toHaveLength(4 + 2 + 1 + 16 + 224);
    expect(ks2.parsePartitionLabel("U00")).toBeUndefined();
  });

  it("offers a disassembly section for every combination of the RAM and screen options", () => {
    for (const ram of [false, true]) {
      for (const screen of [false, true]) {
        const sections = wasm.getDisassemblySections({ ram, screen });
        expect(sections.length, `ram=${ram} screen=${screen}`).toBeGreaterThan(0);
        for (const section of sections) {
          expect(section.startAddress, `ram=${ram} screen=${screen}`).toBeLessThanOrEqual(
            section.endAddress
          );
        }
      }
    }
  });

  it("the code-injection flow boots to the main loop and types .nexload with the file name", () => {
    const flow = buildNextCodeInjectionFlow(false, "Game.nex");
    expect(flow[1]).toMatchObject({ type: "ReachExecPoint", execPoint: ZXNEXT_MAIN_WAITING_LOOP });
    expect(flow.filter((s) => s.type === "QueueKey").length).toBeGreaterThan(".nexload Game.nex".length);
    const withAutoExec = buildNextCodeInjectionFlow(true, "Game.nex");
    expect(withAutoExec.length).toBeGreaterThan(flow.length);
  });

  it("measures CALL-like instructions for step-over, including the Z80N NEXTREG forms", () => {
    const at = (...bytes: number[]) => z80nCallInstructionLength((a) => bytes[a] ?? 0, 0);
    expect(at(0xcd, 0x00, 0x80)).toBe(3); // CALL nn
    expect(at(0xc4)).toBe(3); // CALL NZ,nn
    expect(at(0xdf)).toBe(3); // RST $18 + operand byte
    expect(at(0xff)).toBe(1); // RST $38
    expect(at(0x76)).toBe(1); // HALT
    expect(at(0xed, 0xb0)).toBe(2); // LDIR
    expect(at(0xed, 0x91)).toBe(4); // NEXTREG n,n
    expect(at(0xed, 0x92)).toBe(3); // NEXTREG n,A
    expect(at(0xdd, 0xed, 0xb0)).toBe(3); // LDIR behind an ignored prefix
    expect(at(0xdd, 0xfd, 0xed, 0x91)).toBe(6); // NEXTREG n,n behind two
    expect(at(0xdd, 0xcd, 0x00, 0x80)).toBe(4); // CALL nn behind an ignored prefix
    expect(at(0xfd, 0xdd, 0xc4, 0x00, 0x80)).toBe(5); // CALL NZ,nn behind two
    expect(at(0xdd, 0xdf)).toBe(4); // RST $18 + operand
    expect(at(0xfd, 0x76)).toBe(2); // HALT
    expect(at(0xdd, 0xe9)).toBe(0); // JP (IX)
    expect(at(0xdd, 0xcb, 0xcd, 0x46)).toBe(0); // BIT 0,(IX-$33)
    expect(at(0xdd, 0xed, 0x44)).toBe(0); // NEG
    expect(at(0xdd, 0x7e, 0x05)).toBe(0); // LD A,(IX+5)
    expect(z80nCallInstructionLength(() => 0xdd, 0)).toBe(0); // nothing but prefixes
    expect(at(0x00)).toBe(0);
  });
});
