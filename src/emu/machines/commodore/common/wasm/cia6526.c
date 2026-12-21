/*
 * The MOS 6526 CIA (`dev/plans/commodore/C64.md` §5), shared by the C64 and the C128.
 *
 * Klive's own code, written from the research pack (`dev/research/commodore/C64_SYSTEM.md` §3, cited as
 * C64 §n) and, for the cycle timing of the timers, the interrupt control register and the serial shift
 * register, from facts read in VICE's CIA core (GPL, read for facts only, COMMODORE_PLAN.md §0.1 D1; VICE
 * `src/core/ciatimer.h`, `ciatimer.c`, `ciacore.c`, svn-mirror main as of 2026-11-30, cited as "VICE").
 * Included into a machine's translation unit; no file-scope state, so a machine holds two.
 *
 * The model: the ports with their data direction registers; both timers as short pipelines of per-cycle
 * stages (start, count, force load, one-shot), timer B counting phi2 or timer A's underflows, the PB6/PB7
 * timer outputs; the interrupt control register as a delay line (acknowledge, bit 7, /IRQ, the recent ICR
 * reads), with the old 6526's and the new 6526A's timing and the old chip's timer B bug; the serial shift
 * register's output mode as a delay line clocked by timer A's underflows; the time-of-day clock. Not yet: the
 * shift register's input mode (nothing on a C64 makes CNT edges).
 *
 * The bus contract: the machine sets `paIn`/`pbIn` (the levels external devices put on the pins) before
 * a register read, calls `cia6526Read`/`cia6526Write` for the CPU's access, then `cia6526Tick` once per
 * phi2 cycle. `irq` is the /IRQ (CIA1) or /NMI (CIA2) output, 1 = asserted.
 *
 * The clock: `clk` is the cycle the CPU's access belongs to. A tick finishes that cycle (the shift register's
 * events, the interrupt delay line unless an ICR access already ran it) and then steps the timers into the
 * next one, so the timers' events of a cycle are seen by its CPU access (VICE brings the timers up to the
 * access's clock first).
 */
#include <stdint.h>

#define CIA_ICR_TA 0x01
#define CIA_ICR_TB 0x02
#define CIA_ICR_ALARM 0x04
#define CIA_ICR_SDR 0x08
#define CIA_ICR_FLAG 0x10
#define CIA_ICR_SET 0x80
#define CIA_ICR_TBBUG 0x100 /* internal: timer B's flag is lost to the next read (the old 6526's timer B bug) */

#define CIA_CR_START 0x01
#define CIA_CR_PBON 0x02
#define CIA_CR_TOGGLE 0x04
#define CIA_CR_ONESHOT 0x08
#define CIA_CR_LOAD 0x10
#define CIA_CR_INMODE 0x20
#define CIA_CRA_SPOUT 0x40
#define CIA_CRA_TOD50 0x80
#define CIA_CRB_COUNTS_TA 0x40
#define CIA_CRB_ALARM 0x80

/*
 * A timer's stages (VICE ciatimer.h): the control register's start, one-shot and force-load bits and the
 * count source (phi2), and the pipelines they feed one cycle at a time: start -> count2 -> count3 (a cycle
 * with count3 decrements the counter in the next step), force load -> load1 -> load, one-shot -> oneshot0
 * -> oneshot1. `step` is a single count pulse (timer B counting timer A's underflows), `out` the underflow
 * cycle. A load (forced, or the underflow's reload) puts the latch in the counter and cancels that cycle's
 * count; an underflow in one-shot mode clears start and count2.
 */
#define CIA_T_START 0x0001
#define CIA_T_COUNT2 0x0002
#define CIA_T_STEP 0x0004
#define CIA_T_ONESHOT 0x0008
#define CIA_T_FLOAD 0x0010
#define CIA_T_PHI2 0x0020
#define CIA_T_COUNT3 0x0040
#define CIA_T_LOAD1 0x0080
#define CIA_T_ONESHOT0 0x0100
#define CIA_T_LOAD 0x0200
#define CIA_T_OUT 0x0400
#define CIA_T_ONESHOT1 0x0800

