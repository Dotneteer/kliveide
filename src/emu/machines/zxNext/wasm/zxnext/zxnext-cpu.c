#include "zxnext-cpu.h"
#include "zxnext-copper.h"
#include "zxnext-trace.h"
#include "zxnext-ula.h"
#include "zxnext-psg.h"

static uint32_t zxnextSharedCpuExecutedInstructions;
/* The T-states spent so far on the 28 MHz read wait: `tacts` less these is what the instructions take
   by themselves (zxnext-tape.c measures a SAVE's pulses with it) */
static uint32_t zxnextCpuReadWaitTacts;

static uint32_t zxnextCpuSharedReadMemory(uint32_t address);
static uint32_t zxnextCpuSharedFetchCodeByte(uint32_t address);
static void zxnextCpuSharedWriteMemory(uint32_t address, uint32_t value);
static uint32_t zxnextCpuSharedReadPort(uint32_t address);
static void zxnextCpuSharedWritePort(uint32_t address, uint32_t value);
static void zxnextCpuSharedWriteTbBlue(uint32_t address, uint32_t value);
static inline void zxnextCpuTactPlusN(uint32_t value);
static inline void zxnextCpuDelayMemoryRead(uint32_t address);
static inline void zxnextCpuDelayMemoryWrite(uint32_t address);
static inline void zxnextCpuDelayPortAccess(uint32_t address);
static inline void zxnextCpuDelayPortReadHead(uint32_t address);
static inline void zxnextCpuDelayPortReadTail(uint32_t address);
static inline uint32_t zxnextCpuShouldRaiseInt(void);
static inline uint32_t zxnextCpuPulseIntLow(void);
static inline void zxnextCpuCaptureVideoInterrupts(void);

/* zxnext.vhd ~1784: during a stackless NMI acknowledge (`z80_stackless_nmi`) the CPU's push cycles run
   with MREQ held high - SP moves and the cycles take their time, but no byte reaches memory. */
static uint8_t zxnextCpuMreqSuppressed;

/* The frame ended with the DMA holding the bus (BUSREQ) and no instruction has run since: the CPU
   panel's "snoozed" */
static uint8_t zxnextCpuHeldAtFrameEnd;

#define Z80_EXTERNAL_BUS 1
/* The Next's CPU is the FPGA's T80N: its flags and ED B6 follow t80n*.vhd, not a Zilog Z80 (z80.c,
 * D1-D8; checked against the simulated VHDL by test/vhdl/f1/) */
#define Z80_T80N 1
#define Z80_MEMORY_PTR() zxnextMemory
#define Z80_READ_MEMORY(address) zxnextCpuSharedReadMemory(address)
#define Z80_FETCH_CODE_BYTE(address) zxnextCpuSharedFetchCodeByte(address)
#define Z80_WRITE_MEMORY(address, value) zxnextCpuSharedWriteMemory(address, value)
#define Z80_POKE_MEMORY(address, value) zxnextCpuSharedWriteMemory(address, value)
#define Z80_READ_PORT(address) zxnextCpuSharedReadPort(address)
#define Z80_WRITE_PORT(address, value) zxnextCpuSharedWritePort(address, value)
#define Z80_WRITE_TBBLUE(address, value) zxnextCpuSharedWriteTbBlue(address, value)
#define Z80_TACT_PLUS_N(value) zxnextCpuTactPlusN(value)
/* The access log (z80.c) records in debug steps and traced frames only; the stackless NMI's pushes
   never reach memory, so they are not logged either */
#define Z80_CAPTURE_BUS_EVENTS() zxnextCaptureBusEvents
/* The log is written only while capturing (debug runs): out of line, so it does not grow every opcode (z80.c) */
#define Z80_ACCESS_LOG_NOINLINE 1
#define Z80_MEMORY_WRITE_SUPPRESSED() zxnextCpuMreqSuppressed
/* DivMMC: a delayed automap takes effect after the opcode's M1 cycle (ZxNextMachine afterOpcodeFetch) */
#define Z80_AFTER_OPCODE_FETCH() zxDivMmcAfterM1()
#define Z80_DELAY_MEMORY_READ(address) zxnextCpuDelayMemoryRead(address)
#define Z80_DELAY_MEMORY_WRITE(address) zxnextCpuDelayMemoryWrite(address)
static inline void zxnextCpuDelayContendedMemory(uint32_t address, uint32_t memoryCycle);
#define Z80_DELAY_ADDRESS_BUS_ACCESS(address) zxnextCpuDelayContendedMemory((uint32_t)(address), 0u)
/* A port read samples 2 T into its 4 T I/O cycle (F3-2: the simulated core's IN sees the line counter,
   the ULA interrupt flag and the CTC as of then, test/vhdl/f3/probes.cjs); the cycle's length stays 4 T */
#define Z80_DELAY_PORT_READ(address) zxnextCpuDelayPortReadHead(address)
#define Z80_DELAY_PORT_READ_TAIL(address) zxnextCpuDelayPortReadTail(address)
#define Z80_DELAY_PORT_WRITE(address) zxnextCpuDelayPortReadHead(address)
#define Z80_DELAY_PORT_WRITE_TAIL(address) zxnextCpuDelayPortReadTail(address)

/* The execution-history recorder's hooks (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md`); the recorder
   itself and this machine's macros for it are at the end of zxnext.c */
#include "../../../../z80/wasm/z80-history.h"
static void zxnextHistoryDmaHold(uint32_t cpuTacts, uint16_t src, uint16_t dest, uint32_t frame, uint32_t frameTact);
/* The access profile's hooks (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md`); the module and this
   machine's mapping for it are at the end of zxnext.c */
#include "../../../../z80/wasm/z80-profile.h"

#include "../../../../z80/wasm/z80.c"
/* The CPU's registers and debugger state, exported as `zxnextGetCpuAf` ... (WASM_CORE_LEAN_AND_DEBUG_PLAN D8) */
#define Z80_EXPORT_PREFIX zxnext
/* The Next keeps its own last-port record (zxnext-ports.c) */
#define Z80_EXPORT_NO_LAST_PORT 1
#include "../../../../z80/wasm/z80-cpu-exports.c"

static inline uint32_t zxnextCpuTactScale(void) {
  return cpuTactScale;
}

static inline void zxnextCpuMarkFrameCompleted(void) {
  // --- The picture of the frame that just ended, before anything resets for the next one.
  zxnextRasterFinishFrame();
  frames++;
  frameCompleted = 1;
  zxnextUlaOnFrameCompleted();
  zxnextCopperOnFrameCompleted();
  zxnextPrevFrameIntStart = zxnextTimingIntStart;
  zxnextPrevFrameTacts = ZXNEXT_RENDERING_TACTS_IN_FRAME;
  /* The next frame runs on the raster NextReg $03 selects now (NextComposedScreenDevice.onNewFrame) */
  zxnextTimingSelect();
}

