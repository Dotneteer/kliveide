import type { BasicProgramToInject, CodeToInject } from "@common/abstractions/CodeToInject";
import type { CodeInjectionFlow, CodeInjectionStep } from "@emu/abstractions/CodeInjectionFlow";

import { installBasicProgram } from "@common/basic/basicProgramImage";
import { SpectrumKeyCode } from "@emu/machines/zxSpectrum/SpectrumKeyCode";

/*
 * Running a Sinclair BASIC listing (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D2, D6): the machine's
 * own code-injection flow takes it to the editor (48 BASIC, 128 BASIC or +3 BASIC), the `Inject` step
 * puts the program where LOAD puts one, and the editor goes on from where it was. Run types RUN:
 * in 48 BASIC as the keyword's key, in 128 and +3 BASIC letter by letter, as their editor wants.
 */

/** The SP_KEY_WAIT of `ZxSpectrumBase`: the host's time between queued keys */
const KEY_WAIT = 250;

/** The flows that end in 48 BASIC; the others end in the 128K's or the +3's editor */
const BASIC48_MODELS = new Set(["sp48"]);

/** Puts a program at PROG and sets the system variables, through the machine's own memory */
export function injectBasicProgram (
  machine: { doReadMemory(address: number): number; doWriteMemory(address: number, value: number): void },
  program: BasicProgramToInject
): void {
  installBasicProgram(
    {
      peekWord: (address) => machine.doReadMemory(address) | (machine.doReadMemory(address + 1) << 8),
      poke: (address, bytes) => {
        const values = typeof bytes === "number" ? [bytes] : Array.from(bytes);
        values.forEach((value, i) => machine.doWriteMemory((address + i) & 0xffff, value));
      }
    },
    program.bytes
  );
}

/**
 * The flow for a BASIC program: the machine's flow to its `Inject` step, the editor started where
 * it was (no return address, the PC kept), and RUN typed for Run
 * @param flow The machine's code-injection flow for the model
 * @param model The flow's model (`sp48` is 48 BASIC)
 * @param program The program
 */
export function basicProgramFlow (flow: CodeInjectionFlow, model: string, program: BasicProgramToInject): CodeInjectionFlow {
  const inject = flow.findIndex((step) => step.type === "Inject");
  if (inject < 0) throw new Error("This machine cannot take a BASIC program.");
  const steps: CodeInjectionStep[] = [...flow.slice(0, inject + 1), { type: "KeepPc" }, { type: "Start" }];
  if (!program.run) return steps;

  const key = (primary: number, message: string, delayFrames = 0): CodeInjectionStep => ({
    type: "QueueKey",
    primary,
    wait: KEY_WAIT,
    message,
    ...(delayFrames ? { delayFrames } : {})
  });
  const digits = program.autostart === undefined ? "" : String(program.autostart);
  const digitKeys = Array.from(digits, (d) => key(SpectrumKeyCode[`N${d}`], d));
  if (BASIC48_MODELS.has(model)) {
    // --- In K mode, R is RUN
    steps.push(key(SpectrumKeyCode.R, "RUN"), ...digitKeys);
  } else {
    // --- The 128 editor lists the program on its screen before it reads the keyboard: the first
    // --- letter waits for that (25 frames do for an empty screen, not for one with a program)
    steps.push(key(SpectrumKeyCode.R, "r", 50), key(SpectrumKeyCode.U, "u"), key(SpectrumKeyCode.N, "n"));
    if (digits) steps.push(key(SpectrumKeyCode.Space, " "), ...digitKeys);
  }
  steps.push({ type: "QueueKey", primary: SpectrumKeyCode.Enter, wait: 0, message: "ENTER" });
  return steps;
}

/** The flow a code injection runs: a BASIC program's, or the machine's own */
export function injectionFlowFor (flow: CodeInjectionFlow, code: CodeToInject | undefined): CodeInjectionFlow {
  return code?.basicProgram ? basicProgramFlow(flow, code.model, code.basicProgram) : flow;
}
