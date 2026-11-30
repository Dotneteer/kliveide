/*
 * The MOS 6526 CIA (`dev/plans/commodore/C64.md` §5), shared by the C64 and the C128.
 *
 * Klive's own code, written from the research pack (`dev/research/commodore/C64_SYSTEM.md` §3, cited as
 * C64 §n). Included into a machine's translation unit; no file-scope state, so a machine holds two.
 *
 * Phase 3's model (the C64 skeleton): the ports with their data direction registers, both timers with
 * every count source a C64 without a user-port device can see, one-shot and continuous modes, force
 * load, the interrupt control register, and the time-of-day clock; Phase 5's work so far (C64.md §5, measured
 * against VICE's CIA/ testprogs, the core README): the old/new interrupt delay, the counter's reload, the
 * run/stop pipeline both timers share, and the serial shift register's output mode. Not yet: the timer B
 * bug, PB6/PB7 timer outputs, the shift register's input mode.
 *
 * The bus contract: the machine sets `paIn`/`pbIn` (the levels external devices put on the pins) before
 * a register read, calls `cia6526Read`/`cia6526Write` for the CPU's access, then `cia6526Tick` once per
 * phi2 cycle. `irq` is the /IRQ (CIA1) or /NMI (CIA2) output, 1 = asserted.
 */
#include <stdint.h>

#define CIA_ICR_TA 0x01
#define CIA_ICR_TB 0x02
#define CIA_ICR_ALARM 0x04
#define CIA_ICR_SDR 0x08
#define CIA_ICR_FLAG 0x10

#define CIA_CR_START 0x01
#define CIA_CR_ONESHOT 0x08
#define CIA_CR_LOAD 0x10
#define CIA_CRA_TOD50 0x80
#define CIA_CRB_ALARM 0x80

/*
 * The run/stop pipeline (the CIA/timerbasics dumps of real machines, ciavarious, bascan's dump and the
 * cia-sdr-icr references; core README): a start counts from the second cycle after its write, from the
 * third when the same write force-loads a latch above 1 (the load takes a cycle); a stop lets two more counts
 * through; a force load wins over those counts. A force load into a running timer pauses it for three cycles
 * (spritecrunch2's raster sync, which force-loads the timer the KERNAL left running). A stopped timer frozen
 * on its pending underflow still raises that flag when restarted with a force load, without counting the
 * underflow or losing a cycle; writing the latch's high byte into a stopped counter clears it instead.
 */
#define CIA_START_DELAY 2u
#define CIA_STOP_COUNTS 2u
#define CIA_LOAD_PAUSE 3u

/*
 * The serial shift register's timing in output mode (the cia-sdr-icr references): the SDR flag rises
 * CIA_SDR_FLAG_DELAY cycles after the 15th timer A underflow counted from the one that loads the byte. An
 * internal level, set 4 and 6 cycles after each even underflow of a byte (cleared again at 5) and cleared 7
 * cycles after each odd one, is clocked by timer A's pipeline: it freezes when the timer stops, and a byte
 * written to the SDR while it is high raises the SDR flag at once. Stopped for long (between the tests'
 * latch sweeps), the frozen level is gone: CIA_SDR_DECAY is provisional, anywhere between a test's ~100
 * cycles and a sweep's checks. At latch 0 the shift register does not run: a written byte raises the flag.
 */
#define CIA_SDR_FLAG_DELAY 3u /* at latch 1: 4, at latch 2: 6 */
#define CIA_SDR_LEVEL_DELAY 2u
#define CIA_SDR_DECAY 10000u

/* One timer: A counts phi2 (or CNT); B counts phi2, CNT or A's underflows */
typedef struct CiaTimer {
  uint16_t counter, latch;
  uint8_t cr;         /* the control register, without the force-load strobe */
  uint8_t delay;      /* cycles before a start, or a load into a running timer, lets it count */
  uint8_t stopCounts; /* counts a stop still lets through */
  uint8_t underflowOnCount; /* restarted while frozen on its pending underflow: the next count raises it */
  uint8_t reloaded;   /* timer A reached 0 and shows the latch: the next count is the underflow */
  uint8_t toggle;     /* the PB6/PB7 toggle output: set by a start, flipped by each underflow */
  uint8_t pulse;      /* the PB6/PB7 pulse output: high for the cycle after an underflow */
  uint8_t toggleSet;  /* a start sets the toggle again in its first counting cycle (2 = delayed, 1 = next) */
} CiaTimer;