/* The mixer's own first test, inline: most tick groups fall between two samples, and the call is not free */
static inline void zxnextCpuAudioMixerTick(void) {
  if ((int64_t)frameTacts28 * (int64_t)zxnextAudioSampleRate >= zxnextMixerNextSampleTactScaled)
    zxnextAudioMixerSetNextSample(frameTacts28);
}

/*
 * A CPU speed change waiting to reach the clock (F3-5). cpu_speed latches at the next CPU edge with no
 * bus cycle under way (zxnext.vhd ~5755-5766), one T-state on the old clock in the simulated core, and the
 * board's glitch-free BUFGMUX_1s then hand over on the new clock's next edge, strictly after the switch:
 * the clock pauses until the frame's 28 MHz count reaches the next multiple of the new clock's period
 * (18 speed probes, probes-timing.cjs group S, every phase of 3.5 <-> 28 MHz).
 */
static inline __attribute__((always_inline)) void zxnextCpuTactPlusNTicks(uint32_t value, uint32_t extraTicks);

static inline void zxnextCpuTactPlusN(uint32_t value) {
  if (__builtin_expect(zxnextCpuScalePending != 0u, 0)) {
    zxnextCpuTactPlusNTicks(1u, 0u);
    zxnextCpuScalePending = 0u;
    cpuTactScale = zxnextCpuPendingScale;
    const uint32_t pause = cpuTactScale - frameTacts28 % cpuTactScale;
    zxnextCpuTactPlusNTicks(value - 1u, pause);
    return;
  }
  zxnextCpuTactPlusNTicks(value, 0u);
}

/* The frame ends inside a tick group: once a frame, so out of line */
__attribute__((noinline)) static void zxnextCpuFrameWrap(void) {
  while (frameTacts28 >= ZXNEXT_TACTS_IN_FRAME) {
    zxnextCtcOnFrameCompleted();
    zxnextPsgOnFrameWrap(ZXNEXT_TACTS_IN_FRAME);
    frameTacts28 -= ZXNEXT_TACTS_IN_FRAME;
    zxnextAudioMixerOnFrameWrap();
#if ZXNEXT_CORE_VERSION >= 30204
    zxnextInputOnFrameWrap(ZXNEXT_TACTS_IN_FRAME); /* the MD pad reset (zxnext-input.c) */
#endif
    zxnextCpuMarkFrameCompleted();
  }
}

/*
 * The tick hub: every T-state group the CPU spends goes through here (about 300,000 calls in a 28 MHz
 * frame), so it is inlined at its call sites and everything it does only now and then is out of line.
 */
static inline __attribute__((always_inline)) void zxnextCpuTactPlusNTicks(uint32_t value, uint32_t extraTicks) {
  cpu.tacts += value;
  tacts += value;
  const uint32_t ticks28 = value * zxnextCpuTactScale() + extraTicks;
  frameTacts28 += ticks28;
#ifndef Z80_BENCH_STRIP_DEBUG
  zxnextProfileTicks28 += ticks28;
#endif
  if (__builtin_expect(frameTacts28 >= ZXNEXT_TACTS_IN_FRAME, 0)) zxnextCpuFrameWrap();
  currentFrameTact = frameTacts28 >> 2;
  // Advance the copper's beam to the current ULA tact. The `frameCompleted` guard mirrors
  // `ZxNextMachine.onTactIncremented`, which returns early once the frame is done: a frame
  // can complete part-way through an instruction, and the remaining tact groups of that
  // instruction must not tick the copper into the next frame.
  if (frameCompleted == 0u && zxnextCopperIsActive()) zxnextCopperAdvanceTo(currentFrameTact);
  zxnextCpuCaptureVideoInterrupts();
  zxnextBeeperSetTacts(tacts);
  zxnextCpuAudioMixerTick();
}

/* Before an instruction: a speed change still pending reaches the clock now, on the new clock's edge
   (the instruction's first edge has no bus cycle under way) */
static inline void zxnextCpuSyncTactScale(void) {
  if (zxnextCpuScalePending) {
    zxnextCpuScalePending = 0u;
    cpuTactScale = zxnextCpuPendingScale;
    zxnextCpuTactPlusNTicks(0u, cpuTactScale - frameTacts28 % cpuTactScale);
    return;
  }
  cpuTactScale = 8u >> (cpuEffectiveSpeed & 0x03u);
}

/*
 * Charge a DMA byte's clocks. The DMA runs from the 28 MHz system clock, so its clocks go to the
 * frame unscaled, and the CPU T-state counters advance by the equivalent (at least one), as in
 * ZxNextMachine.tactPlusDmaTicks.
 */
/*
 * After a DMA hold of many clocks: a video interrupt pulse that started and ended inside it (at 28 MHz the
 * pulse is 8 HC, a prescaled byte thousands of clocks) still latched its status (im2_peripheral; the
 * capture below samples only the tact after the hold). `fromTact` is where the hold started; a hold that
 * crossed a frame end is checked from the new frame's start.
 */
static uint8_t zxnextCpuPrevUlaPulse;
static uint8_t zxnextCpuPrevLinePulse;

static inline void zxnextCpuCaptureVideoInterruptsOver(uint32_t fromTact) {
  const uint32_t toTact = currentFrameTact;
  if (toTact <= fromTact + 1u) return;
  const uint32_t ulaStart = zxnextTimingIntStart;
  if (!ulaInterruptDisabled && ulaStart > fromTact && ulaStart < toTact && !zxnextCpuPrevUlaPulse)
    zxnextInterruptsRequest(ZXNEXT_INT_ULA, 1, 0);
  const uint32_t lineStart = zxnextVideoLineIntStart();
  if (lineInterruptEnabled && lineStart != 0xffffffffu && lineStart > fromTact && lineStart < toTact && !zxnextCpuPrevLinePulse)
    zxnextInterruptsRequest(ZXNEXT_INT_LINE, 1, 0);
}

