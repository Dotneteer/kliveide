/*
 * The MOS 6522 VIA (`dev/plans/commodore/DRIVE_1541.md` §3; research `dev/research/commodore/DRIVE_1541.md` §2, cited
 * as DRIVE §2.n). Klive's own code, written from the data sheet's description as the research pack records it. The
 * 1541 has two (VIA1 the serial bus, VIA2 the disk), the VIC-20 two; each machine's translation unit includes this
 * file, as `cia6526.c` is included.
 *
 * Timing, in whole cycles: every cycle the CPU's access (if it addresses the VIA) comes first, then `via6522Tick`.
 * A timer starts counting in the cycle after its high byte is written and raises its flag on the step from 0 to
 * $FFFF, so a one-shot's flag reads set N + 2 cycles after the write (the data sheet's "N + 1.5 cycles", its half
 * cycle falling inside that read's cycle) and a free-running T1 repeats every N + 2 cycles: it reloads from the latch
 * in the cycle after the underflow (DRIVE §2.2). T1 reloads in one-shot mode too (the 6502.org analysis DRIVE §2.2
 * cites; VICE's `drive/viavarious/via1` reads $0000 from a one-shot cleared to $0000 on real 1541s), but a time-out
 * flags and toggles PB7 only while the timer is armed: a write of T1C-H arms it, a one-shot's time-out disarms it,
 * and a free-running timer stays armed. A timed-out one-shot switched to free-running therefore stays silent
 * (`via3a`, `via10` on real 1541s; step 6g). T2 reloads only where it clocks the shift
 * register, and there its low byte alone; a switch of its mode (ACR bit 5) acts a
 * cycle late, both ways (`via1`, `via9`). PB7 under T1 reads as the timer's output whatever DDRB bit 7 says (`via10`). The IRQ output follows a set flag `VIA_IRQ_DELAY`
 * cycles later. The constants DRIVE_1541.md R6 calls quirks are named below, so the VICE testprogs can settle them.
 *
 * Pins: the machine gives the external levels of port A and B (1 = released or high) and of CA1, CA2, CB1, CB2 as
 * inputs; a port pin reads low when either side drives it low. Outputs: the port pins as driven, CA2/CB2 in their
 * output modes, CB1 in the shift register's internal-clock modes, PB7 under T1, and the IRQ line.
 */

#define VIA_IRQ_DELAY 1u /* cycles from a set, enabled flag to the IRQ output (R6) */

/* IFR bits (DRIVE §2.1) */
#define VIA_IF_CA2 0x01u
#define VIA_IF_CA1 0x02u
#define VIA_IF_SR 0x04u
#define VIA_IF_CB2 0x08u
#define VIA_IF_CB1 0x10u
#define VIA_IF_T2 0x20u
#define VIA_IF_T1 0x40u

typedef struct Via6522 {
  /* --- Registers as written */
  uint8_t orb, ora, ddrb, ddra;
  uint8_t acr, pcr, ifr, ier, sr;
  /* --- Timers */
  uint16_t t1Counter, t1Latch;
  uint16_t t2Counter;
  uint8_t t2LatchLow;
  uint8_t t1Loaded, t2Loaded;   /* written this cycle: counting starts in the next */
  uint8_t t1Reload;             /* reload from the latch in this tick (the cycle after an underflow) */
  uint8_t t1Armed, t2Armed;     /* a flag is still due from the last write of the high byte */
  uint8_t pb7;                  /* T1's PB7 output (ACR bit 7) */
  uint8_t t2Pb6;                /* PB6 as T2 last saw it (pulse counting) */
  uint8_t t2Reload;             /* under the shift register: the low byte reloads at the next count, after its $FF */
  uint8_t t2Pulses;             /* ACR bit 5 as T2 counts by it: the last cycle's (a mode switch acts a cycle late) */
  /* --- Shift register */
  uint8_t srCount;              /* bits left in the current byte (0: stopped) */
  uint8_t srClock;              /* CB1 as the internal shift clock drives it */
  uint8_t srEdge;               /* T2 reloaded: its shift clock edge is due in this tick */
  uint8_t srWait;               /* the phi2 clock starts a cycle after the access that starts a byte */
  uint8_t cb2Out;               /* CB2 driven by the shift register (out modes) */
  /* --- Handshake lines: the inputs as last seen, the outputs */
  uint8_t ca1In, ca2In, cb1In, cb2In;
  uint8_t ca2Out, cb2HsOut;     /* CA2, CB2 in their handshake/pulse/manual output modes */
  uint8_t ca2Pulse, cb2Pulse;   /* a pulse-mode low lasts to the end of the next cycle */
  /* --- Input latching (ACR bits 0-1): the port value at the last active CA1/CB1 edge */
  uint8_t paLatch, pbLatch;
  /* --- External pin levels (1 = high) */
  uint8_t paIn, pbIn;
  /* --- IRQ: the flag summary and its delayed output */
  uint8_t irqPipe;
  uint8_t irq;
} Via6522;

