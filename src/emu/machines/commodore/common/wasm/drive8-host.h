/*
 * Drive 8 inside a Commodore machine's core, first half: what stands before the machine's bus code. The state the
 * debugger keeps for the machine's two CPUs, the hooks `drive1541.c` calls, the drive with its disk and sounds, the
 * lazy scheduling, and the macros that make the shared debugger files two-CPU ones. The rest is in three files the
 * machine includes among its own: `drive8-exports.c` (the host's exports), `drive8-debug.c` (the debugger's step) and
 * `drive8-coverage.c` (last). Taken out of the C64's `c64.c` for the VIC-20 (COMMODORE_PLAN.md Phase 9, step 9b);
 * every name is resolved at compile time, so a core pays for it what it paid with the code of its own.
 *
 * A machine defines `CBM_CORE_PREFIX` (its export prefix, `c64`), includes this file after `m6502.c`, `via6522.c`,
 * `iec.c` and `gcr-disk.c`, and gives these names, each under the prefix (`c64Cpu`, `c64Cycle`, ...):
 *   - before this file: `Cpu`, its `M6502`;
 *   - anywhere after it:
 *       `Cycle()`           one cycle of the whole machine. It returns early when a drain it runs says the debugger
 *                           stopped the drive, and leaves the drive its cycles through `drive1541Tick`, or, when
 *                           `<prefix>DriveLazy()`, adds them to the drive's accumulator;
 *       `RunSync()`         runs what every chip owes, before a run returns to the host;
 *       `AudioSampleRate`   the host's sample rate (a `uint32_t`), for the drive's sounds;
 *       `AudioTakeFrame()`  a run export starts: the host has read the finished frame's samples;
 *       `FrameCompleted`    set by the cycle that ends a frame;
 *       `SyncHeld`          the CPU waits at an opcode fetch it already stood at (always 0 on a machine that never
 *                           stalls its CPU);
 *       `Peek(address)`     the CPU's view of a byte, without side effects.
 * The bus code calls `<prefix>DriveSync()` before it reads or drives the serial lines, and records the machine CPU's
 * data accesses into `<prefix>AccessLog` while `<prefix>Capture` is set. The power-on calls `drive1541PowerOn` with
 * the machine's crystal and divider. The build script takes the exports and the volatile statics from
 * `dev/scripts/drive8-host-exports.cjs`.
 *
 * With this file included, `m6502-cpu-exports.c`, `z80-debug-loop.c` and `z80-condition.c` need only their prefix:
 * the macros at the end of this file give them both CPUs (0 the machine's, 1 drive 8's).
 */
#ifndef CBM_CORE_PREFIX
#error "Define CBM_CORE_PREFIX before including drive8-host.h"
#endif

/* `CBM(Name)` is the machine's `<prefix>Name` */
#define CBM_PASTE2(a, b) a##b
#define CBM_PASTE(a, b) CBM_PASTE2(a, b)
#define CBM(name) CBM_PASTE(CBM_CORE_PREFIX, name)

/* ------------------------------------------------------------------------------------------------
 * The debugger's two CPUs (IDE_INTEGRATION.md step 7g, DRIVE_1541.md D-6g5; the two-CPU bare machine
 * `test/harness/m6502/m6502-dual.c` proved the model): the machine's CPU (index 0) and drive 8's 6502 (index 1),
 * each with its own breakpoint table and access log. One is the debug target: the in-core loop steps it and
 * checks its breakpoints; the other's breakpoints stop the machine at that CPU's instruction boundary, inside
 * the target's instruction. All of it is volatile debugging state.
 * ---------------------------------------------------------------------------------------------- */

/* --- The debug run's bus records */
static M6502AccessLog CBM(AccessLog);
static M6502AccessLog CBM(DriveAccessLog);
static uint8_t CBM(Capture);

static uint16_t CBM(DriveBreakpointFlags)[0x10000];
/* The debug target: 0 the machine's CPU, 1 drive 8's */
static uint32_t CBM(DebugTarget);
/* The run's masks, for the other CPU's breakpoints */
static uint32_t CBM(RunMask);
static uint32_t CBM(RunAccessMask);
/* What the drain watches: 0 nothing, 1 the drive's breakpoints (the machine's CPU is the target), 2 the end of a drive step */
static uint8_t CBM(DriveWatch);
/* The drain stopped at the drive's instruction boundary in the last cycle */
static uint8_t CBM(DriveHalt);
/* A drive stop left its instruction's accesses in the log for the host */
static uint8_t CBM(DriveLogShown);
/* The other CPU's breakpoint ended the step, and which CPU stopped the last run */
static uint8_t CBM(OtherStop);
static uint32_t CBM(StopCpu);