/*
 * The interrupt delay line (VICE ciacore.c, `ifr_delay`): bit groups that move one place left a cycle.
 * ACK: flags an ICR read acknowledged are cleared (ACK0); SET: ICR bit 7 is set (SET0); RAISE: /IRQ is
 * asserted (RAISE0); READ: how many cycles ago the ICR was read.
 */
#define CIA_D_ACK1 0x0001u
#define CIA_D_ACK0 0x0002u
#define CIA_D_ACK_1 0x0004u
#define CIA_D_ACK_2 0x0008u
#define CIA_D_SET1 0x0010u
#define CIA_D_SET0 0x0020u
#define CIA_D_SET_1 0x0040u
#define CIA_D_RAISE1 0x0100u
#define CIA_D_RAISE0 0x0200u
#define CIA_D_RAISE_1 0x0400u
#define CIA_D_READ0 0x1000u
#define CIA_D_READ1 0x2000u
#define CIA_D_READ2 0x4000u
#define CIA_D_CLEAR (CIA_D_ACK_2 | CIA_D_SET_1 | CIA_D_RAISE_1 | CIA_D_READ2)

/*
 * The shift register's delay line (VICE ciacore.c, `sdr_delay`), one place left a cycle while it is active:
 * a CNT toggle (or a suppressed one, when timer A underflows too fast to see), the SDR flag, the history of
 * the CNT output, and the SDR's move into the shifter.
 */
#define CIA_S_TOGGLE2 0x00000001u
#define CIA_S_TOGGLE1 0x00000002u
#define CIA_S_TOGGLE0 0x00000004u
#define CIA_S_TOGGLE_1 0x00000008u
#define CIA_S_NOGGLE2 0x00000010u
#define CIA_S_NOGGLE1 0x00000020u
#define CIA_S_NOGGLE0 0x00000040u
#define CIA_S_NOGGLE_1 0x00000080u
#define CIA_S_IRQ3 0x00000100u
#define CIA_S_IRQ2 0x00000200u
#define CIA_S_IRQ1 0x00000400u
#define CIA_S_IRQ0 0x00000800u
#define CIA_S_CNT0 0x00001000u
#define CIA_S_CNT1 0x00002000u
#define CIA_S_CNT2 0x00004000u
#define CIA_S_CNT3 0x00008000u
#define CIA_S_SET3 0x00010000u
#define CIA_S_SET2 0x00020000u
#define CIA_S_SET1 0x00040000u
#define CIA_S_SET0 0x00080000u
#define CIA_S_LEFTMOST 0x00100000u
#define CIA_S_CLEAR (CIA_S_NOGGLE2 | CIA_S_IRQ3 | CIA_S_CNT0 | CIA_S_SET3 | CIA_S_LEFTMOST)
#define CIA_S_TOGGLES (CIA_S_TOGGLE2 | CIA_S_TOGGLE1 | CIA_S_TOGGLE0 | CIA_S_TOGGLE_1)
#define CIA_S_NOGGLES (CIA_S_NOGGLE2 | CIA_S_NOGGLE1 | CIA_S_NOGGLE0 | CIA_S_NOGGLE_1)
#define CIA_S_IRQS (CIA_S_IRQ3 | CIA_S_IRQ2 | CIA_S_IRQ1 | CIA_S_IRQ0)
#define CIA_S_SETS (CIA_S_SET3 | CIA_S_SET2 | CIA_S_SET1 | CIA_S_SET0)
#define CIA_S_ACTIVE (CIA_S_TOGGLES | CIA_S_NOGGLES | CIA_S_IRQS | CIA_S_SETS)
#define CIA_S_CNTS (CIA_S_CNT0 | CIA_S_CNT1 | CIA_S_CNT2 | CIA_S_CNT3)

/* One timer: A counts phi2 (or CNT); B counts phi2, CNT or A's underflows */
typedef struct CiaTimer {
  uint16_t counter, latch;
  uint16_t stages; /* CIA_T_* */
  uint8_t cr;      /* the control register as written, without the force-load strobe */
  uint8_t toggle;  /* the PB6/PB7 toggle output: set by a start, flipped by each underflow */
} CiaTimer;