static void via6522Reset(Via6522 *v) {
  /* --- Reset clears the registers but the timers' latches and counters and the shift register (DRIVE §2.5) */
  v->orb = v->ora = v->ddrb = v->ddra = 0;
  v->acr = v->pcr = v->ifr = v->ier = 0;
  v->t2Pulses = 0;
  v->t1Loaded = v->t2Loaded = v->t1Reload = v->t2Reload = 0;
  v->t1Armed = v->t2Armed = 0;
  v->pb7 = 1;
  v->srCount = 0;
  v->srClock = 1;
  v->srEdge = v->srWait = 0;
  v->cb2Out = 1;
  v->ca2Out = v->cb2HsOut = 1;
  v->ca2Pulse = v->cb2Pulse = 0;
  v->irqPipe = 0;
  v->irq = 0;
}

/* Power-on: also the latches and counters (the data sheet leaves them undefined; $FFFF as emulators set them) */
static void via6522PowerOn(Via6522 *v) {
  v->t1Counter = v->t1Latch = 0xFFFFu;
  v->t2Counter = 0xFFFFu;
  v->t2LatchLow = 0xFFu;
  v->sr = 0;
  v->paIn = v->pbIn = 0xFFu;
  v->ca1In = v->ca2In = v->cb1In = v->cb2In = 1;
  v->paLatch = v->pbLatch = 0xFFu;
  v->t2Pb6 = 1;
  v->t2Pulses = 0;
  via6522Reset(v);
}

/* --- Pins */

/* The port A pins: an output drives ORA, an input floats high; either side pulls low */
static inline uint8_t via6522PinsA(const Via6522 *v) { return (uint8_t)((v->ora | (uint8_t)~v->ddra) & v->paIn); }

/* The port B outputs as driven (PB7 under T1 in ACR modes 1x), an input floating high */
static inline uint8_t via6522DrivenB(const Via6522 *v) {
  uint8_t out = (uint8_t)(v->orb | (uint8_t)~v->ddrb);
  if (v->acr & 0x80u) out = (uint8_t)((out & 0x7Fu) | (v->pb7 ? 0x80u : 0));
  return out;
}

static inline uint8_t via6522PinsB(const Via6522 *v) { return (uint8_t)(via6522DrivenB(v) & v->pbIn); }

/* CA2 as an output: in the output modes (PCR bit 3 set), else released */
static inline uint8_t via6522Ca2(const Via6522 *v) { return (v->pcr & 0x08u) ? v->ca2Out : 1; }

/* CB2 as an output: the shift register's data in the shift-out modes, the handshake/manual modes, else released */
static inline uint8_t via6522Cb2(const Via6522 *v) {
  const uint8_t srMode = (uint8_t)((v->acr >> 2) & 7u);
  if (srMode >= 4) return v->cb2Out;
  return (v->pcr & 0x80u) ? v->cb2HsOut : 1;
}

/* CB1 as an output: the shift clock in the internal-clock shift modes, else released */
static inline uint8_t via6522Cb1(const Via6522 *v) {
  const uint8_t srMode = (uint8_t)((v->acr >> 2) & 7u);
  return (srMode != 0 && srMode != 3 && srMode != 7) ? v->srClock : 1;
}

/* --- Interrupts */

static inline uint8_t via6522IfrRead(const Via6522 *v) {
  return (uint8_t)(v->ifr | ((v->ifr & v->ier & 0x7Fu) ? 0x80u : 0));
}

/* --- Handshake inputs: an edge in the active direction (PCR) sets the flag and latches the port */

static inline uint8_t via6522Ca1Active(const Via6522 *v, uint8_t old, uint8_t now) {
  return (v->pcr & 0x01u) ? (!old && now) : (old && !now);
}

