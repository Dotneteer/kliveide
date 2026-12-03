#include "zxnext-ctc.h"
#include "zxnext-expansion.h"

typedef struct {
  uint8_t state;
  uint8_t controlReg;
  uint8_t timeConstantReg;
  uint8_t prescalerCount;
  uint8_t count;
  uint8_t countZeroD;
  uint8_t iowrD;
  uint8_t clkTrgD;
  uint8_t zcTo;
} ZxNextCtcChannel;

static ZxNextCtcChannel zxnextCtcChannels[4];
static uint32_t zxnextCtcLastSyncClock;
static uint8_t zxnextCtcIm2VectorWrite;

static ZxNextCtcChannel *zxnextCtcChannel(uint32_t channel) {
  return &zxnextCtcChannels[channel & 3u];
}

static inline uint32_t zxnextCtcPortsEnabled(void) {
  return zxnextExpansionPortEnabled(27u); /* $85 bit 3, ANDed with $89 bit 3 while the bus is on */
}

static inline uint32_t zxnextCtcPortChannel(uint32_t port) {
  return (port >> 8) & 0x07u;
}

static inline uint32_t zxnextCtcIsCounterMode(ZxNextCtcChannel *ch) {
  return (ch->controlReg & 0x10u) != 0;
}

static inline uint32_t zxnextCtcComputePrescalerFires(ZxNextCtcChannel *ch, uint32_t div, uint32_t clocks) {
  if (div == 16u) {
    const uint32_t firstFire = (0x0fu - (ch->prescalerCount & 0x0fu)) & 0x0fu;
    if (firstFire >= clocks) return 0;
    return 1u + ((clocks - 1u - firstFire) / 16u);
  }
  const uint32_t firstFire = (0xffu - ch->prescalerCount) & 0xffu;
  if (firstFire >= clocks) return 0;
  return 1u + ((clocks - 1u - firstFire) / 256u);
}

static uint32_t zxnextCtcAdvanceCounterByFires(ZxNextCtcChannel *ch, uint32_t fires) {
  if (fires == 0) return 0;

  uint32_t zcToCount = 0;
  uint32_t count = ch->count;
  const uint32_t timeConstant = ch->timeConstantReg;
  const uint32_t effectiveTimeConstant = timeConstant == 0 ? 256u : timeConstant;

#if ZXNEXT_CORE_VERSION >= 30204
  /* 3.02.04 reloads on the clock that would count 1 -> 0 (device/ctc_chan.vhd@3.02.04 ~152-170:
     `zc_to <= t_count_next_zero and t_count_en`), so a count of 0 is only ever a time constant of 0
     and counts on to 255; there is no pending zero edge (3.02.01: ctc_chan.vhd@3.02.01 ~142-166) */
  if (count == 0) ch->countZeroD = 1;
#endif
  if (count == 0) {
    if (!ch->countZeroD) {
      zcToCount++;
      count = timeConstant;
      if (timeConstant == 0) {
        if (fires > 0) {
          count = 255u;
          fires--;
        } else {
          ch->count = 0;
          ch->countZeroD = 1;
          return zcToCount;
        }
      }
    } else {
      count = 255u;
      fires--;
    }
  }

  if (fires == 0) {
    ch->count = (uint8_t)count;
    ch->countZeroD = 0;
    return zcToCount;
  }

  if (fires < count) {
    ch->count = (uint8_t)(count - fires);
    ch->countZeroD = 0;
    return zcToCount;
  }

  fires -= count;
  zcToCount++;

  if (fires > 0) {
    const uint32_t fullPeriods = fires / effectiveTimeConstant;
    zcToCount += fullPeriods;
    fires -= fullPeriods * effectiveTimeConstant;
  }

  if (fires == 0) {
    ch->count = (uint8_t)timeConstant;
    ch->countZeroD = timeConstant == 0;
    return zcToCount;
  }

  if (timeConstant == 0) ch->count = (uint8_t)(256u - fires);
  else ch->count = (uint8_t)(timeConstant - fires);
  ch->countZeroD = 0;
  return zcToCount;
}

static uint32_t zxnextCtcAdvanceChannelBySysClocks(ZxNextCtcChannel *ch, uint32_t clocks) {
  if (ch->state != 3u || clocks == 0) return 0;
  const uint32_t prescalerDiv = (ch->controlReg & 0x08u) != 0 ? 256u : 16u;
  const uint32_t fires = zxnextCtcComputePrescalerFires(ch, prescalerDiv, clocks);
  ch->prescalerCount = (uint8_t)(ch->prescalerCount + clocks);
  return zxnextCtcAdvanceCounterByFires(ch, fires);
}

