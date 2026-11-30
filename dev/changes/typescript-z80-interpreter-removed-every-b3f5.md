---
type: internal
---

The TypeScript Z80 interpreter is removed: every machine runs its CPU in a WASM core, so `Z80Cpu` (8,831 lines) is gone: the register file and the clock, frame and debugger state the hosts use live in `Z80MachineBase` and its CPU-neutral bases `WasmMachineBase` and `MachineCpuState`. Its instruction tests, `Z80NCpu`, the TypeScript frame loop (`MachineFrameRunner`), the hooks only that loop called (interrupt raising, instruction callbacks, contention delays, per-tact callbacks) and the unused TypeScript µPD765 floppy controller and drive went with it.