static inline void via6522SetCa1(Via6522 *v, uint8_t level) {
  level = (uint8_t)(level != 0);
  if (level != v->ca1In && via6522Ca1Active(v, v->ca1In, level)) {
    v->ifr |= VIA_IF_CA1;
    v->paLatch = via6522PinsA(v);
    /* --- Handshake output mode: CA2 goes back high on the active CA1 edge */
    if (((v->pcr >> 1) & 7u) == 4u) v->ca2Out = 1;
  }
  v->ca1In = level;
}

static inline void via6522SetCa2(Via6522 *v, uint8_t level) {
  level = (uint8_t)(level != 0);
  const uint8_t mode = (uint8_t)((v->pcr >> 1) & 7u);
  if (mode < 4 && level != v->ca2In) {
    /* --- Input modes 0/1: negative edge, 2/3: positive edge */
    const uint8_t positive = (uint8_t)(mode >= 2);
    if (positive ? (!v->ca2In && level) : (v->ca2In && !level)) v->ifr |= VIA_IF_CA2;
  }
  v->ca2In = level;
}

static void via6522ShiftEdge(Via6522 *v, uint8_t rising);

static inline void via6522SetCb1(Via6522 *v, uint8_t level) {
  level = (uint8_t)(level != 0);
  if (level != v->cb1In) {
    const uint8_t active = (v->pcr & 0x10u) ? (!v->cb1In && level) : (v->cb1In && !level);
    if (active) {
      v->ifr |= VIA_IF_CB1;
      v->pbLatch = via6522PinsB(v);
      if (((v->pcr >> 5) & 7u) == 4u) v->cb2HsOut = 1;
    }
    /* --- The shift register on an external clock (modes 3 and 7) */
    const uint8_t srMode = (uint8_t)((v->acr >> 2) & 7u);
    if (srMode == 3 || srMode == 7) via6522ShiftEdge(v, level);
  }
  v->cb1In = level;
}

static inline void via6522SetCb2(Via6522 *v, uint8_t level) {
  level = (uint8_t)(level != 0);
  const uint8_t mode = (uint8_t)((v->pcr >> 5) & 7u);
  if (mode < 4 && level != v->cb2In) {
    const uint8_t positive = (uint8_t)(mode >= 2);
    if (positive ? (!v->cb2In && level) : (v->cb2In && !level)) v->ifr |= VIA_IF_CB2;
  }
  v->cb2In = level;
}

/* The external levels of the ports (1 = high); PB6 also clocks T2 in pulse-counting mode, in the tick */
static inline void via6522SetPortA(Via6522 *v, uint8_t levels) { v->paIn = levels; }
static inline void via6522SetPortB(Via6522 *v, uint8_t levels) { v->pbIn = levels; }

/* --- Shift register (DRIVE §2.3): ACR bits 4-2; out modes shift MSB first onto CB2, in modes from CB2 into bit 0 */

static void via6522ShiftEdge(Via6522 *v, uint8_t rising) {
  const uint8_t mode = (uint8_t)((v->acr >> 2) & 7u);
  if (mode == 0 || (!v->srCount && mode != 4)) return;
  if (mode < 4) {
    /* --- Shift in on the clock's rising edge */
    if (!rising) return;
    v->sr = (uint8_t)((v->sr << 1) | (v->cb2In ? 1u : 0));
  } else {
    /* --- Shift out: the next bit appears on CB2 at the falling edge, is taken at the rising one */
    if (!rising) {
      v->cb2Out = (uint8_t)((v->sr >> 7) & 1u);
      v->sr = (uint8_t)((v->sr << 1) | v->cb2Out); /* the data recirculates */
      return;
    }
  }
  if (mode == 4) return; /* free-running at T2's rate: no count, no flag */
  if (--v->srCount == 0) v->ifr |= VIA_IF_SR;
}

/* An internal shift clock edge: CB1 driven, and the shift it makes */
static inline void via6522ShiftClock(Via6522 *v) {
  v->srClock ^= 1u;
  via6522ShiftEdge(v, v->srClock);
}

/* The shift register's modes that T2 clocks: in and out for 8 bits, and out without end */
static inline uint8_t via6522ShiftsByT2(const Via6522 *v) {
  const uint8_t mode = (uint8_t)((v->acr >> 2) & 7u);
  return (uint8_t)(mode == 1u || mode == 4u || mode == 5u);
}

/* An access to SR starts a byte, but leaves one in progress alone (`VIC20/via_sr`'s dumps of a real machine, which read SR
   every 7 cycles in every mode) */
static inline void via6522ShiftStart(Via6522 *v) {
  if (v->srCount) return;
  v->srCount = 8;
  v->srClock = 1;
  v->srWait = 1;
}