static uint32_t zxnextCtcAdvanceChannelByTriggers(ZxNextCtcChannel *ch, uint32_t triggers) {
  if (ch->state != 3u || triggers == 0) return 0;
  return zxnextCtcAdvanceCounterByFires(ch, triggers);
}

/*
 * A channel that moves only on its trigger input: a running counter, or a timer waiting for its
 * trigger (S_WAIT with D3 = 1).
 */
static uint32_t zxnextCtcIsTriggerDriven(ZxNextCtcChannel *ch) {
  if (ch->state == 3u) return zxnextCtcIsCounterMode(ch);
  return ch->state == 2u && !zxnextCtcIsCounterMode(ch) && (ch->controlReg & 0x02u) != 0;
}

/* A trigger edge ends S_WAIT: the channel leaves soft reset with the prescaler at 0 */
static void zxnextCtcStartOnTrigger(ZxNextCtcChannel *ch) {
  ch->state = 3u;
  ch->prescalerCount = 0;
  ch->count = ch->timeConstantReg;
#if ZXNEXT_CORE_VERSION >= 30204
  ch->countZeroD = ch->count == 0; /* no zero edge in 3.02.04 (ctc_chan.vhd@3.02.04 ~170) */
#else
  ch->countZeroD = 0;
#endif
}

/* System clocks until a running timer's next ZC/TO (the counterpart of AdvanceChannelBySysClocks) */
static uint32_t zxnextCtcFirstZcToOffset(ZxNextCtcChannel *ch) {
  const uint32_t div = (ch->controlReg & 0x08u) != 0 ? 256u : 16u;
  const uint32_t mask = div - 1u;
  const uint32_t firstFire = (mask - (ch->prescalerCount & mask)) & mask;
  uint32_t fires;
  if (ch->count == 0) {
#if ZXNEXT_CORE_VERSION < 30204
    /* 3.02.01 only: a count of 0 not yet seen is a zero edge now (ctc_chan.vhd@3.02.01 ~166) */
    if (!ch->countZeroD) return 0;
#endif
    fires = 256u;
  } else {
    fires = ch->count;
  }
  return firstFire + 1u + (fires - 1u) * div;
}

/*
 * The trigger inputs form a ring (ctc_zc_to(2 downto 0) & ctc_zc_to(3)): channel n is clocked by
 * channel n-1, channel 0 by channel 3. A channel waiting for its upstream ZC/TO - a running counter,
 * or a timer waiting for its trigger (D3) - is processed after its upstream channel, walking the ring
 * from a channel that runs on its own (CtcDevice.advanceToSysClock).
 */
/*
 * Whether a channel runs as a timer (S_RUNNING, not counter mode). Only such a channel counts on its own:
 * a counter, and a timer waiting for its trigger, move only on the upstream channel's ZC/TO, so with no
 * timer running nothing in the ring can reach a zero count.
 */
static inline uint32_t zxnextCtcAnyTimerRunning(void) {
  for (uint32_t i = 0; i < 4u; i++) {
    const ZxNextCtcChannel *ch = &zxnextCtcChannels[i];
    if (ch->state == 3u && (ch->controlReg & 0x10u) == 0u) return 1u;
  }
  return 0u;
}

static void zxnextCtcAdvanceRunningToSysClock(uint32_t currentSysClock);

/*
 * Runs before every instruction (zxnextCpuShouldRaiseInt), so the idle case is inline: with no timer
 * running the full advance below finds no zero count anywhere and only moves the sync clock.
 */
static inline void zxnextCtcAdvanceToSysClock(uint32_t currentSysClock) {
  if (currentSysClock <= zxnextCtcLastSyncClock) return;
  if (!zxnextCtcAnyTimerRunning()) {
    zxnextCtcLastSyncClock = currentSysClock;
    return;
  }
  zxnextCtcAdvanceRunningToSysClock(currentSysClock);
}