typedef struct Cia6526 {
  /* --- Ports (C64 §3.1) */
  uint8_t pra, prb, ddra, ddrb;
  uint8_t paIn, pbIn; /* external pin levels, 1 = high; the machine sets them before a read */

  /* --- Timers */
  CiaTimer a, b;

  /* --- Interrupts (C64 §3.2) */
  uint16_t icr;      /* the flags, bit 7 (CIA_ICR_SET) and CIA_ICR_TBBUG */
  uint8_t mask;      /* the enabled sources */
  uint8_t irq;       /* the output, 1 = asserted */
  uint8_t irqRose;   /* the output rose in this cycle (an edge-triggered NMI latches it even if a read drops it) */
  uint8_t newFlags;  /* flags raised since the delay line last ran */
  uint8_t ackFlags;  /* flags a 6526A read acknowledged, cleared at CIA_D_ACK0 */
  uint16_t delay;    /* CIA_D_* */
  uint32_t clk;      /* the cycle of the CPU's access */
  uint32_t lineClk;  /* the next cycle the delay line runs for */
  uint32_t readClk;  /* the cycle of the last ICR read */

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

  /* --- The serial shift register (C64 §3.5), output mode (CRA bit 6) */
  uint8_t sdr;         /* the register the CPU writes */
  uint16_t shifter;    /* the bits being sent, the next one at bit 8 */
  uint8_t bits;        /* CNT edges left for the byte being sent (16 a byte, 17 when the next follows on) */
  uint8_t sdrValid;    /* a written byte waits for the shifter */
  uint8_t cntOut;      /* the CNT output level */
  uint8_t forceFinish; /* a switch to input mode caught a byte that a switch back finishes with its flag */
  uint8_t sdrActive;   /* the delay line runs in this cycle's tick */
  uint32_t sdrDelay;   /* CIA_S_* */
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
  c->cntOut = 1;
  c->sdrDelay = CIA_S_CNTS; /* CNT has been high (VICE's reset) */
  c->readClk = 0xFFFFFFF0u;
  c->tod[3] = 0x01;   /* 1:00:00.0 AM after reset (C64 §3.4) */
  c->todStopped = 1;  /* and not running until tenths is written (CIA/tod's powerup) */
}

/* The port levels: an output bit drives its latch, an input bit floats high (the pull-ups), and an
   external device can pull either low */
static inline uint8_t cia6526PortA(const Cia6526 *c) { return (uint8_t)((c->pra | (uint8_t)~c->ddra) & c->paIn); }
/* Port B with the timers' outputs: CRA bit 1 puts timer A's on PB6, CRB bit 1 timer B's on PB7, whatever the
   DDR says; bit 2 picks the toggle (1) or the pulse, high in the underflow cycle (VICE; ciavarious/cia10-13) */
static inline uint8_t ciaTimerOutput(const CiaTimer *t) {
  return (t->cr & CIA_CR_TOGGLE) ? t->toggle : (uint8_t)((t->stages & CIA_T_OUT) != 0);
}
static inline uint8_t cia6526DrivenB(const Cia6526 *c) {
  uint8_t v = (uint8_t)(c->prb | (uint8_t)~c->ddrb);
  if (c->a.cr & CIA_CR_PBON) v = (uint8_t)((v & ~0x40) | (ciaTimerOutput(&c->a) ? 0x40 : 0));
  if (c->b.cr & CIA_CR_PBON) v = (uint8_t)((v & ~0x80) | (ciaTimerOutput(&c->b) ? 0x80 : 0));
  return v;
}
static inline uint8_t cia6526PortB(const Cia6526 *c) { return (uint8_t)(cia6526DrivenB(c) & c->pbIn); }
/* What the chip drives, before external devices (the C64 reads its keyboard from this) */
static inline uint8_t cia6526DrivenA(const Cia6526 *c) { return (uint8_t)(c->pra | (uint8_t)~c->ddra); }

/* ------------------------------------------------------------------------------------------------
 * Interrupts
 * ---------------------------------------------------------------------------------------------- */

/* A source's flag: the ICR shows it at once; the delay line decides when bit 7 and /IRQ follow */
static inline void cia6526Raise(Cia6526 *c, uint8_t flag) {
  c->icr |= flag;
  c->newFlags |= flag;
  c->ackFlags &= (uint8_t)~flag;
}

/*
 * One cycle of the interrupt delay line (VICE `cia_run_ifr_cycle`). A flag raised and enabled reaches bit 7
 * and /IRQ one cycle later on the old 6526; the 6526A gets there in the same cycle, unless the ICR was read
 * in the cycle before (then one cycle later too). An acknowledge clears the flags a read took (the old chip
 * clears them at the read itself, and bit 7 here).
 */