static uint32_t CBM(DriveAccessHit)(uint32_t accessMask) {
  const uint32_t count = CBM(DriveAccessLog).count < M6502_ACCESS_LOG_CAPACITY ? CBM(DriveAccessLog).count : M6502_ACCESS_LOG_CAPACITY;
  for (uint32_t i = 0u; i < count; i++) {
    const uint32_t entry = CBM(DriveAccessLog).entries[i];
    const uint32_t bit = (entry & M6502_ACCESS_WRITE) != 0u ? 0x10u : 0x08u;
    if ((CBM(DriveBreakpointFlags)[entry & 0xffffu] & bit & accessMask) != 0u) return 1u;
  }
  return 0u;
}

/* After a drive cycle that brought its CPU to an instruction boundary: stop there? */
static uint32_t CBM(DriveCheckStop)(uint8_t sync, uint16_t pc, uint8_t wasSync) {
  if (wasSync || !sync) return 0u;
  if (CBM(DriveWatch) == 2u) {
    CBM(DriveHalt) = 1u;
    return 1u;
  }
  if ((CBM(DriveBreakpointFlags)[pc] & CBM(RunMask)) != 0u ||
      (CBM(RunAccessMask) != 0u && CBM(DriveAccessHit)(CBM(RunAccessMask)) != 0u)) {
    CBM(DriveHalt) = 1u;
    CBM(OtherStop) = 1u;
    CBM(StopCpu) = 1u;
    /* --- The host reads the instruction's accesses; the next step empties the log */
    CBM(DriveLogShown) = 1u;
    return 1u;
  }
  CBM(DriveAccessLog).count = 0u;
  return 0u;
}

/*
 * Drive 8's code coverage (`dev/plans/commodore/ROM_ANNOTATIONS.md` Phase 5): what the drive's CPU did to each
 * address of its 64K, for the ROM annotation tools' code/data map of the DOS. Flags only, in the access profile's
 * bits (`Z80_PF_E/C/R/W`): the profile's time, counters and call tracker are the machine's CPU's, and its layout stays
 * the host's. Off by default; `<prefix>SetDriveCoverage(1)` clears it and starts, a replay does not count. Volatile.
 */
static uint8_t CBM(DriveCoverageOn);
static uint8_t CBM(DriveCoverage)[0x10000];
static __attribute__((noinline)) void CBM(DriveCoverageAccess)(const M6502 *c);
static __attribute__((noinline)) void CBM(DriveCoverageCycle)(const M6502 *c, uint8_t wasSync);

#define DRIVE1541_AFTER_SERVE(d)                                                              \
  do {                                                                                        \
    if (CBM(Capture) && !(d)->cpu.dummy && !(d)->cpu.code)                                    \
      m6502AccessLogRecord(&CBM(DriveAccessLog), (d)->cpu.addr, (d)->cpu.data, !(d)->cpu.rw); \
    if (CBM(DriveCoverageOn)) CBM(DriveCoverageAccess)(&(d)->cpu);                            \
  } while (0)
#define DRIVE1541_STOP_AFTER_CYCLE(d, wasSync)                                           \
  ((CBM(DriveCoverageOn) ? CBM(DriveCoverageCycle)(&(d)->cpu, (wasSync)) : (void)0),     \
   CBM(DriveWatch) != 0u && CBM(DriveCheckStop)((d)->cpu.sync, (d)->cpu.pc, (wasSync)) != 0u)
#include "drive1541.c"
#include "drive-sound.c"

/* ------------------------------------------------------------------------------------------------
 * The drive, its disk and its sounds
 * ---------------------------------------------------------------------------------------------- */

/* --- The IEC bus and drive 8 (`dev/plans/commodore/DRIVE_1541.md`, step 6c): attached by default, as a machine
   with its 1541; `<prefix>SetDrive8` takes it off the bus (and its cost off the cycle) */
static Iec CBM(Iec);
static Drive1541 CBM(Drive8);
static uint8_t CBM(Drive8Attached) = 1;
static uint8_t CBM(DriveRom)[DRIVE1541_ROM_SIZE];
/* --- The disk in drive 8 (step 6d): its surface, uploaded by the image readers (`D64File.ts`); it stays in the
   drive over a power cycle */
static GcrDisk CBM(Disk8);

/* Drive 8's motor and stepper sounds (`drive-sound.c`, step 7k): off unless the host sets a level. The machine's audio
   file defines the host's rate, adds a sample to its mix and exports the level (`<prefix>SetDriveSound`) */
static uint32_t CBM(AudioSampleRate);
static DriveSound CBM(DriveSound);

/* Drive 8's sound for one host sample (0 while it is off the bus or the sounds are off) */
static inline float CBM(DriveSoundSample)(void) {
  const uint8_t on = CBM(Drive8Attached);
  const uint8_t pins = on ? via6522PinsB(&CBM(Drive8).via2) : 0;
  return driveSoundSample(&CBM(DriveSound), CBM(AudioSampleRate), (uint8_t)(on && CBM(Drive8).head.motor),
                          (uint8_t)(pins & 3u), CBM(Drive8).head.halfTrack);
}