__attribute__((noinline)) static void zxnextCtcAdvanceRunningToSysClock(uint32_t currentSysClock) {
  const uint32_t elapsed = currentSysClock - zxnextCtcLastSyncClock;
  zxnextCtcLastSyncClock = currentSysClock;

  uint32_t zcToCounts[4] = { 0, 0, 0, 0 };
  uint32_t firstZcTo[4] = { elapsed, elapsed, elapsed, elapsed };

  for (uint32_t i = 0; i < 4; i++) {
    ZxNextCtcChannel *ch = zxnextCtcChannel(i);
    if (ch->state == 3u && !zxnextCtcIsCounterMode(ch)) {
      firstZcTo[i] = zxnextCtcFirstZcToOffset(ch);
      zcToCounts[i] = zxnextCtcAdvanceChannelBySysClocks(ch, elapsed);
    }
  }

  uint32_t root = 4u;
  for (uint32_t i = 0; i < 4; i++) {
    if (!zxnextCtcIsTriggerDriven(zxnextCtcChannel(i))) {
      root = i;
      break;
    }
  }
  if (root < 4u) {
    for (uint32_t k = 1; k < 4; k++) {
      const uint32_t i = (root + k) & 0x03u;
      const uint32_t up = (i + 3u) & 0x03u;
      ZxNextCtcChannel *ch = zxnextCtcChannel(i);
      if (!zxnextCtcIsTriggerDriven(ch) || zcToCounts[up] == 0) continue;
      if (zxnextCtcIsCounterMode(ch)) {
        zcToCounts[i] = zxnextCtcAdvanceChannelByTriggers(ch, zcToCounts[up]);
      } else {
        /* A timer waiting for its trigger starts at the upstream channel's first ZC/TO */
        const uint32_t start = firstZcTo[up] < elapsed ? firstZcTo[up] : elapsed;
        zxnextCtcStartOnTrigger(ch);
        firstZcTo[i] = start + zxnextCtcFirstZcToOffset(ch);
        zcToCounts[i] = zxnextCtcAdvanceChannelBySysClocks(ch, elapsed - start);
      }
    }
  }

  /* im2_peripheral: every zero count latches the status; the enable decides about the interrupt */
  for (uint32_t i = 0; i < 4; i++) {
    if (zcToCounts[i] > 0) zxnextInterruptsRequest(ZXNEXT_INT_CTC0 + i, zxnextGetCtcIntEnabled(i), 1);
  }
}

/* The CTC clock (28 MHz) ticks per CPU T-state at the current speed */
static inline uint32_t zxnextCtcClocksPerTact(void) {
  return cpuTactScale;
}

/* A channel's counter `clocks` system clocks from now, without moving the channel. Only a running timer
   moves on its own; a counter, or a channel that is not running, reads as it is. */
static uint32_t zxnextCtcPeekAhead(ZxNextCtcChannel *ch, uint32_t clocks) {
  if (ch->state != 3u || zxnextCtcIsCounterMode(ch)) return ch->count;
  ZxNextCtcChannel copy = *ch;
  zxnextCtcAdvanceChannelBySysClocks(&copy, clocks);
  return copy.count;
}

void zxnextCtcReset(void) {
  for (uint32_t i = 0; i < 4; i++) {
    zxnextCtcChannels[i].state = 0;
    zxnextCtcChannels[i].controlReg = 0;
    zxnextCtcChannels[i].timeConstantReg = 0;
    zxnextCtcChannels[i].prescalerCount = 0;
    zxnextCtcChannels[i].count = 0;
    zxnextCtcChannels[i].countZeroD = 0;
    zxnextCtcChannels[i].iowrD = 0;
    zxnextCtcChannels[i].clkTrgD = 0;
    zxnextCtcChannels[i].zcTo = 0;
  }
  zxnextCtcLastSyncClock = 0;
  zxnextCtcIm2VectorWrite = 0;
}