typedef struct Cia6526 {
  /* --- Ports (C64 §3.1) */
  uint8_t pra, prb, ddra, ddrb;
  uint8_t paIn, pbIn; /* external pin levels, 1 = high; the machine sets them before a read */

  /* --- Timers */
  CiaTimer a, b;
  uint8_t taUnderflowed; /* timer A underflowed in the last tick (timer B's count source) */

  /* --- Interrupts (C64 §3.2) */
  uint8_t icr;  /* the flags */
  uint8_t mask; /* the enabled sources */
  uint8_t irq;  /* the output, 1 = asserted */
  uint8_t irqDelay; /* cycles until /IRQ follows a flag (C64 §3.3) */
  uint8_t irqPulse; /* /IRQ was asserted for flags an ICR read had already cleared: released next cycle */
  uint8_t irBit;    /* the 6526A's ICR bit 7, shown with a timer's flag, a cycle ahead of its /IRQ */
  uint8_t icrRead;  /* an ICR read: 1 in its cycle's tick, 2 in the next (the old 6526's timer B bug) */
  uint8_t irqGhost; /* /IRQ for a flag the timer B bug lost: held until an ICR read (which shows bit 7) */
  uint8_t irqTimer; /* the coming /IRQ is a timer's (cia6526RaiseTimer), above latch 1 */

  /* --- The model (C64 §3.3): 0 = the old 6526, 1 = the new 6526A; kept over a reset */
  uint8_t newModel;

  /* --- Time of day (C64 §3.4): BCD tenths, seconds, minutes, hours (bit 7 = PM) */
  uint8_t tod[4];
  uint8_t alarm[4];
  uint8_t todLatch[4];
  uint8_t todLatched; /* reading hours froze the read-out until tenths is read */
  uint8_t todStopped; /* writing hours stopped the clock until tenths is written */
  uint8_t todTicks;   /* power-line ticks towards the next tenth */
  uint8_t todMatch;   /* the time equals the alarm: the flag rises when it becomes equal */

  /* --- The serial shift register (C64 §3.5), output mode (CRA bit 6): a written byte waits in the SDR
         until a timer A underflow loads it; that and each later underflow toggle CNT, every second one
         shifts a bit out, so 16 underflows send a byte, and the SDR flag rises after the 15th (the timing
         above); a byte waiting then follows on. Input mode shifts on CNT edges, which nothing makes on a
         C64. */
  uint8_t sdr;
  uint8_t sdrPending;  /* a byte written to the SDR waits for the shift register */
  uint8_t shiftEdges;  /* CNT edges still to make for the byte being sent */
  uint8_t sdrFlagDelay; /* cycles until the SDR flag rises */
  uint16_t sdrSetPipe, sdrClrPipe; /* the internal level's pending set and clear events, one bit a cycle */
  uint8_t sdrLevel;  /* the internal level: high, a byte written to the SDR raises the flag at once */
  uint32_t sdrIdle;  /* cycles timer A has been stopped, towards CIA_SDR_DECAY */
} Cia6526;

static void cia6526Reset(Cia6526 *c) {
  const uint8_t newModel = c->newModel;
  uint8_t *bytes = (uint8_t *)c;
  for (unsigned i = 0; i < sizeof(Cia6526); i++) bytes[i] = 0;
  c->newModel = newModel;
  c->paIn = 0xFF;
  c->pbIn = 0xFF;
  c->a.counter = c->a.latch = 0xFFFF;
  c->b.counter = c->b.latch = 0xFFFF;
  c->tod[3] = 0x01;   /* 1:00:00.0 AM after reset (C64 §3.4) */
  c->todStopped = 1;  /* and not running until tenths is written (CIA/tod's powerup) */
}

/* The port levels: an output bit drives its latch, an input bit floats high (the pull-ups), and an
   external device can pull either low */
