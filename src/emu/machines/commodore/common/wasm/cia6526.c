/*
 * The MOS 6526 CIA (`dev/plans/commodore/C64.md` §5), shared by the C64 and the C128.
 *
 * Klive's own code, written from the research pack (`dev/research/commodore/C64_SYSTEM.md` §3, cited as
 * C64 §n). Included into a machine's translation unit; no file-scope state, so a machine holds two.
 *
 * Phase 3's model (the C64 skeleton): the ports with their data direction registers, both timers with
 * every count source a C64 without a user-port device can see, one-shot and continuous modes, force
 * load, the interrupt control register, and the time-of-day clock. Not yet modelled (Phase 5, C64.md §5):
 * the cycle-exact start/stop/load pipeline (a start counts from the second cycle after the write), the
 * old/new interrupt delay, the timer B bug, PB6/PB7 timer outputs, and the serial shift register.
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

/* The cycles between the write that starts a timer and its first count (Phase 5 makes it exact) */
#define CIA_START_DELAY 2u

typedef struct Cia6526 {
  /* --- Ports (C64 §3.1) */
  uint8_t pra, prb, ddra, ddrb;
  uint8_t paIn, pbIn; /* external pin levels, 1 = high; the machine sets them before a read */

  /* --- Timers */
  uint16_t ta, tb;
  uint16_t taLatch, tbLatch;
  uint8_t cra, crb;
  uint8_t taDelay, tbDelay; /* cycles until a started timer counts */
  uint8_t taUnderflowed;    /* timer A underflowed in the last tick (timer B's count source) */
  uint8_t taReloaded, tbReloaded; /* the counter reached 0 and shows the latch: the next count is the underflow */

  /* --- Interrupts (C64 §3.2) */
  uint8_t icr;  /* the flags */
  uint8_t mask; /* the enabled sources */
  uint8_t irq;  /* the output, 1 = asserted */
  uint8_t irqDelay; /* the old 6526 asserts /IRQ and ICR bit 7 one cycle after the flag (C64 §3.3) */

  /* --- The model (C64 §3.3): 0 = the old 6526, 1 = the new 6526A; kept over a reset */
  uint8_t newModel;

  /* --- Time of day (C64 §3.4): BCD tenths, seconds, minutes, hours (bit 7 = PM) */
  uint8_t tod[4];
  uint8_t alarm[4];
  uint8_t todLatch[4];
  uint8_t todLatched; /* reading hours froze the read-out until tenths is read */
  uint8_t todStopped; /* writing hours stopped the clock until tenths is written */
  uint8_t todTicks;   /* power-line ticks towards the next tenth */

  /* --- The serial shift register (C64 §3.5), output mode (CRA bit 6): a written byte waits in the SDR
         until a timer A underflow loads it; each later underflow toggles CNT and every second one shifts a
         bit out, so 16 underflows send a byte and raise the SDR flag; a byte waiting then follows on. Input
         mode shifts on CNT edges, which nothing makes on a C64. */
  uint8_t sdr;
  uint8_t sdrPending;  /* a byte written to the SDR waits for the shift register */
  uint8_t shiftEdges;  /* CNT edges still to make for the byte being sent */
} Cia6526;

static void cia6526Reset(Cia6526 *c) {
  const uint8_t newModel = c->newModel;
  uint8_t *bytes = (uint8_t *)c;
  for (unsigned i = 0; i < sizeof(Cia6526); i++) bytes[i] = 0;
  c->newModel = newModel;
  c->paIn = 0xFF;
  c->pbIn = 0xFF;
  c->ta = 0xFFFF;
  c->tb = 0xFFFF;
  c->taLatch = 0xFFFF;
  c->tbLatch = 0xFFFF;
  c->tod[3] = 0x01; /* 1:00:00.0 AM after reset (C64 §3.4) */
}

/* The port levels: an output bit drives its latch, an input bit floats high (the pull-ups), and an
   external device can pull either low */
static inline uint8_t cia6526PortA(const Cia6526 *c) { return (uint8_t)((c->pra | (uint8_t)~c->ddra) & c->paIn); }
static inline uint8_t cia6526PortB(const Cia6526 *c) { return (uint8_t)((c->prb | (uint8_t)~c->ddrb) & c->pbIn); }
/* What the chip drives, before external devices (the C64 reads its keyboard from this) */
static inline uint8_t cia6526DrivenA(const Cia6526 *c) { return (uint8_t)(c->pra | (uint8_t)~c->ddra); }
static inline uint8_t cia6526DrivenB(const Cia6526 *c) { return (uint8_t)(c->prb | (uint8_t)~c->ddrb); }

