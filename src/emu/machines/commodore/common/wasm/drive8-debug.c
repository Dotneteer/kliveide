/*
 * The debugger's stepping of a Commodore machine's two CPUs, the machine's own and drive 8's. `drive8-host.h` has their
 * state and what the machine provides. Include this file after the machine's `Cycle` and `RunSync`, before
 * `z80-debug-loop.c`.
 */

/* The machine CPU's stop table: `z80-debug-loop.c` defines it */
static uint16_t CBM(BreakpointFlags)[0x10000];

/*
 * One instruction: ticks until its opcode fetch is served, then until the next one is pending (a jammed
 * CPU: one tick). The C64's BA can hold the CPU on an opcode fetch for up to 43 cycles (a badline):
 * SYNC stays up while the fetch is held, so waiting for SYNC alone would return without running anything.
 * Called mid-instruction (after a plain frame), it finishes that instruction.
 */
void CBM(ExecuteInstruction)(void) {
  /* --- From the host: one instruction of the debug target; no breakpoint of the other CPU stops it */
  CBM(RunMask) = 0u;
  CBM(RunAccessMask) = 0u;
  CBM(StopCpu) = CBM(DebugTarget);
  CBM(DebugStep)();
}

/* One instruction of the machine's CPU; with `<prefix>DriveWatch` 1, a drive breakpoint ends it early (`<prefix>OtherStop`) */
static void CBM(StepHost)(void) {
  CBM(AudioTakeFrame)();
  CBM(FrameCompleted) = 0;
  CBM(AccessLog).count = 0;
  CBM(DriveHalt) = 0u;
  do {
    CBM(Cycle)();
    if (CBM(DriveHalt)) return;
  } while (CBM(Cpu).sync && !CBM(Cpu).jammed);
  while (!CBM(Cpu).sync && !CBM(Cpu).jammed) {
    CBM(Cycle)();
    if (CBM(DriveHalt)) return;
  }
}

/* Selects the debug target (0 the machine's CPU, 1 drive 8's) */
void CBM(SetDebugTarget)(uint32_t cpu) { CBM(DebugTarget) = cpu != 0u ? 1u : 0u; }
uint32_t CBM(GetDebugTarget)(void) { return CBM(DebugTarget); }
/* Which CPU ended the last debug run or step: its breakpoint, or the target's own stop */
uint32_t CBM(GetStopCpu)(void) { return CBM(StopCpu); }
uint16_t *CBM(DriveBreakpointFlagsPtr)(void) { return CBM(DriveBreakpointFlags); }

/*
 * Whether the machine stands where a history position names exactly: its CPU at the instruction boundary
 * it just reached (not still held there by RDY), the drive owing no cycles. A drive stop is inside one of
 * its instructions or cycles, which the 6502 recorder's positions cannot name (the timeline ends there).
 */
uint32_t CBM(GetPositionExact)(void) {
  if (!CBM(Cpu).sync || CBM(SyncHeld)) return 0u;
  return CBM(Drive8Attached) && drive1541Owes(&CBM(Drive8)) ? 0u : 1u;
}

/*
 * One instruction of drive 8's CPU: whole machine cycles until the drive reaches its next instruction boundary,
 * where the drain stops (the machine's CPU is then anywhere in its instruction). That CPU's breakpoints
 * end it early, at its instruction boundary (`<prefix>OtherStop`). Nothing when the drive is detached or jammed.
 */
static void CBM(StepDrive)(void) {
  if (!CBM(Drive8Attached) || CBM(Drive8).cpu.jammed) return;
  CBM(AudioTakeFrame)();
  CBM(FrameCompleted) = 0;
  CBM(DriveAccessLog).count = 0;
  CBM(DriveHalt) = 0u;
  CBM(DriveWatch) = 2u;
  for (;;) {
    const uint8_t was = CBM(Cpu).sync;
    CBM(Cycle)();
    if (CBM(DriveHalt) || CBM(Drive8).cpu.jammed) break;
    if (!was && CBM(Cpu).sync && !CBM(Cpu).jammed) {
      if ((CBM(BreakpointFlags)[CBM(Cpu).pc] & CBM(RunMask)) != 0u ||
          (CBM(RunAccessMask) != 0u && CBM(AccessHit)(CBM(BreakpointFlags), CBM(RunAccessMask)) != 0u)) {
        CBM(OtherStop) = 1u;
        CBM(StopCpu) = 0u;
        CBM(AccessLog).count = 0u;
        break;
      }
      CBM(AccessLog).count = 0u;
    }
  }
  CBM(DriveWatch) = 0u;
}

/* One step of the debug target (the loop's step, and the host's single step) */
static void CBM(DebugStep)(void) {
  CBM(OtherStop) = 0u;
  if (CBM(DriveLogShown)) {
    CBM(DriveLogShown) = 0u;
    CBM(DriveAccessLog).count = 0u;
  }
  if (CBM(DebugTarget) != 0u) {
    CBM(StepDrive)();
    return;
  }
  CBM(DriveWatch) = CBM(Drive8Attached) && (CBM(RunMask) != 0u || CBM(RunAccessMask) != 0u) ? 1u : 0u;
  CBM(StepHost)();
  CBM(DriveWatch) = 0u;
  CBM(RunSync)();
}