static inline uint8_t cia6526PortA(const Cia6526 *c) { return (uint8_t)((c->pra | (uint8_t)~c->ddra) & c->paIn); }
/* Port B with the timers' outputs: CRA bit 1 puts timer A's on PB6, CRB bit 1 timer B's on PB7, whatever
   the DDR says; bit 2 picks the toggle (1) or the one-cycle pulse (0) (6526 data sheet; ciavarious/cia10-13) */
static inline uint8_t ciaTimerOutput(const CiaTimer *t) { return (t->cr & 0x04) ? t->toggle : t->pulse; }
static inline uint8_t cia6526DrivenB(const Cia6526 *c) {
  uint8_t v = (uint8_t)(c->prb | (uint8_t)~c->ddrb);
  if (c->a.cr & 0x02) v = (uint8_t)((v & ~0x40) | (ciaTimerOutput(&c->a) ? 0x40 : 0));
  if (c->b.cr & 0x02) v = (uint8_t)((v & ~0x80) | (ciaTimerOutput(&c->b) ? 0x80 : 0));
  return v;
}
static inline uint8_t cia6526PortB(const Cia6526 *c) { return (uint8_t)(cia6526DrivenB(c) & c->pbIn); }
/* What the chip drives, before external devices (the C64 reads its keyboard from this) */
static inline uint8_t cia6526DrivenA(const Cia6526 *c) { return (uint8_t)(c->pra | (uint8_t)~c->ddra); }

/*
 * A source's flag: the ICR shows it at once; the new 6526A asserts /IRQ (and ICR bit 7) in the same cycle,
 * the old 6526 in the next (C64 §3.3; the testprogs' timerbasics read $01 in that cycle)
 */
static inline void cia6526Raise(Cia6526 *c, uint8_t flag) {
  /* (timer B counting timer A: the bug's cycle follows timer A's underflow, which reaches timer B a cycle
     later above latch 1, see cia6526Tick; ciavarious/cia8) */
  const uint8_t lost = (uint8_t)(!c->newModel && flag == CIA_ICR_TB && c->icrRead == (c->a.latch > 1 ? 1u : 2u));
  if (!lost) c->icr |= flag;
  if (!(flag & c->mask)) return;
  if (lost) c->irqGhost = 1;
  c->irqTimer = 0;
  if (c->newModel) c->irq = 1;
  else c->irqDelay = 1;
}

/*
 * A timer's flag counting phi2, raised in the cycle the counter reloads (it shows the latch): /IRQ follows a
 * cycle later than for the other sources, one cycle on the 6526A (whose ICR bit 7 shows at once) and two on
 * the old 6526 (irqdelay, irqdelay2, timer_test1_new, timerbasics). An ICR read in between clears the flags but
 * not the coming /IRQ, which is then a one-cycle pulse: enough for CIA2's edge-triggered NMI
 * (irqdelay-cia2-oneshot-4). Only an enabled flag schedules /IRQ: a masked one raised while an enabled one
 * waits makes no pulse (CIA-AcountsB: timer A's flags every 5 cycles beside timer B's NMI)
 */
static inline void cia6526RaiseTimer(Cia6526 *c, uint8_t flag) {
  /* The old 6526's timer B bug: an ICR read in the cycle timer B's flag is raised loses that flag, but not its
     /IRQ, which then stays asserted, without a flag, until the next read; timer A's is kept, and the
     6526A has no such loss (ciavarious/cia3, cia3a, against cia3new; cia-timer's interrupt rows) */
  const uint8_t lost = (uint8_t)(!c->newModel && flag == CIA_ICR_TB && c->icrRead == 1);
  if (!lost) c->icr |= flag;
  if (!(flag & c->mask)) return;
  if (lost) c->irqGhost = 1;
  c->irqDelay = (uint8_t)(c->newModel ? 1u : 2u);
  c->irqTimer = (uint8_t)((flag == CIA_ICR_TA ? c->a.latch : c->b.latch) > 1);
  if (c->newModel) c->irBit = 1;
}

/*
 * The clock's digits are binary counters that carry by comparing values (CIA/tod's readme and fix-* tests):
 * a digit at 9 goes to 0 and carries, any other value counts on within its bits (so an invalid 4-bit digit
 * wraps from 15 to 0 without a carry); seconds and minutes carry on from $59; hours go 11 -> 12 (flipping
 * AM/PM), 12 -> 1, and their low digit carries at 9 only below 10.
 */