static inline void ciaIfrCycle(Cia6526 *c) {
  uint16_t d = c->delay;
  if (d & CIA_D_ACK0) {
    c->icr &= (uint16_t)~c->ackFlags;
    if (!c->newModel) c->icr &= (uint16_t)~CIA_ICR_SET;
    c->ackFlags = 0;
  }
  if (c->newFlags & c->mask & 0x1F) {
    if (!c->newModel || c->readClk + 1u == c->lineClk) d |= CIA_D_RAISE1 | CIA_D_SET1;
    else d |= CIA_D_RAISE0 | CIA_D_SET0;
  }
  if (d & CIA_D_SET0) c->icr |= CIA_ICR_SET;
  if (d & CIA_D_RAISE0) {
    if (!c->irq) c->irqRose = 1;
    c->irq = 1;
  }
  c->newFlags = 0;
  d = (uint16_t)(d << 1);
  d &= (uint16_t)~CIA_D_CLEAR;
  c->delay = d;
  c->lineClk++;
}

/* The delay line up to the current cycle, this one included */
static inline void ciaIfrCurrent(Cia6526 *c) {
  while (c->lineClk <= c->clk) ciaIfrCycle(c);
}

/* ------------------------------------------------------------------------------------------------
 * Timers
 * ---------------------------------------------------------------------------------------------- */

/* The stages a cycle later (VICE's `ciat_table`) */
static inline uint16_t ciaTimerNext(uint16_t s) {
  uint16_t n = (uint16_t)(s & (CIA_T_START | CIA_T_ONESHOT | CIA_T_PHI2));
  if ((s & CIA_T_START) && (s & CIA_T_PHI2)) n |= CIA_T_COUNT2;
  if ((s & CIA_T_COUNT2) || ((s & CIA_T_STEP) && (s & CIA_T_START))) n |= CIA_T_COUNT3;
  if (s & CIA_T_FLOAD) n |= CIA_T_LOAD1;
  if (s & CIA_T_LOAD1) n |= CIA_T_LOAD;
  if (s & CIA_T_ONESHOT) n |= CIA_T_ONESHOT0;
  if (s & CIA_T_ONESHOT0) n |= CIA_T_ONESHOT1;
  return n;
}

/* One cycle of a timer (VICE `ciat_update`): 1 on an underflow */
static inline uint8_t ciaTimerStep(CiaTimer *t) {
  if (t->counter && (t->stages & CIA_T_COUNT3)) t->counter--;
  uint16_t s = ciaTimerNext(t->stages);
  uint8_t underflow = 0;
  if (t->counter == 0 && (s & CIA_T_COUNT3)) {
    s |= CIA_T_LOAD | CIA_T_OUT;
    underflow = 1;
  }
  if (s & CIA_T_LOAD) {
    t->counter = t->latch;
    s &= (uint16_t)~CIA_T_COUNT3;
  }
  if ((s & CIA_T_OUT) && (s & (CIA_T_ONESHOT1 | CIA_T_ONESHOT0))) s &= (uint16_t)~(CIA_T_START | CIA_T_COUNT2);
  t->stages = s;
  if (underflow) t->toggle ^= 1;
  return underflow;
}

/*
 * The speed work's fast paths (the C64 core README, "Speed"): each skips a step that provably changes nothing.
 * CIA_FAST=0 builds the reference the differential test (`test/c64-hw/fast-paths.test.ts`) compares against.
 */
#ifndef CIA_FAST
#define CIA_FAST 1
#endif

/* A stopped timer at rest: only the phi2 source and settled one-shot bits, so `ciaTimerStep` maps the stages to
   themselves, moves no counter and cannot load or underflow */
static inline int ciaTimerIdle(const CiaTimer *t) {
  const uint16_t rest = (uint16_t)(t->stages & (uint16_t)~CIA_T_PHI2);
  return rest == 0 || rest == (CIA_T_ONESHOT | CIA_T_ONESHOT0 | CIA_T_ONESHOT1);
}

/* A timer that only counts this cycle: started on phi2 with its stages settled (the one-shot's too), so `ciaTimerStep`
   maps them to themselves, and more than one count left, so it cannot underflow */