/*
 * Drive 8 runs lazily (C64.md §11, 8e) while nothing watches it: no debugger stop or step on it, no access capture, no
 * drive sounds (they sample its motor and head as time goes). Its cycles are owed then, and run before the host touches
 * the serial bus (on the C64, CIA2's port A or its direction) and before any run returns to the host, so whatever reads
 * the machine sees the drive where the eager drain would have it. The drive's only input is the host's lines, which
 * stay as they are between those points, and the host's only view of the drive is the bus, so the order of their cycles
 * is the eager one; `test/c64-hw/drive-lazy.test.ts` proves it. A run of drive cycles in one go is cheaper than one
 * drain after every host cycle. DRIVE8_LAZY=0 builds the eager drain.
 */
#ifndef DRIVE8_LAZY
#define DRIVE8_LAZY 1
#endif
static inline uint8_t CBM(DriveLazy)(void) {
#if DRIVE8_LAZY
  return (uint8_t)(CBM(DriveWatch) == 0u && CBM(DebugTarget) == 0u && !CBM(Capture) && CBM(DriveSound).level == 0.0f);
#else
  return 0u;
#endif
}

/* Runs the drive cycles a lazy drive owes (nothing when it drains eagerly: a stop's cycles keep their place) */
static inline void CBM(DriveSync)(void) {
  if (CBM(Drive8Attached) && drive1541Owes(&CBM(Drive8)) && CBM(DriveLazy)()) drive1541Drain(&CBM(Drive8), &CBM(Iec));
}

/* ------------------------------------------------------------------------------------------------
 * The debug run, and the shared debugger files' view of both CPUs
 * ---------------------------------------------------------------------------------------------- */

/* One step of the debug target (`drive8-debug.c`) */
static void CBM(DebugStep)(void);

static inline uint32_t CBM(AccessHit)(const uint16_t *flags, uint32_t accessMask) {
  const uint32_t count = CBM(AccessLog).count < M6502_ACCESS_LOG_CAPACITY ? CBM(AccessLog).count : M6502_ACCESS_LOG_CAPACITY;
  for (uint32_t i = 0u; i < count; i++) {
    const uint32_t entry = CBM(AccessLog).entries[i];
    const uint32_t bit = (entry & M6502_ACCESS_WRITE) != 0u ? 0x10u : 0x08u;
    if ((flags[entry & 0xffffu] & bit & accessMask) != 0u) return 1u;
  }
  return 0u;
}

/* --- A run of the in-core loop: the masks, and the drive's breakpoints watched while the machine's CPU is
   --- the target */
static inline void CBM(DebugBegin)(uint32_t mask, uint32_t accessMask) {
  CBM(RunMask) = mask;
  CBM(RunAccessMask) = accessMask;
  CBM(StopCpu) = CBM(DebugTarget);
  CBM(OtherStop) = 0u;
}

/* --- `m6502-cpu-exports.c`: every CPU export takes the CPU's index first (its indexed mode) */
#define M6502_EXPORT_CPU_AT(index) ((index) != 0u ? &CBM(Drive8).cpu : &CBM(Cpu))
#define M6502_EXPORT_ACCESS_LOG_AT(index) ((index) != 0u ? &CBM(DriveAccessLog) : &CBM(AccessLog))

/* --- `z80-debug-loop.c`: the loop runs the debug target */
#define Z80_DEBUG_LOOP_PC() (CBM(DebugTarget) != 0u ? CBM(Drive8).cpu.pc : CBM(Cpu).pc)
#define Z80_DEBUG_LOOP_STEP() CBM(DebugStep)()
#define Z80_DEBUG_LOOP_HISTORY_STOP_NOW() m6502HistoryStopNow()
#define Z80_DEBUG_LOOP_FRAME_COMPLETED CBM(FrameCompleted)
#define Z80_DEBUG_LOOP_STOP() CBM(OtherStop)
#define Z80_DEBUG_LOOP_FLAGS(pc) (CBM(DebugTarget) != 0u ? CBM(DriveBreakpointFlags)[pc] : CBM(BreakpointFlags)[pc])
#define Z80_DEBUG_LOOP_BEGIN(extraStop, mask, accessMask) CBM(DebugBegin)(mask, accessMask)
#define Z80_DEBUG_LOOP_ACCESS_HIT(accessMask) \
  (CBM(DebugTarget) != 0u ? CBM(DriveAccessHit)(accessMask) : CBM(AccessHit)(CBM(BreakpointFlags), accessMask))

/* --- `m6502-condition.h`: conditions read the debug target's registers and address space */
#define M6502_CONDITION_CPU (CBM(DebugTarget) != 0u ? &CBM(Drive8).cpu : &CBM(Cpu))
#define COND_PEEK(address) \
  (CBM(DebugTarget) != 0u ? drive1541Peek(&CBM(Drive8), (uint16_t)(address)) : (uint8_t)CBM(Peek)(address))
