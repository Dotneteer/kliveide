import { describe, expect, it } from "vitest";
import {
  FALLBACK_SESSION_MACHINE,
  getModelConfig,
  machineRegistry,
  newProjectModelOf,
  resolveSavedMachine
} from "@common/machines/machine-registry";

/*
 * The machine the last session saved, as the startup restores it. Settings that named the C64 without
 * a model made the startup try the ZX Spectrum's "pal" model on it; the C64 has none, its start threw,
 * and the rest of the startup never ran - so no save ever wrote the session back, and Klive reopened
 * the same project at every start whatever had been open.
 */
describe("resolveSavedMachine", () => {
  it("keeps a saved machine and model the registry has, with their configuration", () => {
    const config = { ...getModelConfig("c64", "c64-ntsc") };
    expect(resolveSavedMachine("c64", "c64-ntsc", config)).toEqual({ machineId: "c64", modelId: "c64-ntsc", config });
  });

  it("gives a machine saved without a model its own default model, not the Spectrum's", () => {
    const model = newProjectModelOf("c64");
    expect(model).toBeDefined();
    expect(resolveSavedMachine("c64", undefined, undefined)).toEqual({
      machineId: "c64",
      modelId: model,
      config: getModelConfig("c64", model)
    });
  });

  it("replaces a model the machine does not have, and drops the configuration saved with it", () => {
    const result = resolveSavedMachine("c64", "pal", { someKey: 1 });
    expect(result.machineId).toBe("c64");
    expect(result.modelId).toBe(newProjectModelOf("c64"));
    expect(result.config).toEqual(getModelConfig("c64", result.modelId));
  });

  it("uses the model a model-less reference means, where the machine has one", () => {
    expect(resolveSavedMachine("sp128", undefined, undefined).modelId).toBe("sp128");
  });

  it("starts an unknown or missing machine as the fallback", () => {
    expect(resolveSavedMachine("no-such-machine", "x", { a: 1 })).toEqual({ ...FALLBACK_SESSION_MACHINE, config: undefined });
    expect(resolveSavedMachine(undefined, undefined, undefined)).toEqual({
      ...FALLBACK_SESSION_MACHINE,
      config: undefined
    });
  });

  it("falls back to a machine and model the registry has", () => {
    const machine = machineRegistry.find((m) => m.machineId === FALLBACK_SESSION_MACHINE.machineId);
    expect(machine?.models?.some((m) => m.modelId === FALLBACK_SESSION_MACHINE.modelId)).toBe(true);
  });

  it("gives every registered machine a model it has when the saved one is missing", () => {
    for (const machine of machineRegistry) {
      const { modelId } = resolveSavedMachine(machine.machineId, undefined, undefined);
      if (machine.models?.length) {
        expect(machine.models.map((m) => m.modelId), machine.machineId).toContain(modelId);
      }
    }
  });
});