/*
 * A source's flag: the ICR shows it at once; the new 6526A asserts /IRQ (and ICR bit 7) in the same cycle,
 * the old 6526 in the next (C64 §3.3; the testprogs' timerbasics read $01 in that cycle)
 */
static inline void cia6526Raise(Cia6526 *c, uint8_t flag) {
  c->icr |= flag;
  if (!(c->icr & c->mask)) return;
  if (c->newModel) c->irq = 1;
  else c->irqDelay = 1;
}

static inline uint8_t ciaBcdInc(uint8_t v) {
  v++;
  if ((v & 0x0F) > 9) v = (uint8_t)((v & 0xF0) + 0x10);
  return v;
}

/* One power-line tick (50 or 60 Hz, the machine's mains frequency) for the time-of-day clock */
static void cia6526TodTick(Cia6526 *c) {
  if (c->todStopped) return;
  const uint8_t divider = (c->cra & CIA_CRA_TOD50) ? 5u : 6u;
  if (++c->todTicks < divider) return;
  c->todTicks = 0;
  c->tod[0] = (uint8_t)((c->tod[0] + 1) & 0x0F);
  if (c->tod[0] > 9) {
    c->tod[0] = 0;
    c->tod[1] = ciaBcdInc(c->tod[1]);
    if (c->tod[1] >= 0x60) {
      c->tod[1] = 0;
      c->tod[2] = ciaBcdInc(c->tod[2]);
      if (c->tod[2] >= 0x60) {
        c->tod[2] = 0;
        uint8_t pm = c->tod[3] & 0x80;
        uint8_t hour = (uint8_t)(c->tod[3] & 0x1F);
        if (hour == 0x11) pm ^= 0x80; /* 11 -> 12 flips AM/PM */
        hour = hour == 0x12 ? 0x01 : ciaBcdInc(hour);
        c->tod[3] = (uint8_t)(pm | hour);
      }
    }
  }
  if (c->tod[0] == c->alarm[0] && c->tod[1] == c->alarm[1] && c->tod[2] == c->alarm[2] && c->tod[3] == c->alarm[3]) {
    cia6526Raise(c, CIA_ICR_ALARM);
  }
}

/* A timer A underflow in output mode: a CNT edge for the byte being sent, or the load of a waiting byte */
static inline void cia6526ShiftOut(Cia6526 *c) {
  if (c->shiftEdges) {
    if (--c->shiftEdges == 0) cia6526Raise(c, CIA_ICR_SDR);
    return;
  }
  if (c->sdrPending) {
    c->sdrPending = 0;
    c->shiftEdges = 16;
  }
}

/* One phi2 cycle: the timers count */
static inline void cia6526Tick(Cia6526 *c) {
  if (c->irqDelay) {
    c->irqDelay = 0;
    if (c->icr & c->mask) c->irq = 1;
  }
  c->taUnderflowed = 0;
  if (c->cra & CIA_CR_START) {
    if (c->taDelay) {
      c->taDelay--;
    } else if ((c->cra & 0x20) == 0) { /* counting phi2; CNT counting sees no edges on a C64 */
      /* Reaching 0 the counter shows the latch at once; the next count is the underflow, which keeps it
         (period latch + 1; the testprogs' timerbasics never read 0) */
      if (c->taReloaded) {
        c->taReloaded = 0;
        c->taUnderflowed = 1;
        if (c->cra & CIA_CR_ONESHOT) c->cra &= (uint8_t)~CIA_CR_START;
        cia6526Raise(c, CIA_ICR_TA);
        if (c->cra & 0x40) cia6526ShiftOut(c);
      } else if (c->ta <= 1) {
        c->ta = c->taLatch;
        c->taReloaded = 1;
      } else {
        c->ta--;
      }
    }
  }
  if (c->crb & CIA_CR_START) {
    if (c->tbDelay) {
      c->tbDelay--;
    } else {
      /* CRB bits 5-6: phi2, CNT (never on a C64), TA underflows, TA underflows while CNT is high (always) */
      const uint8_t source = (uint8_t)((c->crb >> 5) & 3u);
      const uint8_t count = source == 0 ? 1u : source == 1 ? 0u : c->taUnderflowed;
      if (count) {
        if (c->tb == 0) {
          c->tb = c->tbLatch;
          if (c->crb & CIA_CR_ONESHOT) c->crb &= (uint8_t)~CIA_CR_START;
          cia6526Raise(c, CIA_ICR_TB);
        } else {
          c->tb--;
        }
      }
    }
  }
}