/* --- Register access */

static uint8_t via6522Read(Via6522 *v, uint8_t reg) {
  switch (reg & 0x0Fu) {
    case 0x0: {
      /* --- Port B: outputs read their register, inputs their pins (or the latch); a read clears CB1, CB2 */
      v->ifr &= (uint8_t)~VIA_IF_CB1;
      if (((v->pcr >> 5) & 7u) != 1u && ((v->pcr >> 5) & 7u) != 3u) v->ifr &= (uint8_t)~VIA_IF_CB2;
      const uint8_t pins = (v->acr & 0x02u) ? v->pbLatch : via6522PinsB(v);
      uint8_t out = v->orb, outputs = v->ddrb;
      if (v->acr & 0x80u) {
        /* --- PB7 under T1 reads the timer's output, an input or not (`via10`: $9F with DDRB = 0 on real 1541s) */
        out = (uint8_t)((out & 0x7Fu) | (v->pb7 ? 0x80u : 0));
        outputs |= 0x80u;
      }
      return (uint8_t)((out & outputs) | (pins & (uint8_t)~outputs));
    }
    case 0x1:
    case 0xF: {
      /* --- Port A: the pin levels for every bit (or the latch); register 1 also clears CA1/CA2 and runs the
         handshake, register F does neither */
      if ((reg & 0x0Fu) == 0x1) {
        v->ifr &= (uint8_t)~VIA_IF_CA1;
        const uint8_t mode = (uint8_t)((v->pcr >> 1) & 7u);
        if (mode != 1u && mode != 3u) v->ifr &= (uint8_t)~VIA_IF_CA2;
        if (mode == 4u || mode == 5u) v->ca2Out = 0;
        if (mode == 5u) v->ca2Pulse = 2;
      }
      return (v->acr & 0x01u) ? v->paLatch : via6522PinsA(v);
    }
    case 0x2: return v->ddrb;
    case 0x3: return v->ddra;
    case 0x4:
      v->ifr &= (uint8_t)~VIA_IF_T1;
      return (uint8_t)(v->t1Counter & 0xFFu);
    case 0x5: return (uint8_t)(v->t1Counter >> 8);
    case 0x6: return (uint8_t)(v->t1Latch & 0xFFu);
    case 0x7: return (uint8_t)(v->t1Latch >> 8);
    case 0x8:
      v->ifr &= (uint8_t)~VIA_IF_T2;
      return (uint8_t)(v->t2Counter & 0xFFu);
    case 0x9: return (uint8_t)(v->t2Counter >> 8);
    case 0xA:
      v->ifr &= (uint8_t)~VIA_IF_SR;
      if (((v->acr >> 2) & 7u) != 0) via6522ShiftStart(v);
      return v->sr;
    case 0xB: return v->acr;
    case 0xC: return v->pcr;
    case 0xD: return via6522IfrRead(v);
    default: return (uint8_t)(v->ier | 0x80u);
  }
}

