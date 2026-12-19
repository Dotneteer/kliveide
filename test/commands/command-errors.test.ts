import { describe, expect, it, vi } from "vitest";
import { createInteractiveCommandsService } from "@renderer/appIde/services/IdeCommandService";
import { OutputPaneBuffer } from "@renderer/appIde/ToolArea/OutputPaneBuffer";

/*
 * A command that throws fails like any other: its message is printed in red and the service returns, so the Commands
 * panel leaves "Executing command" (a TEC-1G Run refused by the emulator once left both hanging, with the error in the
 * developer console only).
 */
function serviceWith(execute: () => Promise<any>) {
  const store: any = { getState: () => ({ emulatorState: { machineId: "sp48" } }), dispatch: vi.fn() };
  const service = createInteractiveCommandsService(store, {} as any, "ide" as any);
  service.setAppServices({} as any);
  service.registerCommand({ id: "probe", description: "", usage: "", execute, usageMessage: () => [] } as any);
  return service;
}

describe("a command that throws", () => {
  it("fails with the error's message, without the prefixes a process boundary adds", async () => {
    const service = serviceWith(async () => {
      throw new Error("Error: Run needs MON3.");
    });
    const buffer = new OutputPaneBuffer();
    const result = await service.executeCommand("probe", buffer);
    expect(result).toEqual({ success: false, finalMessage: "Run needs MON3." });
    expect(buffer.getBufferText()).toContain("Run needs MON3.");
  });

  it("fails with the generic message when the error has no text", async () => {
    const service = serviceWith(async () => {
      throw new Error("");
    });
    const result = await service.executeCommand("probe", new OutputPaneBuffer());
    expect(result.success).toBe(false);
    expect(result.finalMessage).toBeUndefined();
  });

  it("leaves a command that succeeds as it was", async () => {
    const service = serviceWith(async () => ({ success: true, finalMessage: "done" }));
    expect(await service.executeCommand("probe", new OutputPaneBuffer())).toEqual({ success: true, finalMessage: "done" });
  });
});