static inline uint8_t ciaTodSixty(uint8_t v, uint8_t *carry) {
  const uint8_t low = (uint8_t)(v & 0x0F), high = (uint8_t)((v >> 4) & 0x07);
  *carry = (uint8_t)(v == 0x59);
  if (*carry) return 0;
  if (low != 9) return (uint8_t)((high << 4) | ((low + 1) & 0x0F));
  return (uint8_t)(((high + 1) & 0x07) << 4);
}

static inline uint8_t ciaTodHour(uint8_t v) {
  const uint8_t pm = (uint8_t)(v & 0x80), hour = (uint8_t)(v & 0x1F);
  if (hour == 0x11) return (uint8_t)((pm ^ 0x80) | 0x12);
  if (hour == 0x12) return (uint8_t)(pm | 0x01);
  if (hour == 0x09) return (uint8_t)(pm | 0x10);
  return (uint8_t)(pm | (hour & 0x10) | (((hour & 0x0F) + 1) & 0x0F));
}

/* The alarm comparator compares all the time: the flag rises when the time becomes equal to the alarm, by a
   tick or by a write to either (powerup: setting 0:00:00.0 meets the power-up alarm) */
static inline void ciaTodCompare(Cia6526 *c) {
  const uint8_t match = (uint8_t)(c->tod[0] == c->alarm[0] && c->tod[1] == c->alarm[1] && c->tod[2] == c->alarm[2] &&
                                  c->tod[3] == c->alarm[3]);
  if (match && !c->todMatch) cia6526Raise(c, CIA_ICR_ALARM);
  c->todMatch = match;
}

/*
 * One power-line tick (50 or 60 Hz, the machine's mains frequency): the divider counts to 5 (CRA bit 7) or
 * 6 and is compared only on a tick, so switching to 50 Hz with the divider at 5 lets it run on to 6, where
 * it wraps to 0 (hzsync6)
 */
static void cia6526TodTick(Cia6526 *c) {
  if (c->todStopped) return;
  const uint8_t divider = (c->a.cr & CIA_CRA_TOD50) ? 5u : 6u;
  ++c->todTicks;
  if (c->todTicks != divider) {
    if (c->todTicks >= 6) c->todTicks = 0;
    return;
  }
  c->todTicks = 0;
  uint8_t carry = c->tod[0] == 9;
  c->tod[0] = carry ? 0 : (uint8_t)((c->tod[0] + 1) & 0x0F);
  if (carry) c->tod[1] = ciaTodSixty(c->tod[1], &carry);
  if (carry) c->tod[2] = ciaTodSixty(c->tod[2], &carry);
  if (carry) c->tod[3] = ciaTodHour(c->tod[3]);
  ciaTodCompare(c);
}

/* The internal level's events after an underflow: set 4 and 6 cycles on (only 6 for the byte's last), the
   normal chip's bounce clear at 5, or a clear 7 cycles on; bit n of a pipe fires 8 - n cycles on, plus
   CIA_SDR_LEVEL_DELAY (and 3 more at latch 2, as for the flag) */
static inline void ciaSdrLevelSet(Cia6526 *c, uint8_t last) {
  c->sdrSetPipe |= (uint16_t)(last ? 0x04u : 0x14u);
  c->sdrClrPipe |= 0x08u;
}
static inline void ciaSdrLevelClear(Cia6526 *c) { c->sdrClrPipe |= 0x02u; }

/* A timer A underflow in output mode: a CNT edge for the byte being sent, or the load of a waiting byte */
static inline void cia6526ShiftOut(Cia6526 *c) {
  if (c->shiftEdges) {
    const uint8_t before = c->shiftEdges--;
    if (c->shiftEdges == 1) c->sdrFlagDelay = (uint8_t)(c->a.latch == 1 ? 4u : c->a.latch == 2 ? 6u : CIA_SDR_FLAG_DELAY);
    if (before == 1) {
      ciaSdrLevelClear(c);
    } else {
      /* --- Underflows left after this one: even ones set the level, odd ones clear it */
      const uint8_t left = (uint8_t)(c->shiftEdges - 1);
      if (left == 0) ciaSdrLevelSet(c, 1);
      else if (left & 1) ciaSdrLevelClear(c);
      else ciaSdrLevelSet(c, 0);
    }
    return;
  }
  if (c->sdrPending) {
    /* --- The load: the first of the byte's 16 underflows */
    c->sdrPending = 0;
    c->shiftEdges = 15;
    ciaSdrLevelSet(c, 0);
    return;
  }
  ciaSdrLevelClear(c);
}