static void via6522Write(Via6522 *v, uint8_t reg, uint8_t value) {
  switch (reg & 0x0Fu) {
    case 0x0: {
      v->orb = value;
      v->ifr &= (uint8_t)~VIA_IF_CB1;
      const uint8_t mode = (uint8_t)((v->pcr >> 5) & 7u);
      if (mode != 1u && mode != 3u) v->ifr &= (uint8_t)~VIA_IF_CB2;
      /* --- CB2's handshake and pulse modes act on a write of port B */
      if (mode == 4u || mode == 5u) v->cb2HsOut = 0;
      if (mode == 5u) v->cb2Pulse = 2;
      break;
    }
    case 0x1: {
      v->ora = value;
      v->ifr &= (uint8_t)~VIA_IF_CA1;
      const uint8_t mode = (uint8_t)((v->pcr >> 1) & 7u);
      if (mode != 1u && mode != 3u) v->ifr &= (uint8_t)~VIA_IF_CA2;
      if (mode == 4u || mode == 5u) v->ca2Out = 0;
      if (mode == 5u) v->ca2Pulse = 2;
      break;
    }
    case 0xF: v->ora = value; break;
    case 0x2: v->ddrb = value; break;
    case 0x3: v->ddra = value; break;
    case 0x4:
    case 0x6: v->t1Latch = (uint16_t)((v->t1Latch & 0xFF00u) | value); break;
    case 0x5:
      /* --- T1C-H: both latches into the counter, the flag cleared, the timer started (and PB7 low, one-shot) */
      v->t1Latch = (uint16_t)((v->t1Latch & 0x00FFu) | (value << 8));
      v->t1Counter = v->t1Latch;
      v->ifr &= (uint8_t)~VIA_IF_T1;
      v->t1Loaded = 1;
      v->t1Reload = 0;
      v->t1Armed = 1;
      if (v->acr & 0x80u) v->pb7 = 0;
      break;
    case 0x7:
      /* --- T1L-H: the latch only (a free-running timer takes it at its next reload); clears the flag */
      v->t1Latch = (uint16_t)((v->t1Latch & 0x00FFu) | (value << 8));
      v->ifr &= (uint8_t)~VIA_IF_T1;
      break;
    case 0x8: v->t2LatchLow = value; break;
    case 0x9:
      v->t2Counter = (uint16_t)((value << 8) | v->t2LatchLow);
      v->ifr &= (uint8_t)~VIA_IF_T2;
      v->t2Loaded = 1;
      v->t2Reload = 0;
      v->t2Armed = 1;
      break;
    case 0xA:
      v->sr = value;
      v->ifr &= (uint8_t)~VIA_IF_SR;
      if (((v->acr >> 2) & 7u) != 0) via6522ShiftStart(v);
      break;
    case 0xB: {
      const uint8_t wasPb7 = (uint8_t)(v->acr & 0x80u);
      v->acr = value;
      if (!via6522ShiftsByT2(v)) v->t2Reload = v->srEdge = 0;
      /* --- PB7 under T1 starts high when the mode is entered */
      if ((value & 0x80u) && !wasPb7) v->pb7 = 1;
      break;
    }
    case 0xC: {
      v->pcr = value;
      /* --- Manual output modes set CA2/CB2 at once */
      const uint8_t ca2 = (uint8_t)((value >> 1) & 7u), cb2 = (uint8_t)((value >> 5) & 7u);
      if (ca2 == 6u) v->ca2Out = 0;
      else if (ca2 == 7u || ca2 < 4u) v->ca2Out = 1;
      if (cb2 == 6u) v->cb2HsOut = 0;
      else if (cb2 == 7u || cb2 < 4u) v->cb2HsOut = 1;
      break;
    }
    case 0xD: v->ifr &= (uint8_t)~(value & 0x7Fu); break;
    default:
      if (value & 0x80u) v->ier |= (uint8_t)(value & 0x7Fu);
      else v->ier &= (uint8_t)~(value & 0x7Fu);
      break;
  }
}

/* Whether the outputs may change with no access: a shift register that runs, a pulse on CA2 or CB2, PB7 under T1 */
static inline int via6522DrivesItself(const Via6522 *v) {
  return ((v->acr & 0x9Cu) | v->ca2Pulse | v->cb2Pulse) != 0;
}

/*
 * A cycle in which only the timers count (the C64 core README, "Speed"): neither was just written, reloads or stands at
 * 0, T2 counts phi2, the shift register is off and no pulse is out. `VIA_FAST` 0 builds the reference.
 */
#ifndef VIA_FAST
#define VIA_FAST 1
#endif
static inline int via6522OnlyCounts(const Via6522 *v) {
  return !(v->t1Loaded | v->t1Reload | v->t2Loaded | v->t2Pulses | v->ca2Pulse | v->cb2Pulse | (v->acr & 0x3Cu)) &&
         v->t1Counter && v->t2Counter;
}

/* --- One cycle, after the CPU's access */

