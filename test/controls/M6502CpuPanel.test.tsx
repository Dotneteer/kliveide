/**
 * The 6502 CPU panel (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3): it shows a 6502 CPU state's
 * registers, flags, lines and counters, the processor port only on a CPU that has one, and nothing for
 * a Z80 state.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { renderWithProviders, screen, createMockStore, act } from "../react-test-utils";
import type { CpuState, M6502CpuState } from "@common/messaging/EmuApi";

let cpuState: CpuState | undefined;
const emuApi = { getCpuState: vi.fn(async () => cpuState) };
vi.mock("@renderer/core/EmuApi", () => ({ useEmuApi: () => emuApi }));

const listeners: (() => Promise<void> | void)[] = [];
vi.mock("@renderer/appIde/useStateRefresh", () => ({
  useEmuStateListener: (_api: unknown, fn: () => Promise<void> | void) => {
    listeners.push(fn);
  }
}));

(globalThis as any).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { M6502CpuPanel } = await import("@renderer/appIde/SideBarPanels/M6502CpuPanel");

const STATE: M6502CpuState = {
  cpuKind: "m6502",
  variant: 1,
  pc: 0xe5cd,
  a: 0x12,
  x: 0x34,
  y: 0x56,
  s: 0xf3,
  p: 0xa5,
  tacts: 987654,
  tactsAtLastStart: 987000,
  jammed: false,
  irqLine: true,
  nmiLine: false,
  portDdr: 0x2f,
  portData: 0x37,
  opStartAddress: 0xe5cb,
  lastMemoryReads: new Uint16Array(0),
  lastMemoryReadValue: 0x9a,
  lastMemoryWrites: new Uint16Array(0),
  lastMemoryWriteValue: 0xbc
};

async function render(state: CpuState | undefined) {
  cpuState = state;
  await act(async () => {
    renderWithProviders(<M6502CpuPanel />, { store: createMockStore() });
  });
  await act(async () => {
    for (const listener of listeners) await listener();
  });
}

beforeEach(() => {
  listeners.length = 0;
});

describe("M6502CpuPanel", () => {
  it("shows the registers, the port and the counters of a 6502 state", async () => {
    await render(STATE);
    for (const text of ["E5CD", "12", "34", "56", "F3", "2F", "37", "9A", "BC", "987654", "654"]) {
      expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
    }
    expect(screen.getByText("DDR")).toBeInTheDocument();
    expect(screen.getByText("JAM")).toBeInTheDocument();
  });

  it("leaves out the processor port on the NMOS 6502", async () => {
    await render({ ...STATE, variant: 0 });
    expect(screen.queryByText("DDR")).toBeNull();
  });

  it("shows no values for a Z80 state", async () => {
    await render({ pc: 0x1234, af: 0, sp: 0 } as unknown as CpuState);
    expect(screen.queryByText("1234")).toBeNull();
  });
});