static inline int ciaTimerCounting(const CiaTimer *t) {
  const uint16_t run = CIA_T_START | CIA_T_PHI2 | CIA_T_COUNT2 | CIA_T_COUNT3;
  return t->counter > 1u && (t->stages == run || t->stages == (run | CIA_T_ONESHOT | CIA_T_ONESHOT0 | CIA_T_ONESHOT1));
}

/* One cycle of a timer, by the fast paths where they apply */
static inline __attribute__((always_inline)) uint8_t ciaTimerTick(CiaTimer *t) {
#if CIA_FAST
  if (ciaTimerCounting(t)) {
    t->counter--;
    return 0;
  }
  if (ciaTimerIdle(t)) return 0;
#endif
  return ciaTimerStep(t);
}

/* A control register write (VICE `ciat_set_ctrl`): start, one-shot, force load and the phi2 source */
static inline void ciaTimerControl(CiaTimer *t, uint8_t v, uint8_t phi2) {
  t->stages &= (uint16_t)~(CIA_T_START | CIA_T_ONESHOT | CIA_T_FLOAD | CIA_T_PHI2);
  t->stages |= (uint16_t)(v & (CIA_T_START | CIA_T_ONESHOT | CIA_T_FLOAD));
  if (phi2) t->stages |= CIA_T_PHI2;
}

/* A latch write: the low byte reaches a counter being loaded, the high byte a stopped one too (VICE) */
static inline void ciaTimerLatchLow(CiaTimer *t, uint8_t v) {
  t->latch = (uint16_t)((t->latch & 0xFF00) | v);
  if (t->stages & CIA_T_LOAD) t->counter = (uint16_t)((t->counter & 0xFF00) | v);
}
static inline void ciaTimerLatchHigh(CiaTimer *t, uint8_t v) {
  t->latch = (uint16_t)((t->latch & 0x00FF) | (v << 8));
  if ((t->stages & CIA_T_LOAD) || !(t->stages & CIA_T_START)) t->counter = t->latch;
}

/* The control register as read: start shows whether the timer runs (a one-shot underflow stops it) */
static inline uint8_t ciaTimerReadCr(const CiaTimer *t) {
  return (uint8_t)((t->cr & ~CIA_CR_START) | ((t->stages & CIA_T_START) ? CIA_CR_START : 0));
}

/* ------------------------------------------------------------------------------------------------
 * The serial shift register
 * ---------------------------------------------------------------------------------------------- */

static inline void ciaSdrSchedule(Cia6526 *c, uint32_t events) {
  c->sdrDelay |= events;
  c->sdrActive = 1;
}

/*
 * One cycle of the shift register's delay line (VICE `ciacore_intsdr`): a byte written to the SDR moves into
 * the shifter, or waits for it; every second CNT edge after a timer A underflow sends a bit, and the 16th
 * edge raises the SDR flag two cycles later, with a waiting byte following on
 */
static inline void ciaSdrCycle(Cia6526 *c) {
  uint32_t feed = 0;
  if (c->sdrDelay & CIA_S_SET0) {
    if (c->bits == 0) {
      c->bits = 16;
      c->shifter = (uint16_t)(c->sdr << 1);
    } else if (c->bits == 1) {
      c->shifter |= c->sdr;
      c->bits = 17;
    } else {
      c->sdrValid = 1;
    }
  }
  if (c->sdrDelay & CIA_S_TOGGLE0) {
    if (c->bits && (--c->bits & 1)) {
      c->cntOut = 0;
      if (c->bits == 1) {
        feed |= CIA_S_IRQ2;
        if (c->sdrValid) {
          c->shifter |= c->sdr;
          c->sdrValid = 0;
          c->bits = 17;
        }
      }
    } else {
      c->shifter = (uint16_t)(c->shifter << 1);
      c->cntOut = 1;
    }
  }
  if (c->sdrDelay & CIA_S_IRQ0) cia6526Raise(c, CIA_ICR_SDR);
  c->sdrDelay |= feed;
  c->sdrDelay <<= 1;
  c->sdrDelay &= ~CIA_S_CLEAR;
  if (c->cntOut) c->sdrDelay |= CIA_S_CNT0;
  uint8_t active = (uint8_t)((c->sdrDelay & CIA_S_ACTIVE) != 0);
  if (!active) {
    const uint32_t cnt = c->sdrDelay & CIA_S_CNTS;
    if (cnt != 0 && cnt != CIA_S_CNTS) active = 1;
  }
  c->sdrActive = active;
}