static uint8_t cia6526Read(Cia6526 *c, uint8_t reg) {
  switch (reg & 0x0F) {
    case 0x0: return cia6526PortA(c);
    case 0x1: return cia6526PortB(c);
    case 0x2: return c->ddra;
    case 0x3: return c->ddrb;
    case 0x4: return (uint8_t)c->ta;
    case 0x5: return (uint8_t)(c->ta >> 8);
    case 0x6: return (uint8_t)c->tb;
    case 0x7: return (uint8_t)(c->tb >> 8);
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
      const uint8_t v = (uint8_t)(c->icr | (c->irq ? 0x80 : 0));
      c->icr = 0;
      c->irq = 0;
      c->irqDelay = 0;
      return v;
    }
    case 0xE: return (uint8_t)(c->cra & (uint8_t)~CIA_CR_LOAD);
    default: return (uint8_t)(c->crb & (uint8_t)~CIA_CR_LOAD);
  }
}

static void cia6526Write(Cia6526 *c, uint8_t reg, uint8_t v) {
  switch (reg & 0x0F) {
    case 0x0: c->pra = v; break;
    case 0x1: c->prb = v; break;
    case 0x2: c->ddra = v; break;
    case 0x3: c->ddrb = v; break;
    case 0x4: c->taLatch = (uint16_t)((c->taLatch & 0xFF00) | v); break;
    case 0x5:
      c->taLatch = (uint16_t)((c->taLatch & 0x00FF) | (v << 8));
      if (!(c->cra & CIA_CR_START)) c->ta = c->taLatch;
      break;
    case 0x6: c->tbLatch = (uint16_t)((c->tbLatch & 0xFF00) | v); break;
    case 0x7:
      c->tbLatch = (uint16_t)((c->tbLatch & 0x00FF) | (v << 8));
      if (!(c->crb & CIA_CR_START)) c->tb = c->tbLatch;
      break;
    case 0x8:
    case 0x9:
    case 0xA:
    case 0xB: {
      const int i = (reg & 0x0F) - 8;
      uint8_t value = i == 0 ? (uint8_t)(v & 0x0F) : i == 3 ? (uint8_t)(v & 0x9F) : (uint8_t)(v & 0x7F);
      if (c->crb & CIA_CRB_ALARM) {
        c->alarm[i] = value;
      } else {
        /* Writing hours stops the clock; writing tenths starts it again (C64 §3.4) */
        if (i == 3) c->todStopped = 1;
        if (i == 0) {
          c->todStopped = 0;
          c->todTicks = 0;
        }
        c->tod[i] = value;
      }
      break;
    }
    case 0xC:
      c->sdr = v;
      if (c->cra & 0x40) c->sdrPending = 1;
      break;
    case 0xD:
      if (v & 0x80) c->mask |= (uint8_t)(v & 0x1F);
      else c->mask &= (uint8_t)~(v & 0x1F);
      if (c->icr & c->mask) c->irq = 1;
      break;
    case 0xE:
      if ((v & CIA_CR_START) && !(c->cra & CIA_CR_START)) c->taDelay = CIA_START_DELAY;
      if (v & CIA_CR_LOAD) c->ta = c->taLatch;
      if ((v ^ c->cra) & 0x40) {
        /* A direction change abandons the byte being shifted */
        c->shiftEdges = 0;
        c->sdrPending = 0;
      }
      c->cra = (uint8_t)(v & (uint8_t)~CIA_CR_LOAD);
      break;
    default:
      if ((v & CIA_CR_START) && !(c->crb & CIA_CR_START)) c->tbDelay = CIA_START_DELAY;
      if (v & CIA_CR_LOAD) c->tb = c->tbLatch;
      c->crb = (uint8_t)(v & (uint8_t)~CIA_CR_LOAD);
      break;
  }
}