static void via6522Tick(Via6522 *v) {
  if (VIA_FAST && via6522OnlyCounts(v)) {
    v->t1Counter--;
    v->t2Counter--;
    v->t2Pb6 = (uint8_t)((via6522PinsB(v) >> 6) & 1u);
    if (!v->srCount) v->srClock = 1;
    v->irqPipe = (uint8_t)((v->irqPipe << 1) | ((v->ifr & v->ier & 0x7Fu) != 0));
    v->irq = (uint8_t)((v->irqPipe >> VIA_IRQ_DELAY) & 1u);
    return;
  }
  /* --- T1: counting from the cycle after its load; the flag on the step 0 -> $FFFF, the reload a cycle later */
  if (v->t1Loaded) {
    v->t1Loaded = 0;
  } else if (v->t1Reload) {
    v->t1Reload = 0;
    v->t1Counter = v->t1Latch;
  } else {
    if (v->t1Counter == 0) {
      v->t1Reload = 1;
      if (v->t1Armed) {
        /* --- Armed: a flag and PB7 toggled (a one-shot's PB7 back high after the write took it low); a one-shot
           disarms, a free-running timer stays armed */
        v->ifr |= VIA_IF_T1;
        v->pb7 ^= 1u;
        if (!(v->acr & 0x40u)) v->t1Armed = 0;
      }
    }
    v->t1Counter = (uint16_t)(v->t1Counter - 1u);
  }

  /* --- T2: one-shot timed (ACR bit 5 = 0), or counting PB6's negative edges. Alone it never reloads. Where it clocks the
     shift register, its low byte does: a count past 0 leaves $FF and borrows from the high byte as ever, and the next
     count takes the latch; the shift clock's edge follows a cycle later, so one comes every N + 2 cycles (`VIC20/via_wrap`, `VIC20/via_sr`). The
     flag comes when the whole counter passes 0 (`via20`, `via21` on real 1541s) */
  const uint8_t pb6 = (uint8_t)((via6522PinsB(v) >> 6) & 1u);
  const uint8_t t2ShiftClock = v->srEdge;
  v->srEdge = 0;
  if (v->t2Loaded) {
    v->t2Loaded = 0;
  } else if (!v->t2Pulses || (v->t2Pb6 && !pb6)) {
    if (v->t2Reload) {
      v->t2Reload = 0;
      v->srEdge = 1;
      v->t2Counter = (uint16_t)((v->t2Counter & 0xFF00u) | v->t2LatchLow);
    } else {
      if (v->t2Counter == 0 && v->t2Armed) {
        v->t2Armed = 0;
        v->ifr |= VIA_IF_T2;
      }
      if ((v->t2Counter & 0xFFu) == 0 && via6522ShiftsByT2(v)) v->t2Reload = 1;
      v->t2Counter = (uint16_t)(v->t2Counter - 1u);
    }
  }
  v->t2Pb6 = pb6;
  /* --- A switch of T2's mode acts from the next cycle, both ways (`via1` G, `via9` on real 1541s) */
  v->t2Pulses = (uint8_t)((v->acr >> 5) & 1u);

  /* --- The shift register's internal clocks: phi2 (modes 2, 6), whose first edge comes a cycle after the access, or T2
     (1, 4, 5) */
  const uint8_t srMode = (uint8_t)((v->acr >> 2) & 7u);
  if ((srMode == 2 || srMode == 6) && v->srCount) {
    if (v->srWait) v->srWait = 0;
    else via6522ShiftClock(v);
  } else if (t2ShiftClock && (v->srCount || srMode == 4)) {
    via6522ShiftClock(v);
  }
  if (!v->srCount && srMode != 4) v->srClock = 1;

  /* --- Pulse modes: CA2/CB2 low for one cycle after the access */
  if (v->ca2Pulse && --v->ca2Pulse == 0) v->ca2Out = 1;
  if (v->cb2Pulse && --v->cb2Pulse == 0) v->cb2HsOut = 1;

  /* --- The IRQ output follows the flag summary VIA_IRQ_DELAY cycles later */
  const uint8_t active = (uint8_t)((v->ifr & v->ier & 0x7Fu) != 0);
  v->irqPipe = (uint8_t)((v->irqPipe << 1) | active);
  v->irq = (uint8_t)((v->irqPipe >> VIA_IRQ_DELAY) & 1u);
}

/* The panels' view of a VIA: one field, without side effects (a read through the bus clears flags). The field numbers
   are `CBM_VIA_F` in `cbmViaState.ts`; keep the two lists in step */
static uint32_t via6522GetField(const Via6522 *v, uint32_t field) {
  switch (field) {
    case 0: return v->ora;
    case 1: return v->orb;
    case 2: return v->ddra;
    case 3: return v->ddrb;
    case 4: return via6522PinsA(v);
    case 5: return via6522PinsB(v);
    case 6: return v->t1Counter;
    case 7: return v->t1Latch;
    case 8: return v->t2Counter;
    case 9: return v->t2LatchLow;
    case 10: return v->acr;
    case 11: return v->pcr;
    case 12: return via6522IfrRead(v);
    case 13: return v->ier;
    case 14: return v->sr;
    case 15: return v->srCount;
    case 16: return v->irq;
    case 17: return v->ca1In;
    case 18: return via6522Ca2(v);
    case 19: return v->cb1In;
    case 20: return via6522Cb2(v);
    case 21: return v->t1Armed;
    case 22: return v->t2Armed;
    default: return 0;
  }
}