static inline void zxnextCpuTactPlusDmaTicks(uint32_t ticks) {
  const uint32_t fromFrames = frames;
  const uint32_t fromTact = currentFrameTact;
  const uint32_t scale = zxnextCpuTactScale();
  uint32_t cpuTacts = (ticks + scale - 1u) / scale;
  if (cpuTacts == 0u) cpuTacts = 1u;
  cpu.tacts += cpuTacts;
  tacts += cpuTacts;
  frameTacts28 += ticks;
#ifndef Z80_BENCH_STRIP_DEBUG
  zxnextProfileTicks28 += ticks;
#endif
  /* The DMA holds the bus before the instruction: its time is a header bucket, never an address's
     (D7, trap T5). Every hold reaches the frame through here, so this is the one charge site. */
  if (z80ProfileHeader.enabled) z80ProfileChargeBucket(Z80_PROFILE_BUCKET_DMA, ticks);
  while (frameTacts28 >= ZXNEXT_TACTS_IN_FRAME) {
    zxnextCtcOnFrameCompleted();
    zxnextPsgOnFrameWrap(ZXNEXT_TACTS_IN_FRAME);
    frameTacts28 -= ZXNEXT_TACTS_IN_FRAME;
    zxnextAudioMixerOnFrameWrap();
#if ZXNEXT_CORE_VERSION >= 30204
    zxnextInputOnFrameWrap(ZXNEXT_TACTS_IN_FRAME); /* the MD pad reset (zxnext-input.c) */
#endif
    zxnextCpuMarkFrameCompleted();
  }
  currentFrameTact = frameTacts28 >> 2;
  if (frameCompleted == 0u && zxnextCopperIsActive()) zxnextCopperAdvanceTo(currentFrameTact);
  zxnextCpuCaptureVideoInterruptsOver(frames == fromFrames ? fromTact : 0u);
  zxnextCpuCaptureVideoInterrupts();
  zxnextBeeperSetTacts(tacts);
  zxnextCpuAudioMixerTick();
}

/*
 * Run the DMA while it owns, or is about to request, the bus (ZxNextMachine.runDmaUntilCpuCanRun).
 *
 * Called before every instruction. The CPU grants a bus request at once, and a continuous transfer
 * keeps the bus until its block is done, so the whole block moves before the next instruction. Paced
 * burst mode releases the bus between bytes and lets the CPU run in between. Returns 1 when the frame
 * ended while the DMA still had the bus: the CPU runs no instruction in this pass, the frame loop
 * starts the next frame and the DMA goes on before the next instruction (ZxNextMachine isCpuSnoozed).
 */
/*
 * Whether the instruction at PC is one M-cycle (its opcode fetch, perhaps with extra T-states, and no
 * other bus cycle): the T80 grants BUSRQ at the end of an M-cycle, so such an instruction ends before a
 * request seen during it is granted. Prefixed instructions have a second M1; a HALT repeats its M1.
 */
static inline uint32_t zxnextCpuNextIsOneMCycle(void) {
  const uint8_t op = (uint8_t)zxnextMemoryReadMapped(z80GetPc() & 0xffffu);
  if (op >= 0x40u && op <= 0x7fu) return op == 0x76u || ((op & 0x07u) != 0x06u && (op & 0xf8u) != 0x70u);
  if (op >= 0x80u && op <= 0xbfu) return (op & 0x07u) != 0x06u;
  switch (op) {
    case 0x00u: case 0x03u: case 0x13u: case 0x23u: case 0x33u: case 0x0bu: case 0x1bu: case 0x2bu: case 0x3bu:
    case 0x04u: case 0x0cu: case 0x14u: case 0x1cu: case 0x24u: case 0x2cu: case 0x3cu:
    case 0x05u: case 0x0du: case 0x15u: case 0x1du: case 0x25u: case 0x2du: case 0x3du:
    case 0x07u: case 0x0fu: case 0x17u: case 0x1fu: case 0x27u: case 0x2fu: case 0x37u: case 0x3fu:
    case 0x08u: case 0xd9u: case 0xebu: case 0xe9u: case 0xf9u: case 0xf3u: case 0xfbu:
      return 1u;
    default:
      return 0u;
  }
}

/*
 * Runs the DMA while it holds or requests the bus. Returns 0 when the CPU may run its instruction, 1
 * when the frame ended with the DMA holding the bus, and 2 when a DMA stop (zxnext-dma.c, plan §12)
 * fired inside the transfer: the CPU step returns before the instruction, as at a frame end, and the
 * next call carries on with the transfer.
 */
static uint32_t zxnextCpuRunDma(void) {
  if (!zxnextDmaIsActive()) return 0;
  uint32_t held = 0u;
  for (uint32_t step = 0; step < 0x20000u; step++) {
    if (dmaGrantAfterNextM1) {
      /* a request first seen in the next instruction's M1 (zxnext-dma.c dmaGrantAfterNextM1) */
      dmaGrantAfterNextM1 = 0u;
      if (zxnextCpuNextIsOneMCycle()) return 0;
    }
    zxnextDmaAcknowledgeBusIfRequested();
    /* The bus timeline (§13.1): a hold opens when the bus is acknowledged; the transfers ring (§14.1)
       uses the same tracker for its lost interrupts */
    if ((zxnextDmaBusEnabled | zxnextDmaXferEnabled) && dmaBusAcknowledged && !zxnextDmaBusOpen) zxnextDmaBusOpenHold(zxnextDmaSysTact());
    const uint32_t ticks = zxnextDmaStep();
    if (ticks > 0u) {
      if (zxnextDmaXferEnabled) zxnextDmaXferAddHeld(ticks);
      zxnextCpuTactPlusDmaTicks(ticks);
      held = 1u;
    }
    if (zxnextDmaBusOpen) {
      /* A pulse-mode interrupt seen and gone while the DMA holds the bus is lost (zxnext.vhd: the T80
         samples /INT only at the end of an instruction) */
      if (!hwIm2Mode) {
        /* The pulse must begin inside the hold: 0 waits for /INT high (a pulse already running when the
           hold began is not one the hold swallowed), 1 high seen, 2 low after high; high again is a loss */
        const uint32_t low = zxnextCpuPulseIntLow();
        if (zxnextDmaBusPulseSeen == 0u) {
          if (!low) zxnextDmaBusPulseSeen = 1u;
        } else if (zxnextDmaBusPulseSeen == 1u) {
          if (low) zxnextDmaBusPulseSeen = 2u;
        } else if (!low) {
          zxnextDmaBusFlags |= ZXNEXT_DMABUSF_INT_LOST;
          zxnextDmaXferNoteIntLost();
          zxnextDmaBusPulseSeen = 1u;
        }
      }
      if (!dmaBusAcknowledged) zxnextDmaBusCloseHold(zxnextDmaSysTact(), 0u);
    }
    if (zxnextDmaWatchKinds) {
      /* `held`: one hold of the bus longer than the limit, reported once per hold */
      if (dmaBusAcknowledged && (zxnextDmaWatchKinds & (1u << ZXNEXT_DMAW_HELD))) {
        if (!zxnextDmaHoldOpen) {
          zxnextDmaHoldOpen = 1u;
          zxnextDmaHoldReported = 0u;
          zxnextDmaHoldStart = cpu.tacts - (ticks > 0u ? ticks / zxnextDmaClockScale() : 0u);
        } else if (!zxnextDmaHoldReported && cpu.tacts - zxnextDmaHoldStart > zxnextDmaWatchHeldLimit) {
          zxnextDmaHoldReported = 1u;
          zxnextDmaHit(ZXNEXT_DMAW_HELD, 0u, 0u, cpu.tacts - zxnextDmaHoldStart, 1u);
        }
      }
      if (!dmaBusAcknowledged) zxnextDmaHoldOpen = 0u;
      if (zxnextDmaBreak) {
        zxnextDmaBreak = 0u;
        return 2;
      }
    }
    if (!zxnextDmaBusRequested()) break;
    if (frameCompleted) {
      if (zxnextDmaBusOpen) zxnextDmaBusCloseHold(zxnextDmaSysTact(), 1u);
      return 1;
    }
  }
  /* `release`: the DMA let go of the bus after holding it in this call */
  if (held && zxnextDmaWatchKinds && !dmaBusAcknowledged) {
    zxnextDmaHoldOpen = 0u;
    zxnextDmaHit(ZXNEXT_DMAW_RELEASE, 0u, 0u, 0u, 1u);
    if (zxnextDmaBreak) {
      zxnextDmaBreak = 0u;
      return 2;
    }
  }
  return 0;
}