/* A timer A underflow in output mode: the CNT edge about 1.5 cycles later, or none if they come too fast */
static inline void ciaSdrUnderflow(Cia6526 *c) {
  if (!(c->a.cr & CIA_CRA_SPOUT) || !(c->bits || c->sdrValid)) return;
  ciaSdrSchedule(c, (c->sdrDelay & (CIA_S_TOGGLE0 | CIA_S_NOGGLE0)) ? CIA_S_NOGGLE1 : CIA_S_TOGGLE1);
}

/* A switch of the shift register's direction (VICE `strange_extra_sdr_flags`) */
static inline void ciaSdrDirection(Cia6526 *c, uint8_t v) {
  if ((c->bits > 1 && c->bits < 15) || (c->bits == 15 && !(c->sdrDelay & CIA_S_CNT2))) ciaSdrSchedule(c, CIA_S_IRQ2);
  if (!(v & CIA_CRA_SPOUT)) {
    const uint32_t wanted = CIA_S_CNT1 | CIA_S_CNT2;
    uint8_t finish = (uint8_t)((c->sdrDelay & wanted) != wanted);
    if (!finish && c->bits != 2 && !(c->sdrDelay & CIA_S_TOGGLE2) && !(c->sdrDelay & CIA_S_TOGGLE1) &&
        (c->sdrDelay & CIA_S_TOGGLE0)) {
      finish = 1;
    }
    c->forceFinish = finish;
  } else {
    if (!c->cntOut && c->bits != 0) c->shifter = (uint16_t)(c->shifter << 1);
    if (c->forceFinish) {
      ciaSdrSchedule(c, CIA_S_IRQ2);
      c->forceFinish = 0;
    }
  }
  c->bits = 0;
  c->sdrValid = 0;
  c->sdrDelay &= ~(CIA_S_TOGGLES | CIA_S_NOGGLES);
  c->cntOut = 1;
}

/* ------------------------------------------------------------------------------------------------
 * Time of day
 * ---------------------------------------------------------------------------------------------- */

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

/* ------------------------------------------------------------------------------------------------
 * The cycle
 * ---------------------------------------------------------------------------------------------- */

/*
 * One phi2 cycle, after the CPU's access: the shift register's and the interrupt delay line's events of this
 * cycle, then the timers step into the next cycle and raise their flags there. Timer A's underflow clocks the
 * shift register and, counting it, timer B's single step (VICE `ciacore_intta`); timer B's underflow in the
 * cycle after an ICR read marks the old 6526's timer B bug (VICE `cia_do_update_tb`).
 */