/* One cycle of the internal level's events, clocked with timer A: frozen while it is stopped */
static inline void ciaSdrLevelTick(Cia6526 *c) {
  if (!(c->a.cr & CIA_CR_START) && !c->a.stopCounts) {
    if (++c->sdrIdle == CIA_SDR_DECAY) c->sdrSetPipe = c->sdrClrPipe = c->sdrLevel = 0;
    return;
  }
  c->sdrIdle = 0;
  const unsigned top = 7u + CIA_SDR_LEVEL_DELAY + (c->a.latch == 2 ? 3u : 0u);
  const uint16_t mask = (uint16_t)((2u << top) - 1u);
  if ((c->sdrClrPipe >> top) & 1u) c->sdrLevel = 0;
  c->sdrClrPipe = (uint16_t)((c->sdrClrPipe << 1) & mask);
  if ((c->sdrSetPipe >> top) & 1u) c->sdrLevel = 1;
  c->sdrSetPipe = (uint16_t)((c->sdrSetPipe << 1) & mask);
}

/*
 * A timer's count pulse in one phi2 cycle, through the run/stop pipeline. Counting phi2, a timer reaching 0
 * shows the latch at once and holds it for the underflow cycle (period latch + 1; timerbasics and ciavarious
 * never read 0); timer B counting A's underflows still shows 0 until a cycle before the next count, then the
 * latch, and underflows with that count (showing the latch at once loses ciavarious/cia7). The result's bits: CIA_TICK_UNDERFLOW (the count source of timer B and the shift
 * register), CIA_TICK_RELOAD (the counter reloaded: the flag, cia6526RaiseTimer), CIA_TICK_FLAG (the
 * frozen underflow's flag, at once)
 */
#define CIA_TICK_UNDERFLOW 1u
#define CIA_TICK_RELOAD 2u
#define CIA_TICK_FLAG 4u
static inline uint8_t ciaTimerTick(CiaTimer *t, uint8_t pulse, uint8_t showsLatch, uint8_t early) {
  /* (`early`: the count source's pulse a cycle ahead of `pulse`, which reloads a timer at 0 to show its latch
     until `pulse` makes the underflow) */
  const uint8_t stopCount = t->stopCounts;
  if (stopCount) t->stopCounts--;
  if (!(t->cr & CIA_CR_START) && !stopCount) return 0;
  if (t->delay) {
    t->delay--;
    return 0;
  }
  if (early && t->counter == 0 && !t->reloaded && !t->underflowOnCount) {
    t->counter = t->latch;
    t->reloaded = 1;
  }
  if (!pulse) return 0;
  if (t->underflowOnCount) {
    t->underflowOnCount = 0;
    if (t->counter <= 1) {
      t->counter = t->latch;
      t->reloaded = 1;
    } else {
      t->counter--;
    }
    return CIA_TICK_FLAG;
  }
  if (showsLatch) {
    if (t->reloaded) {
      t->reloaded = 0;
      if (t->cr & CIA_CR_ONESHOT) t->cr &= (uint8_t)~CIA_CR_START;
      return CIA_TICK_UNDERFLOW;
    }
    /* A counter of 0 (a force load of latch 0, a stop at 0) reloads and underflows in one count, its flag
       raised as for the other sources (CIA/reload0) */
    if (t->counter == 0) {
      t->counter = t->latch;
      if (t->cr & CIA_CR_ONESHOT) t->cr &= (uint8_t)~CIA_CR_START;
      return CIA_TICK_FLAG | CIA_TICK_UNDERFLOW;
    }
    /* The last count a stop lets through takes 1 to 0 and stays there; the reload waits for a count (reload0b) */
    if (t->counter == 1 && stopCount == 1 && !(t->cr & CIA_CR_START)) {
      t->counter = 0;
      return 0;
    }
    if (t->counter <= 1) {
      t->counter = t->latch;
      t->reloaded = 1;
      return CIA_TICK_RELOAD;
    }
    t->counter--;
    return 0;
  }
  if (t->reloaded) {
    t->reloaded = 0;
    if (t->cr & CIA_CR_ONESHOT) t->cr &= (uint8_t)~CIA_CR_START;
    return CIA_TICK_UNDERFLOW | CIA_TICK_FLAG;
  }
  if (t->counter == 0) {
    t->counter = t->latch;
    if (t->cr & CIA_CR_ONESHOT) t->cr &= (uint8_t)~CIA_CR_START;
    return CIA_TICK_UNDERFLOW | CIA_TICK_FLAG;
  }
  t->counter--;
  return 0;
}