static inline uint32_t zxnextCpuReadsBank7(uint32_t address) {
  const uint32_t pageIndex = (address >> 13) & 0x07u;
  return zxnextMemoryGetPageBank8(pageIndex) == 0x0eu;
}

static inline uint32_t zxnextCpuIsContendedIoAddress(uint32_t address) {
  if (cpuEffectiveSpeed != 0u) return 0;
  if (zxnextNextRegContentionOff()) return 0;
  const uint32_t page = address & 0xc000u;
  return page == 0x4000u || (page == 0xc000u && (zxnextMemoryGetSelectedRamBank() & 0x01u) != 0u);
}

/*
 * The CPU T-states (3.5 MHz) a contended cycle starting at `frameTact` waits for the ULA (zxula.vhd
 * ~579-600), as NextComposedScreenDevice.contentionDelayAt: `wait_s` holds the clock in the 256 x 192
 * display for ULA hc with ((hc + 1) & 15) >= 4, and in +3 timing also for ((hc + 1) & 15) < 2.
 */
static inline uint32_t zxnextCpuContentionDelayAt(uint32_t frameTact) {
  int32_t vc = (int32_t)(frameTact / zxnextTimingTotalHc) - (int32_t)zxnextTimingDisplayYStart;
  if (vc < 0 || vc >= 192) return 0u;
  int32_t hc = (int32_t)(frameTact % zxnextTimingTotalHc) - (int32_t)(zxnextTimingDisplayXStart - 12u);
  const uint32_t p3 = zxnextTimingContention == 3u;
  uint32_t delay = 0u;
  while (hc >= 0 && hc < 256) {
    const uint32_t adj = ((uint32_t)hc + 1u) & 0x0fu;
    if (adj < 4u && !(p3 && adj < 2u)) break;
    delay++;
    hc += 2;
  }
  return delay;
}

/*
 * Memory contention (B26; zxnext.vhd ~4461-4473), as ZxNextMachine.delayContendedMemory: only at
 * 3.5 MHz, with NextReg $08 bit 6 clear and a non-Pentagon timing, for MMU pages $00-$0F - 48K bank 5,
 * 128K odd banks, +3 banks 4-7. 48K / 128K contend memory and internal (address-only) cycles; +3's
 * WAIT reaches memory cycles only.
 */
static inline void zxnextCpuDelayContendedMemory(uint32_t address, uint32_t memoryCycle) {
  const uint32_t timing = zxnextTimingContention;
  if (timing == 0u || (timing == 3u && memoryCycle == 0u)) return;
  if (cpuEffectiveSpeed != 0u || zxnextNextRegContentionOff()) return;
  const uint32_t page = zxnextNextRegs[0x50u + ((address >> 13) & 0x07u)];
  if (page > 0x0fu) return;
  if (timing == 1u ? (page & 0x0eu) != 0x0au : (timing == 2u ? (page & 0x02u) == 0u : (page & 0x08u) == 0u)) return;
  /* 48K / 128K stretch the clock at the cycle's start (zxula.vhd o_cpu_contend). +3 holds WAIT_n, which
     the T80 samples at the end of T2 (t80n.vhd "TState = 2 and WAIT_n = '0'"): 1 T, 2 HC, later
     (F3-4, test/vhdl/f3/probes-timing.cjs group C) */
  const uint32_t delay = zxnextCpuContentionDelayAt(timing == 3u ? currentFrameTact + 2u : currentFrameTact);
  if (delay == 0u) return;
  zxnextCpuTactPlusN(delay);
  totalContentionDelaySinceStart += delay;
  contentionDelaySincePause += delay;
}

static inline void zxnextCpuDelayMemoryRead(uint32_t address) {
  zxnextCpuDelayContendedMemory(address, 1u);
  zxnextCpuTactPlusN(3u);
#if ZXNEXT_CORE_VERSION < 30300
  /* sram_wait_n: a read at 28 MHz waits one clock (zxnext.vhd@3.02.04 ~3466-3475). Core 3.03 has
     "Zero Wait State 28MHz" on every board (specnext.com/latestdistro, System/Next 26.11a, core
     3.03.03 for issues 2, 4 and 5; the distribution's CHANGELOG puts it in 3.03.00). Which reads it
     covers is inferred from the name: all of them. VHDL-PENDING(3.03.03). */
  if (cpuEffectiveSpeed == 3u && !zxnextCpuReadsBank7(address)) {
    zxnextCpuTactPlusN(1u);
    zxnextCpuReadWaitTacts++;
    totalContentionDelaySinceStart++;
    contentionDelaySincePause++;
  }
#endif
}

static inline void zxnextCpuDelayMemoryWrite(uint32_t address) {
  zxnextCpuDelayContendedMemory(address, 1u);
  zxnextCpuTactPlusN(3u);
  totalContentionDelaySinceStart += 3u;
  contentionDelaySincePause += 3u;
}