static inline void cia6526Tick(Cia6526 *c) {
  if (c->sdrActive) ciaSdrCycle(c);
  /* --- With nothing in the delay line and no new flag, a delay-line cycle only moves its clock */
  if (CIA_FAST && !c->delay && !c->newFlags) {
    if (c->lineClk <= c->clk) c->lineClk = c->clk + 1u;
  } else {
    ciaIfrCurrent(c);
  }
  c->clk++;
  const uint8_t ta = ciaTimerTick(&c->a);
  const uint8_t tb = ciaTimerTick(&c->b);
  if (ta) {
    cia6526Raise(c, CIA_ICR_TA);
    ciaSdrUnderflow(c);
    if ((c->b.cr & (CIA_CRB_COUNTS_TA | CIA_CR_START)) == (CIA_CRB_COUNTS_TA | CIA_CR_START) &&
        (c->b.stages & CIA_T_START)) {
      c->b.stages |= CIA_T_STEP;
    }
  }
  if (tb) {
    cia6526Raise(c, CIA_ICR_TB);
    if (!c->newModel && c->readClk + 1u == c->clk) c->icr |= CIA_ICR_TBBUG;
    else c->icr &= (uint16_t)~CIA_ICR_TBBUG;
  }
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
      /* The ICR read (VICE `cia_read_`, CIA_ICR): the flags and bit 7 as they are after this cycle's delay
         line; the old chip clears the flags at once and cancels a /IRQ about to rise, the 6526A acknowledges
         them for the next cycle and shows bit 7 for a /IRQ rising now; a flag the timer B bug marked is gone */
      ciaIfrCurrent(c);
      c->readClk = c->clk;
      if (c->icr & CIA_ICR_TBBUG) c->icr &= (uint16_t)~(CIA_ICR_TBBUG | CIA_ICR_TB);
      uint8_t v;
      if (c->newModel) {
        if ((c->delay & CIA_D_RAISE0) && (c->icr & 0x1F)) c->icr |= CIA_ICR_SET;
        if (c->icr & 0x9F) c->ackFlags |= (uint8_t)((c->icr & 0x9F) | 0x80);
        c->delay |= CIA_D_ACK1;
        c->delay &= (uint16_t)~(CIA_D_RAISE0 | CIA_D_SET0);
        v = (uint8_t)c->icr;
      } else {
        c->delay |= CIA_D_ACK1;
        c->delay &= (uint16_t)~CIA_D_RAISE0;
        v = (uint8_t)c->icr;
        c->icr &= CIA_ICR_SET;
        c->newFlags = 0;
      }
      c->delay |= CIA_D_READ0;
      c->irq = 0;
      return v;
    }
    case 0xE: return ciaTimerReadCr(&c->a);
    default: return ciaTimerReadCr(&c->b);
  }
}

static void cia6526Write(Cia6526 *c, uint8_t reg, uint8_t v) {
  switch (reg & 0x0F) {
    case 0x0: c->pra = v; break;
    case 0x1: c->prb = v; break;
    case 0x2: c->ddra = v; break;
    case 0x3: c->ddrb = v; break;
    case 0x4: ciaTimerLatchLow(&c->a, v); break;
    case 0x5: ciaTimerLatchHigh(&c->a, v); break;
    case 0x6: ciaTimerLatchLow(&c->b, v); break;
    case 0x7: ciaTimerLatchHigh(&c->b, v); break;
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
      /* In output mode the byte reaches the shifter two cycles on (VICE) */
      if (c->a.cr & CIA_CRA_SPOUT) ciaSdrSchedule(c, CIA_S_SET1);
      c->sdr = v;
      break;
    case 0xD: {
      /* The mask write (VICE `ciacore_store_internal`, CIA_ICR): an enabled flag already up raises bit 7 and
         /IRQ, now on the 6526A (unless the ICR was read a cycle ago) and a cycle later on the old chip; a
         /IRQ on its way is never cancelled, except on the old chip just after an acknowledge */
      ciaIfrCurrent(c);
      if (v & 0x80) c->mask |= (uint8_t)(v & 0x7F);
      else c->mask &= (uint8_t)~(v & 0x7F);
      if (c->icr & c->mask & 0x7F) {
        if (!c->irq) {
          if (c->newModel) {
            if (!(c->delay & CIA_D_READ1)) c->delay |= CIA_D_RAISE0 | CIA_D_SET0;
          } else {
            c->delay |= CIA_D_RAISE1 | CIA_D_SET1;
          }
        }
      } else if (!c->newModel && (c->delay & CIA_D_ACK_1)) {
        c->delay &= (uint16_t)~(CIA_D_RAISE0 | CIA_D_SET0);
      }
      break;
    }
    case 0xE:
      if ((v & CIA_CR_START) && !(c->a.cr & CIA_CR_START)) c->a.toggle = 1;
      if ((v ^ c->a.cr) & CIA_CRA_SPOUT) ciaSdrDirection(c, v);
      ciaTimerControl(&c->a, v, (uint8_t)!(v & CIA_CR_INMODE));
      c->a.cr = (uint8_t)(v & ~CIA_CR_LOAD);
      break;
    default:
      if ((v & CIA_CR_START) && !(c->b.cr & CIA_CR_START)) c->b.toggle = 1;
      /* CRB bits 5-6: phi2, CNT (never on a C64), timer A's underflows (single steps), both */
      ciaTimerControl(&c->b, v, (uint8_t)!(v & (CIA_CR_INMODE | CIA_CRB_COUNTS_TA)));
      c->b.cr = (uint8_t)(v & ~CIA_CR_LOAD);
      break;
  }
}