void zxnextCtcClock(uint32_t channel, uint32_t iowr, uint32_t cpuData, uint32_t clkTrg, uint32_t intEnWr, uint32_t intEn) {
  ZxNextCtcChannel *ch = zxnextCtcChannel(channel);
  uint8_t oldControlReg = ch->controlReg;
  uint8_t oldTimeConstantReg = ch->timeConstantReg;
  uint8_t oldPrescalerCount = ch->prescalerCount;
  uint8_t oldCount = ch->count;
  uint8_t oldState = ch->state;
  uint8_t oldCountZeroD = ch->countZeroD;
  uint8_t oldIowrD = ch->iowrD;
  uint8_t oldClkTrgD = ch->clkTrgD;
  uint8_t byteData = (uint8_t)cpuData;
  uint8_t iowrHigh = iowr != 0;
  uint8_t clkTrgHigh = clkTrg != 0;
  uint8_t isCounterMode = (oldControlReg & 0x10u) != 0;
  uint8_t prescaler256 = (oldControlReg & 0x08u) != 0;
  uint8_t triggerEdgeRising = (oldControlReg & 0x04u) != 0;
  uint8_t triggerStart = (oldControlReg & 0x02u) != 0;
  uint8_t timeConstantFollows = (oldControlReg & 0x01u) != 0;
  uint8_t iowrEdge = iowrHigh && !oldIowrD;
  uint8_t iowrTcExp = timeConstantFollows && oldState != 0;
  uint8_t iowrTc = iowrEdge && iowrTcExp;
  uint8_t iowrCr = iowrEdge && !iowrTcExp && ((byteData & 0x01u) != 0);
  uint8_t resetSoftTrigger = iowrCr && ((byteData & 0x02u) != 0);
  uint8_t clkEdgeChange = iowrCr && (((byteData & 0x10u) != 0) != triggerEdgeRising);
  uint8_t clkTrgEdge = triggerEdgeRising
    ? ((clkTrgHigh && !oldClkTrgD) || clkEdgeChange)
    : ((oldClkTrgD && !clkTrgHigh) || clkEdgeChange);
  uint8_t resetSoft = oldState != 3;
  uint8_t pCountLo = (oldPrescalerCount & 0x0fu) == 0x0fu;
  uint8_t pCountHi = ((oldPrescalerCount >> 4) & 0x0fu) == 0x0fu;
  uint8_t prescalerClk = prescaler256 ? (pCountLo && pCountHi) : pCountLo;
  uint8_t tCountEn = isCounterMode ? clkTrgEdge : prescalerClk;
  uint8_t tCountZero = oldCount == 0;
#if ZXNEXT_CORE_VERSION >= 30204
  /* device/ctc_chan.vhd@3.02.04 ~152-170: ZC/TO on the enable that would count 1 -> 0, which reloads
     the time constant instead, so the counter never reads $00 (3.02.01, ctc_chan.vhd@3.02.01 ~142-166:
     count to $00, then the zero edge reloads on the next clock). The output is registered (`zc_to_d`,
     ~172-183), which is the clock 3.02.01's zero edge came out on; the event is counted here. */
  uint8_t zcTo = oldCount == 1 && tCountEn && oldState == 3;
  (void)oldCountZeroD;
#else
  uint8_t zcTo = tCountZero && !oldCountZeroD && oldState == 3;
#endif
  uint8_t stateNext = 0;

  if (resetSoftTrigger) {
    stateNext = (byteData & 0x04u) ? 1 : 0;
  } else if (oldState == 0) {
    stateNext = (iowrCr && (byteData & 0x04u)) ? 1 : 0;
  } else if (oldState == 1) {
    stateNext = iowrTc ? 2 : 1;
  } else if (oldState == 2) {
#if ZXNEXT_CORE_VERSION >= 30204
    /* device/ctc_chan.vhd@3.02.04 ~220-227: a control word with D2 while waiting for the trigger
       (S_TRIGGER) goes back to waiting for a time constant (S_RESET_TC). 3.02.01 stayed in S_WAIT and
       could start on the old constant (ctc_chan.vhd@3.02.01 ~205-210, D2 only set control_reg(0)). */
    if (iowrCr && (byteData & 0x04u)) stateNext = 1;
    else
#endif
    stateNext = (!isCounterMode && triggerStart && !clkTrgEdge) ? 2 : 3;
  } else {
    stateNext = 3;
  }

  ch->iowrD = iowrHigh;
  ch->clkTrgD = clkTrgHigh;
  ch->countZeroD = tCountZero;
  ch->zcTo = zcTo;
  ch->state = stateNext;
  ch->prescalerCount = resetSoft ? 0 : (uint8_t)(oldPrescalerCount + 1);
  if (resetSoft) ch->count = oldTimeConstantReg;
  else if (zcTo) ch->count = oldTimeConstantReg;
  else if (tCountEn) ch->count = (uint8_t)(oldCount - 1);
  if (iowrCr) ch->controlReg = (byteData >> 2) & 0x3fu;
  else if (iowrTc) ch->controlReg = oldControlReg & ~0x01u;
  else if (intEnWr) ch->controlReg = intEn ? (oldControlReg | 0x20u) : (oldControlReg & ~0x20u);
  if (iowrTc) ch->timeConstantReg = byteData;
}

void zxnextCtcOnFrameCompleted(void) {
  zxnextCtcAdvanceToSysClock(ZXNEXT_TACTS_IN_FRAME);
  zxnextCtcLastSyncClock = 0;
}