static inline void zxnextCpuDelayPortAccess(uint32_t address) {
  const uint32_t lowBit = address & 0x0001u;
  if (zxnextCpuIsContendedIoAddress(address)) {
    if (lowBit != 0u) {
      zxnextCpuTactPlusN(1u);
      zxnextCpuTactPlusN(1u);
      zxnextCpuTactPlusN(1u);
      zxnextCpuTactPlusN(1u);
    } else {
      zxnextCpuTactPlusN(1u);
      zxnextCpuTactPlusN(3u);
    }
  } else if (lowBit != 0u) {
    zxnextCpuTactPlusN(4u);
  } else {
    zxnextCpuTactPlusN(1u);
    zxnextCpuTactPlusN(3u);
  }
}

/* Every branch of zxnextCpuDelayPortAccess is 4 plain T-states; a read samples after the first 2 */
static inline void zxnextCpuDelayPortReadHead(uint32_t address) {
  (void)address;
  zxnextCpuTactPlusN(1u);
  zxnextCpuTactPlusN(1u);
}

static inline void zxnextCpuDelayPortReadTail(uint32_t address) {
  (void)address;
  zxnextCpuTactPlusN(2u);
}

/*
 * The video interrupt sources at the last rendered tact, and their status flags.
 *
 * Mirrors ZxNextMachine.onTactIncremented: the ULA and line pulses set their status flags on the rising
 * edge (when the source is enabled), which is what hardware IM2 mode's daisy chain reads. Before this,
 * nothing in the WASM core ever set them from the video timing.
 */

/*
 * The quiet window: a run of frame tacts in which neither video pulse can be active, so the capture
 * below would find both low, request nothing and clear both edge latches. The capture runs after every
 * tick group (about 300,000 times in a 28 MHz frame), and almost all of them fall in such a window, so it is worked out once and reused while every input of the two pulse functions is unchanged.
 * The keys are those inputs: the timing epoch stands for everything zxnextTimingSelect sets.
 */
static uint32_t zxnextVideoQuietStart;
static uint32_t zxnextVideoQuietEnd;   /* empty while start == end */
static uint32_t zxnextVideoQuietEpoch;
static uint32_t zxnextVideoQuietPrevTacts;
static uint32_t zxnextVideoQuietPrevIntStart;
static uint16_t zxnextVideoQuietLineInterrupt;
static uint8_t zxnextVideoQuietSpeed;
static uint8_t zxnextVideoQuietOffsetBefore;
static uint8_t zxnextVideoQuietOffsetAfter;

static inline uint32_t zxnextVideoQuietKeysMatch(void) {
  return zxnextVideoQuietEpoch == zxnextTimingEpoch && zxnextVideoQuietSpeed == cpuEffectiveSpeed &&
    zxnextVideoQuietLineInterrupt == lineInterrupt && zxnextVideoQuietPrevTacts == zxnextPrevFrameTacts &&
    zxnextVideoQuietPrevIntStart == zxnextPrevFrameIntStart &&
    zxnextVideoQuietOffsetBefore == zxnextCopperOffsetBeforeReload &&
    zxnextVideoQuietOffsetAfter == zxnextCopperOffsetAfterReload;
}

/* Whether `t` lies in [start, start + length) */
static inline uint32_t zxnextVideoInSpan(int64_t t, int64_t start, int64_t length) {
  return t >= start && t < start + length;
}

/*
 * Works out the quiet window that starts at `t`, a tact at which both pulses were just found low. Every
 * pulse lies within spans that are supersets of where the pulse functions report it: the ULA pulse in
 * [IntStart, + length) or the span wrapped in from the previous frame, the line pulse in [start, + length)
 * modulo the frame. The window ends at the first span start after `t` (or at the frame end); if `t` is
 * inside any span, no window is kept and the capture runs in full.
 */
static void zxnextVideoQuietCompute(uint32_t t) {
  zxnextVideoQuietEpoch = zxnextTimingEpoch;
  zxnextVideoQuietSpeed = cpuEffectiveSpeed;
  zxnextVideoQuietLineInterrupt = lineInterrupt;
  zxnextVideoQuietPrevTacts = zxnextPrevFrameTacts;
  zxnextVideoQuietPrevIntStart = zxnextPrevFrameIntStart;
  zxnextVideoQuietOffsetBefore = zxnextCopperOffsetBeforeReload;
  zxnextVideoQuietOffsetAfter = zxnextCopperOffsetAfterReload;
  zxnextVideoQuietStart = t;
  zxnextVideoQuietEnd = t;

  const int64_t frame = (int64_t)ZXNEXT_RENDERING_TACTS_IN_FRAME;
  int64_t end = frame;
  const int64_t now = (int64_t)t;
#define ZXNEXT_VIDEO_QUIET_SPAN(spanStart, spanLength) do { \
    const int64_t s_ = (spanStart), l_ = (spanLength); \
    if (zxnextVideoInSpan(now, s_, l_)) return; \
    if (s_ > now && s_ < end) end = s_; \
  } while (0)

  ZXNEXT_VIDEO_QUIET_SPAN((int64_t)zxnextTimingIntStart, (int64_t)zxnextTimingIntPulseLengthAt(zxnextTimingIntStart));
  if (zxnextPrevFrameTacts != 0u) {
    ZXNEXT_VIDEO_QUIET_SPAN((int64_t)zxnextPrevFrameIntStart - (int64_t)zxnextPrevFrameTacts,
      (int64_t)zxnextTimingIntPulseLengthAt(zxnextPrevFrameIntStart));
  }
  const uint32_t lineStart = zxnextVideoLineIntStart();
  if (lineStart != 0xffffffffu) {
    const int64_t length = (int64_t)zxnextTimingIntPulseLengthAt(lineStart);
    ZXNEXT_VIDEO_QUIET_SPAN((int64_t)lineStart, length);
    ZXNEXT_VIDEO_QUIET_SPAN((int64_t)lineStart - frame, length);
  }
#undef ZXNEXT_VIDEO_QUIET_SPAN
  if (end > now) zxnextVideoQuietEnd = (uint32_t)end;
}

/* The full capture: the pulses at `renderedFrameTact`, their rising edges, and a new quiet window */
__attribute__((noinline)) static void zxnextCpuCaptureVideoInterruptsAt(uint32_t renderedFrameTact) {
  uint8_t ulaPulse = (uint8_t)zxnextUlaGetPulseIntActive(renderedFrameTact);
  uint8_t linePulse = (uint8_t)zxnextVideoLineIntActive(renderedFrameTact);
  if (ulaPulse && !zxnextCpuPrevUlaPulse && !ulaInterruptDisabled) zxnextInterruptsRequest(ZXNEXT_INT_ULA, 1, 0);
  if (linePulse && !zxnextCpuPrevLinePulse && lineInterruptEnabled) zxnextInterruptsRequest(ZXNEXT_INT_LINE, 1, 0);
  zxnextCpuPrevUlaPulse = ulaPulse;
  zxnextCpuPrevLinePulse = linePulse;
  if (!ulaPulse && !linePulse) zxnextVideoQuietCompute(renderedFrameTact);
}