/*
 * The PB6/PB7 outputs (ciavarious/cia10-13, pb6pb7). Counting phi2, the toggle flips in the cycle the timer
 * reloads (shows the latch), and so does the pulse, except at latch 0-1, where it comes in the underflow cycle
 * after; counting timer A, both follow the underflow. A start sets the toggle high, and again in its first
 * counting cycle, after any flip there: at latch 0-1 that cycle reloads, and the flip is lost.
 */
static inline void ciaTimerOutputs(CiaTimer *t, uint8_t tick, uint8_t phi2) {
  /* (a counter of 0 reloads and underflows in one count: CIA_TICK_FLAG with CIA_TICK_UNDERFLOW) */
  const uint8_t reload = (uint8_t)((tick & CIA_TICK_RELOAD) || (tick & (CIA_TICK_FLAG | CIA_TICK_UNDERFLOW)) == (CIA_TICK_FLAG | CIA_TICK_UNDERFLOW));
  const uint8_t event = (uint8_t)(phi2 && t->latch > 1 ? reload : (tick & CIA_TICK_UNDERFLOW));
  const uint8_t flip = (uint8_t)(phi2 ? reload : (tick & CIA_TICK_UNDERFLOW));
  t->pulse = (uint8_t)(event != 0);
  if (flip) t->toggle ^= 1;
  if (t->toggleSet == 2 && !t->delay) t->toggleSet = 1;
  else if (t->toggleSet == 1) {
    t->toggleSet = 0;
    t->toggle = 1;
  }
}

/*
 * A write to a control register: the start and stop pipelines, the force load. A start that also
 * force-loads takes a cycle longer above latch 1, or above latch 0 for timer B counting timer A's
 * underflows (`countsA`; CIA-AcountsB's dumps at TB latch 1 and 0)
 */
static inline void ciaTimerWriteCr(CiaTimer *t, uint8_t v, uint8_t countsA) {
  const uint8_t running = (uint8_t)(t->cr & CIA_CR_START);
  if ((v & CIA_CR_START) && !running) {
    t->toggle = 1;
    t->toggleSet = 2;
  }
  if ((v & CIA_CR_START) && !running) t->delay = (uint8_t)(CIA_START_DELAY + ((v & CIA_CR_LOAD) && t->latch > (countsA ? 0u : 1u) ? 1u : 0u));
  if (!(v & CIA_CR_START) && running && !t->delay) t->stopCounts = CIA_STOP_COUNTS;
  /* A start of a timer at 0 underflows from 0 first: a force load then waits for that underflow's reload and
     adds no start cycle (reload0a; at latch 1 the force load wins, ciavarious/cia10's pulse) */
  const uint8_t zeroStart = (uint8_t)((v & CIA_CR_START) && !running && t->counter == 0 && !t->reloaded && t->latch > 1);
  if (zeroStart && (v & CIA_CR_LOAD)) t->delay = CIA_START_DELAY;
  /* A one-shot force load into a running timer whose underflow is due within the load's pause (at 2, or at 1
     about to reload) lets that underflow end the one-shot run: stopped, showing the latch (reload0a, reload0b;
     fitted) */
  if (running && (v & CIA_CR_START) && (v & CIA_CR_LOAD) && (v & CIA_CR_ONESHOT) && !t->delay &&
      ((t->counter <= 1 && !t->reloaded) || t->counter == 2)) {
    t->counter = t->latch;
    t->reloaded = 0;
    t->cr = (uint8_t)(v & (uint8_t)~(CIA_CR_LOAD | CIA_CR_START));
    return;
  }
  if ((v & CIA_CR_LOAD) && !zeroStart) {
    t->counter = t->latch;
    if (t->reloaded && !running) t->underflowOnCount = 1;
    t->reloaded = 0;
    t->stopCounts = 0;
    if ((v & CIA_CR_START) && running && !t->delay) t->delay = CIA_LOAD_PAUSE;
  }
  t->cr = (uint8_t)(v & (uint8_t)~CIA_CR_LOAD);
}