uint32_t zxnextCtcReadPort(uint32_t port) {
  if (!zxnextCtcPortsEnabled()) return 0xffu;
  const uint32_t channel = zxnextCtcPortChannel(port);
  if (channel >= 4u) return 0x00u;
  /* Port reads sample 2 T into the I/O cycle (zxnext-cpu.c), which suits the core's registered read
     paths. The CTC's counter reaches the data bus combinationally (ctc_chan.vhd o_cpu_d <= t_count), so
     the CPU sees it as it is when it latches the data at the end of the cycle, 2 T later: the counter
     is read as of then (F3-8, test/vhdl/f3/probes-timing.cjs group T). Peeking ahead does not move the
     channel's own clock. */
  zxnextCtcAdvanceToSysClock(frameTacts28);
  return zxnextCtcPeekAhead(zxnextCtcChannel(channel), 2u * zxnextCtcClocksPerTact());
}

void zxnextCtcWritePort(uint32_t port, uint32_t value) {
  if (!zxnextCtcPortsEnabled()) return;
  const uint32_t channel = zxnextCtcPortChannel(port);
  if (channel >= 4u) return;

  ZxNextCtcChannel *ch = zxnextCtcChannel(channel);
  if (((value & 0x01u) == 0) && !zxnextGetCtcExpectingTimeConstant(channel)) {
    zxnextCtcIm2VectorWrite = 1;
    return;
  }

  zxnextCtcAdvanceToSysClock(frameTacts28);
  zxnextCtcClock(channel, 1, value, 0, 0, 0);
  uint32_t zeroCounts = ch->zcTo ? 1u : 0u;
  zxnextCtcClock(channel, 0, value, 0, 0, 0);
  if (ch->zcTo) zeroCounts++;
  zxnextCtcLastSyncClock += 2u;
  /* A control word that flips D4 counts an edge (ctc_chan clk_edge_change); a zero count it reaches is
     a ZC/TO like any other (ctc_chan ~142-166): the status latches and the next channel of the ring is
     clocked (zxnext.vhd ~1897, ~4044-4073) */
  if (zeroCounts > 0u) {
    zxnextInterruptsRequest(ZXNEXT_INT_CTC0 + channel, zxnextGetCtcIntEnabled(channel), 1);
    for (uint32_t k = 1u; k < 4u && zeroCounts > 0u; k++) {
      const uint32_t i = (channel + k) & 0x03u;
      ZxNextCtcChannel *next = zxnextCtcChannel(i);
      if (!zxnextCtcIsTriggerDriven(next)) break;
      if (zxnextCtcIsCounterMode(next)) {
        zeroCounts = zxnextCtcAdvanceChannelByTriggers(next, zeroCounts);
        if (zeroCounts > 0u) zxnextInterruptsRequest(ZXNEXT_INT_CTC0 + i, zxnextGetCtcIntEnabled(i), 1);
      } else {
        /* A timer waiting for its trigger starts now; its zero counts come with time */
        zxnextCtcStartOnTrigger(next);
        break;
      }
    }
  }
}

/* NextReg $C5 writes control_reg(7) directly (ctc_chan.vhd i_int_en_wr) */
void zxnextCtcSetIntEnabled(uint32_t channel, uint32_t enabled) {
  ZxNextCtcChannel *ch = zxnextCtcChannel(channel);
  ch->controlReg = enabled ? (ch->controlReg | 0x20u) : (ch->controlReg & ~0x20u);
}

/* Brings the CTC up to the current tact - before INT is sampled, so zero counts interrupt on time */
static inline void zxnextCtcSync(void) {
  zxnextCtcAdvanceToSysClock(frameTacts28);
}

uint32_t zxnextGetCtcState(uint32_t channel) { return zxnextCtcChannel(channel)->state; }
uint32_t zxnextGetCtcControlReg(uint32_t channel) { return zxnextCtcChannel(channel)->controlReg; }
uint32_t zxnextGetCtcTimeConstant(uint32_t channel) { return zxnextCtcChannel(channel)->timeConstantReg; }
uint32_t zxnextGetCtcCount(uint32_t channel) { return zxnextCtcChannel(channel)->count; }
uint32_t zxnextGetCtcZcTo(uint32_t channel) { return zxnextCtcChannel(channel)->zcTo; }
uint32_t zxnextGetCtcIntEnabled(uint32_t channel) { return (zxnextCtcChannel(channel)->controlReg & 0x20u) != 0; }
uint32_t zxnextGetCtcExpectingTimeConstant(uint32_t channel) {
  ZxNextCtcChannel *ch = zxnextCtcChannel(channel);
  return (ch->controlReg & 0x01u) != 0 && ch->state != 0;
}