/* Runs after every tick group, so the quiet-window test is inline and the full capture is not */
static inline __attribute__((always_inline)) void zxnextCpuCaptureVideoInterrupts(void) {
  uint32_t renderedFrameTact = currentFrameTact == 0u ? 0u : currentFrameTact - 1u;
  if (renderedFrameTact >= zxnextVideoQuietStart && renderedFrameTact < zxnextVideoQuietEnd &&
      zxnextVideoQuietKeysMatch()) {
    /* What the full capture finds here: both pulses low, nothing requested */
    zxnextCpuPrevUlaPulse = 0u;
    zxnextCpuPrevLinePulse = 0u;
    return;
  }
  zxnextCpuCaptureVideoInterruptsAt(renderedFrameTact);
}

/*
 * The frame tact at which the CPU sees the video INT pulses before an instruction ends. The T80 registers
 * INT_n into INT_s on one CPU clock and decides on the next (t80n.vhd ~1640-1660), so the line must already
 * be low at the edge one CPU clock before the last one: 2 HC at 3.5 MHz, 1 at 7 MHz, under an HC faster.
 * pulse_int_n falls mid-HC one HC after the compare tact the pulse functions start at, so the edge must be
 * 2 HC past it (F3-9, measured on the simulated core in all four timings: probes-timing.cjs group I).
 * Negative: in the previous frame.
 */
static inline int32_t zxnextCpuIntSampleTact(void) {
  return (int32_t)currentFrameTact - 2 - (int32_t)(2u >> (cpuEffectiveSpeed & 0x03u));
}

/*
 * Whether the video pulses are both low at `sampleTact`, by the capture's quiet window (that window holds
 * for every tact in it while its keys match): the sample then needs neither pulse function, which cost
 * a few divisions each, before every instruction. Outside the window the functions decide.
 */
static inline uint32_t zxnextCpuVideoQuietAt(int32_t sampleTact) {
  return sampleTact >= 0 && (uint32_t)sampleTact >= zxnextVideoQuietStart &&
    (uint32_t)sampleTact < zxnextVideoQuietEnd && zxnextVideoQuietKeysMatch();
}

static inline uint32_t zxnextCpuShouldRaiseInt(void) {
  zxnextCtcSync();
  /* a byte received or the TX FIFO emptied requests at once (nothing to do while both lines are idle) */
  if (zxnextUartNextEvent != ZXNEXT_UART_NEVER) zxnextUartSync();
  if (zxnextInterruptsGetHardwareIm2Mode()) {
    /* The chain interrupts a CPU in IM 2 only; the ULA (EXCEPTION) and requests raised while the CPU was
       not in IM 2 pulse instead */
    const int32_t sampleTact = zxnextCpuIntSampleTact();
    return zxnextInterruptsShouldAcceptInt() ||
      (z80GetInterruptMode() != 2u && !ulaInterruptDisabled && !zxnextCpuVideoQuietAt(sampleTact) &&
       zxnextUlaPulseActiveAt(sampleTact)) ||
      zxnextInterruptsPulseActive();
  }
  // --- Pulse mode: any enabled source starts the INT pulse (peripherals.vhd `o_pulse_en`). The ULA frame
  // --- interrupt obeys its disable bit; the line interrupt used to be missing altogether.
  const int32_t sampleTact = zxnextCpuIntSampleTact();
  if (zxnextInterruptsGetSignalInt()) return 1u;
  /* (the line pulse is sampled at tact 0 for a negative sampleTact, which the window never holds) */
  if ((!ulaInterruptDisabled || lineInterruptEnabled) && !zxnextCpuVideoQuietAt(sampleTact)) {
    if (!ulaInterruptDisabled && zxnextUlaPulseActiveAt(sampleTact)) return 1u;
    if (lineInterruptEnabled && zxnextVideoLineIntActive(sampleTact < 0 ? 0u : (uint32_t)sampleTact)) return 1u;
  }
  return zxnextInterruptsPulseActive() || zxnextDmaGetIpSignal();
}

/*
 * Pulse mode only: is /INT low now from a pulse - the ULA's frame interrupt, the line interrupt, or a
 * started pulse (CTC, NextReg $20)? The raster-timed ones are worked out from the position, as
 * zxnextCpuShouldRaiseInt does when the CPU samples them. Read by the bus timeline (§13.1) to find a pulse
 * that came and went while the DMA held the bus; never changes the machine.
 */
static inline uint32_t zxnextCpuPulseIntLow(void) {
  const int32_t sampleTact = zxnextCpuIntSampleTact();
  return (!ulaInterruptDisabled && zxnextUlaPulseActiveAt(sampleTact)) ||
    (lineInterruptEnabled && zxnextVideoLineIntActive(sampleTact < 0 ? 0u : (uint32_t)sampleTact)) ||
    zxnextInterruptsPulseActive();
}

/* ~4472: in +3 timing banks 4-7 (MMU pages $08-$0F) are contended; the page is the MMU's */
static inline void zxnextCpuLatchP3FloatingBus(uint32_t address, uint32_t value) {
  if (zxnextNextRegGetMachineTiming() != 3u) return;
  if ((zxnextNextRegs[0x50u + ((address >> 13) & 0x07u)] & 0xf8u) == 0x08u) zxnextP3FloatingBus = (uint8_t)value;
}

static uint32_t zxnextCpuSharedReadMemory(uint32_t address) {
  uint32_t value = zxnextMemoryReadMapped(address & 0xffffu);
  zxnextCpuLatchP3FloatingBus(address, value);
  return value;
}

static uint32_t zxnextCpuSharedFetchCodeByte(uint32_t address) {
  const uint32_t normalized = address & 0xffffu;
  zxnextCpuDelayMemoryRead(normalized);
  uint32_t value = zxnextMemoryPeekMapped(normalized);
  zxnextCpuLatchP3FloatingBus(normalized, value);
  return value;
}

static void zxnextCpuSharedWriteMemory(uint32_t address, uint32_t value) {
  if (zxnextCpuMreqSuppressed) return;
  zxnextMemoryWriteMapped(address & 0xffffu, value & 0xffu);
  zxnextCpuLatchP3FloatingBus(address, value);
}

static uint32_t zxnextCpuSharedReadPort(uint32_t address) {
  return zxnextPortsRead(address & 0xffffu);
}

static void zxnextCpuSharedWritePort(uint32_t address, uint32_t value) {
  zxnextPortsWrite(address & 0xffffu, value & 0xffu);
}