/* A write to a latch's high byte loads a stopped counter */
static inline void ciaTimerWriteHigh(CiaTimer *t, uint8_t v) {
  t->latch = (uint16_t)((t->latch & 0x00FF) | (v << 8));
  if (!(t->cr & CIA_CR_START)) {
    t->counter = t->latch;
    t->reloaded = 0;
  }
}

/* One phi2 cycle: the timers count */
static inline void cia6526Tick(Cia6526 *c) {
  if (c->irqPulse) {
    c->irqPulse = 0;
    if (!(c->icr & c->mask)) c->irq = 0;
  }
  if (c->irqDelay && --c->irqDelay == 0) {
    c->irq = 1;
    /* (only a read that cleared the flags makes it a pulse: a mask cleared meanwhile leaves /IRQ asserted until
       the next read, cia-icr-test2) */
    if (!(c->icr & 0x1F) && !c->irqGhost) c->irqPulse = 1;
  }
  if (c->sdrFlagDelay && --c->sdrFlagDelay == 0) cia6526Raise(c, CIA_ICR_SDR);
  /* --- Timer A counts phi2 (CRA bit 5 = 0); CNT sees no edges on a C64 */
  const uint8_t ta = ciaTimerTick(&c->a, (uint8_t)((c->a.cr & 0x20) == 0), 1, 0);
  const uint8_t taBefore = c->taUnderflowed;
  c->taUnderflowed = (uint8_t)(ta & CIA_TICK_UNDERFLOW);
  ciaTimerOutputs(&c->a, ta, 1);
  if (ta & CIA_TICK_FLAG) cia6526Raise(c, CIA_ICR_TA);
  if (ta & CIA_TICK_RELOAD) cia6526RaiseTimer(c, CIA_ICR_TA);
  if (c->taUnderflowed && (c->a.cr & 0x40)) cia6526ShiftOut(c);
  ciaSdrLevelTick(c);
  /* --- CRB bits 5-6: phi2, CNT (never on a C64), TA underflows, TA underflows while CNT is high (always).
         Timer B counts an underflow of A a cycle after it, and at 0 already shows its latch in that cycle
         (CIA-AcountsB's dumps of both models, timer A latches 4-19); with timer A at latch 1 it counts in the
         underflow's own cycle (ciavarious/cia7, cia14). Fitted, like the start's latch-1 threshold */
  const uint8_t source = (uint8_t)((c->b.cr >> 5) & 3u);
  const uint8_t pulse = source == 0 ? 1u : source == 1 ? 0u : c->a.latch > 1 ? taBefore : c->taUnderflowed;
  const uint8_t tb = ciaTimerTick(&c->b, pulse, source == 0, (uint8_t)(source >= 2 && c->taUnderflowed));
  ciaTimerOutputs(&c->b, tb, source == 0);
  if (tb & CIA_TICK_RELOAD) cia6526RaiseTimer(c, CIA_ICR_TB);
  if (tb & CIA_TICK_FLAG) cia6526Raise(c, CIA_ICR_TB);
  if (c->icrRead && c->icrRead < 3) c->icrRead++;
}