/* NEXTREG n,v / n,A: zxnext.vhd ~4719-4725 requests the write with the instruction's own register
   number; `nr_register` (the $243B selection) changes only on a $243B write. */
static void zxnextCpuSharedWriteTbBlue(uint32_t address, uint32_t value) {
  zxnextNextRegCpuWrite(address & 0xffu, value & 0xffu);
}

static void zxnextCpuSyncFrameState(uint32_t previousTacts, uint32_t currentTacts) {
  (void)previousTacts;
  tacts = currentTacts;
}

static void zxnextCpuClearInstructionAccesses(void) {
  z80ClearBusEvents();
  lastPortAddress = 0;
  lastPortValue = 0;
  lastPortAccessed = 0;
  lastPortIsWrite = 0;
}

static void zxnextCpuReset(void) {
  zxnextSharedCpuExecutedInstructions = 0;
  zxnextCpuHeldAtFrameEnd = 0u;
  z80Reset();
  z80SetZ80NMode(1);
  z80SetTacts(tacts);
}

/*
 * Whether a fetch at `pc` can reach a DivMMC entry point: the RSTs ($0000-$0038), $0066, $04C6-$056A,
 * $1FF8-$1FFF and $3D00-$3DFF (zx-spectrum-divmmc.c, the Check* functions). Elsewhere every check does
 * nothing and the ROM 3 test is a pure read, so the fetch only checks the manual CONMEM.
 */
static inline uint32_t zxnextCpuDivMmcEntryCandidate(uint32_t pc) {
  return pc <= 0x0066u || (pc >= 0x04c6u && pc <= 0x056au) || (pc >= 0x1ff8u && pc <= 0x1fffu) ||
    (pc >= 0x3d00u && pc <= 0x3dffu);
}

static uint32_t zxnextCpuExecuteInstruction(void) {
  /* The tape first: its input stage up to now, and the LD-BYTES / SA-BYTES trap, which may move PC */
  zxnextTapeBeforeInstruction();
  uint16_t pcBefore = (uint16_t)z80GetPc();
  /* The interrupt event ring and stops (zxnext-int-events.c) need SP before the instruction */
  uint16_t spBefore = zxnextIntEventsActive ? (uint16_t)z80GetSp() : 0u;
  uint32_t previousTacts = z80GetTacts();
  uint8_t rawIntSignal = zxnextCpuShouldRaiseInt() != 0u;
  uint8_t shouldAcceptInt = rawIntSignal && z80GetIff1();
  uint8_t nmiSignal = zxnextNmiGetSignal();
  uint8_t wasHalted = z80GetHalted() != 0u;
  uint32_t cyclesExecuted = 0;

  frameCompleted = 0;
#ifndef Z80_BENCH_STRIP_DEBUG
  if (!wasHalted || nmiSignal || shouldAcceptInt) {
    zxnextCpuClearInstructionAccesses();
  }
#endif

  // --- The DMA goes first, after the INT line is sampled, as in ZxNextMachine.beforeInstructionExecuted.
  zxnextCpuSyncTactScale();
  const uint32_t tactsBeforeDmaRun = cpu.tacts;
  uint32_t dmaHeld;
#ifdef Z80_BENCH_STRIP_DEBUG
  dmaHeld = zxnextCpuRunDma();
#else
  if (z80HistoryHeader.enabled && zxnextDmaIsActive()) {
    /* A DMA hold is a history record of its own (plan D15): the T-states the CPU waited, where the
       transfer started and how much is left */
    const uint32_t tactsBeforeDma = cpu.tacts;
    const uint16_t dmaSrcBefore = dmaSrc;
    const uint16_t dmaDestBefore = dmaDest;
    const uint32_t frameBeforeDma = frames;
    const uint32_t frameTactBeforeDma = frameTacts28;
    dmaHeld = zxnextCpuRunDma();
    if (cpu.tacts != tactsBeforeDma) {
      zxnextHistoryDmaHold(cpu.tacts - tactsBeforeDma, dmaSrcBefore, dmaDestBefore, frameBeforeDma, frameTactBeforeDma);
    }
  } else {
    dmaHeld = zxnextCpuRunDma();
  }
#endif
  if (dmaHeld) {
    /* 1: the frame ended mid-transfer; 2: a DMA stop fired mid-transfer (the CPU is held only if the
       DMA still has the bus: a `release` or an `end` without auto restart leaves it free) */
    zxnextCpuHeldAtFrameEnd = dmaHeld == 1u ? 1u : dmaBusAcknowledged;
    return zxnextSharedCpuExecutedInstructions;
  }
  zxnextCpuHeldAtFrameEnd = 0u;
  if (cpu.tacts != tactsBeforeDmaRun) {
    /* The T80 decides about NMI and INT at the T_Res where it takes the bus back (t80n.vhd ~1718-1760):
       a request that came during the transfer is taken before the next instruction (F3, INT-026) */
    rawIntSignal = zxnextCpuShouldRaiseInt() != 0u;
    shouldAcceptInt = rawIntSignal && z80GetIff1();
    nmiSignal = zxnextNmiGetSignal();
  }
  /* zxnext.vhd ~2008-2041: the acknowledge's push always lands in $C2/$C3; with $C0 bit 3 it does not
     reach memory. The pushed address is past a HALT, as removeFromHaltedState makes it. */
  uint16_t nmiReturnAddress = (uint16_t)(pcBefore + (wasHalted ? 1u : 0u));
  zxnextCpuMreqSuppressed = nmiSignal && zxnextNmiGetStacklessEnabled();

  zxnextCpuSyncTactScale();
  /* The acknowledge moves a device to S_ACK, so it must happen only when the core really takes the
     interrupt: not on the instruction after EI (the core decrements eiBacklog first), not with a prefix
     pending or an NMI in front of it - and only a CPU in IM 2 acknowledges the chain (im2_device
     i_im2_mode); an IM 0/1 acceptance of the ULA pulse leaves the chain alone. */
  uint8_t intTaken = shouldAcceptInt && !nmiSignal && z80GetPrefix() == 0u && z80GetEiBacklog() <= 1u;
  /*
   * The DivMMC entry points are decoded on an M1 cycle WITH MREQ - an opcode fetch (divmmc.vhd:
   * automap_hold updates only while mreq_n = 0 and m1_n = 0, and the zxnext.vhd `_q` latches are
   * cleared as soon as M1 ends). An interrupt or NMI acknowledge is an M1 cycle without MREQ, so a
   * `rst $08` whose entry address is reached with an interrupt pending must NOT arm the trap: the
   * trap belongs to the opcode fetch at $0008 that happens after the ISR returns. Arming it here mapped
   * the DivMMC during the ISR, and the RETI then fetched the DivMMC ROM's own $0008 (`jp $0512`, the
   * HL-based esxDOS entry) instead of ROM 3's `ld hl,(CH_ADD)` that starts the delayed, IX-based entry -
   * which sent every following F_READ to the caller's HL (nxmodplayer overwrote its own code page).
   * While the Multiface is paged in, its memory supplies the fetch and no entry or exit point is decoded
   * (`sram_pre_override` = "000", so `sram_divmmc_automap_en` and `_rom3_en` are 0: zxnext.vhd ~2984,
   * ~3092). The Multiface ROM's own code runs through $04D7; an automap armed there outlived the
   * Multiface's RETN, which does not reach the DivMMC, and its hold refused every later Multiface NMI.
   * The manual conmem check is not an entry point and still runs every instruction.
   */
  if (nmiSignal || intTaken || !zxnextCpuDivMmcEntryCandidate(pcBefore) || zxnextMultifaceIsPaged()) {
    zxDivMmcCheckManualConmem();
  } else {
    zxDivMmcBeforeOpcodeFetch(pcBefore);
  }
  /* An NMI acknowledge fetches no opcode; the state machine steps at real opcode fetches only. */
  if (!nmiSignal) zxnextNmiBeforeOpcodeFetch(pcBefore);
  z80SetSigNmi(nmiSignal);
  z80SetSigInt(rawIntSignal);
  uint32_t ievAckSource = 0x100u;
  uint32_t ievAckVector = 0xffu;
  if (intTaken) {
    const uint32_t chain = zxnextInterruptsGetHardwareIm2Mode() && z80GetInterruptMode() == 2u;
    const uint32_t vector = chain ? zxnextInterruptsAcknowledge() : 0xffu;
    z80SetInterruptVector(vector);
    /* The event is recorded after the acknowledge cycle, when the handler's first instruction starts */
    ievAckSource = chain && vector != 0xffu ? (vector >> 1) & 0x0fu : 0xffu;
    ievAckVector = vector;
  }
  /* Likewise the NMI, whose device is known only before the acknowledge */
  const uint32_t ievNmiSource = nmiSignal && zxnextIntEventsActive ? zxnextNmiEventSource() : 0u;
  const uint32_t ievNmiStackless = nmiSignal ? zxnextNmiGetStacklessEnabled() : 0u;

  /* The opcode bytes the CPU fetched for this instruction - after any paging its own M1 cycle caused
     (a DivMMC automap at $0066 supplies different code from the ROM that was there) - so RETI / RETN are
     the instruction the CPU decoded, as the FPGA takes them (~1866-1882, ~4090), not the bytes that
     happened to be in memory before the fetch. An interrupt acknowledge fetches no opcode. */
  uint8_t firstOpcode = 0u;
  uint8_t secondOpcode = 0u;
  zxnextCpuInInstruction = 1u;
  do {
    z80ExecuteCpuCycle();
    if (cyclesExecuted == 0u) firstOpcode = cpu.opCode;
    else if (cyclesExecuted == 1u) secondOpcode = cpu.opCode;
    cyclesExecuted++;
  } while (z80GetPrefix() != 0 && cyclesExecuted < 4u);
  zxnextCpuInInstruction = 0u;
  uint8_t isRetiInstruction = firstOpcode == 0xedu && secondOpcode == 0x4du && cyclesExecuted == 2u;
  /* im2_control o_retn_seen: exactly ED 45 (not RETI, not the RETN aliases) */
  uint8_t isRetnInstruction = firstOpcode == 0xedu && secondOpcode == 0x45u && cyclesExecuted == 2u;

  zxnextCpuMreqSuppressed = 0u;
  zxnextSharedCpuExecutedInstructions++;
  zxnextCpuSyncFrameState(previousTacts, z80GetTacts());

  if (nmiSignal) {
    zxnextNmiSetReturnAddress(nmiReturnAddress);
    zxnextNmiMarkAccepted();
  }
  if (zxnextIntEventsActive) {
    /* The return address the acknowledge pushed: past a HALT, as for the NMI */
    if (ievAckSource != 0x100u) {
      zxnextIntEventAcknowledge(ievAckSource, ievAckVector, (uint16_t)(pcBefore + (wasHalted ? 1u : 0u)), spBefore);
    }
    if (nmiSignal) zxnextIntEventNmi(ievNmiSource, ievNmiStackless, nmiReturnAddress, spBefore);
  }
  if (isRetiInstruction) {
    zxnextInterruptsReti(pcBefore, spBefore);
  }
  if (isRetnInstruction) zxnextInterruptsRetn(pcBefore, spBefore);
  /* divmmc_retn_seen <= retn and not mf_is_active (~4091): a RETN that ends a Multiface NMI does not
     reach DivMMC. cpu_retn_seen clears the Multiface state unconditionally. */
  uint32_t mfWasActive = 0u;
  if (z80GetRetnExecuted()) {
    mfWasActive = zxnextMultifaceIsActive();
    if (isRetnInstruction) zxnextMultifaceRetn();
  }
  /* The stackless return feeds only RETN's pops (zxnext.vhd ~2008: RETN_LSB/MSB tags); RETI (ED 4D) shares
     the CPU's RETN handler but carries no tags, so it pops the real stack and leaves the stackless
     state. The T80N makes the tags, so a RETI behind an ignored DD/FD has none either, although im2_control
     (isRetiInstruction) does not see that one: test the opcode the CPU decoded. */
  if (z80GetRetnExecuted() && cpu.opCode != 0x4du) {
    uint8_t stacklessProcessed = zxnextNmiGetStacklessProcessed();
    uint32_t stacklessReturnAddress = zxnextNmiGetReturnAddress();
    zxnextNmiAfterRetn();
    if (stacklessProcessed) {
      z80SetPc(stacklessReturnAddress);
    }
  }
  if (isRetnInstruction && !mfWasActive) zxDivMmcRetn();
  if (z80GetRetnExecuted()) zxnextNmiAfterHoldRelease();
#ifndef Z80_BENCH_STRIP_DEBUG
  if (z80GetRetExecuted()) {
    z80SetRetExecuted(0);
  }
#endif
  if (zxnextIntEventsActive) {
    zxnextIntEventsAfterInstruction(pcBefore, spBefore, isRetnInstruction, zxnextTimingIntPulseCycles);
    zxnextInterruptsCheckWait(pcBefore, spBefore);
  }
  zxnextPsgCalculateCurrentAudioValue(frameTacts28);
#ifndef Z80_BENCH_STRIP_DEBUG
  zxnextTraceRecordInstruction(pcBefore);
#endif
  return zxnextSharedCpuExecutedInstructions;
}