static uint8_t cia6526Read(Cia6526 *c, uint8_t reg) {
  switch (reg & 0x0F) {
    case 0x0: return cia6526PortA(c);
    case 0x1: return cia6526PortB(c);
    case 0x2: return c->ddra;
    case 0x3: return c->ddrb;
    case 0x4: return (uint8_t)c->a.counter;
    case 0x5: return (uint8_t)(c->a.counter >> 8);
    case 0x6: return (uint8_t)c->b.counter;
    case 0x7: return (uint8_t)(c->b.counter >> 8);
    case 0x8: {
      const uint8_t v = c->todLatched ? c->todLatch[0] : c->tod[0];
      c->todLatched = 0;
      return v;
    }
    case 0x9: return c->todLatched ? c->todLatch[1] : c->tod[1];
    case 0xA: return c->todLatched ? c->todLatch[2] : c->tod[2];
    case 0xB:
      if (!c->todLatched) {
        for (int i = 0; i < 4; i++) c->todLatch[i] = c->tod[i];
        c->todLatched = 1;
      }
      return c->todLatch[3];
    case 0xC: return c->sdr;
    case 0xD: {
      /* (the old 6526's bit 7 also shows a timer's /IRQ asserting in the read's own cycle: cia-timer's dumps;
         not the shift register's, and not at latch 1, cia-icr-test-*-old: latch 1's timing is open, see the
         core README) */
      const uint8_t v = (uint8_t)(c->icr | (c->irq || c->irBit || (c->irqDelay == 1 && c->irqTimer && !c->newModel) ? 0x80 : 0));
      c->irqGhost = 0;
      /* The old 6526: a read in the cycle after a timer's flag also cancels its coming /IRQ; one later leaves a
         one-cycle pulse (cia-timer's NMI rows; irqdelay-cia2-oneshot-4) */
      if (!c->newModel && c->irqDelay == 2) c->irqDelay = 0;
      c->irBit = 0;
      c->icr = 0;
      c->irq = 0;
      c->icrRead = 1;
      return v;
    }
    case 0xE: return c->a.cr;
    default: return c->b.cr;
  }
}

static void cia6526Write(Cia6526 *c, uint8_t reg, uint8_t v) {
  switch (reg & 0x0F) {
    case 0x0: c->pra = v; break;
    case 0x1: c->prb = v; break;
    case 0x2: c->ddra = v; break;
    case 0x3: c->ddrb = v; break;
    case 0x4: c->a.latch = (uint16_t)((c->a.latch & 0xFF00) | v); break;
    case 0x5: ciaTimerWriteHigh(&c->a, v); break;
    case 0x6: c->b.latch = (uint16_t)((c->b.latch & 0xFF00) | v); break;
    case 0x7: ciaTimerWriteHigh(&c->b, v); break;
    case 0x8:
    case 0x9:
    case 0xA:
    case 0xB: {
      const int i = (reg & 0x0F) - 8;
      uint8_t value = i == 0 ? (uint8_t)(v & 0x0F) : i == 3 ? (uint8_t)(v & 0x9F) : (uint8_t)(v & 0x7F);
      if (c->b.cr & CIA_CRB_ALARM) {
        c->alarm[i] = value;
      } else {
        /* Writing hours stops the clock; writing tenths starts it again (C64 §3.4) and, only when it
           was stopped, resets the power-line divider (hzsync0, hzsync1). Writing 12 flips AM/PM. */
        if (i == 3) {
          c->todStopped = 1;
          if ((value & 0x1F) == 0x12) value ^= 0x80;
        }
        if (i == 0 && c->todStopped) {
          c->todStopped = 0;
          c->todTicks = 0;
        }
        c->tod[i] = value;
      }
      ciaTodCompare(c);
      break;
    }
    case 0xC:
      c->sdr = v;
      if ((c->a.cr & 0x40) && c->a.latch == 0) {
        c->sdrFlagDelay = 1;
      } else if (c->a.cr & 0x40) {
        c->sdrPending = 1;
        if (c->sdrLevel && !c->sdrFlagDelay) c->sdrFlagDelay = 1;
      }
      break;
    case 0xD:
      if (v & 0x80) c->mask |= (uint8_t)(v & 0x1F);
      else c->mask &= (uint8_t)~(v & 0x1F);
      if (c->icr & c->mask) c->irq = 1;
      break;
    case 0xE:
      if ((v ^ c->a.cr) & 0x40) {
        /* A direction change abandons the byte being shifted */
        c->shiftEdges = 0;
        c->sdrPending = 0;
      }
      ciaTimerWriteCr(&c->a, v, 0);
      break;
    default:
      ciaTimerWriteCr(&c->b, v, (uint8_t)((v & 0x40) != 0));
      break;
  }
}
