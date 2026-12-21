/*
 * The SID, MOS 6581 and 8580: the digital part (`dev/plans/commodore/C64.md` §6.1, decision D9), shared by the
 * C64 and the C128. Klive's own code, written from `dev/research/commodore/SID.md` (cited as SID §n), whose
 * facts come from the data sheet, Bob Yannes's interview, the SID-Article and reSID/reSIDfp (GPL, read for
 * facts only). Constants the sources disagree on follow what VICE x64sc (reSID) shows to Klive's own programs
 * and the VICE testprogs (the author's decision, 2026-12-01), each recorded in the C64 core's README.
 *
 * One `sidClock` per phi2 cycle: the three oscillators, hard sync, the noise shift registers, the waveform
 * outputs, the envelopes. What the CPU reads - OSC3, ENV3, the fading bus value - comes from this state, so it
 * is exact in every mode; the analog part (DACs, filter, band-limiting; C64.md §6.2) only shapes the audio.
 * Combined waveforms are a logical AND for now (the author's decision; the real pull-down model is stage A's).
 *
 * The bus contract: the machine calls `sidWrite`/`sidRead` in phi2 of the CPU's access, before `sidClock` of
 * the same cycle. A 6581 write reaches the oscillators and waveforms in that cycle's clock, an 8580 write a
 * cycle later (SID §1.1); on both the envelope sees the write (the gate, AD, SR) a cycle after that.
 */

#include <stdint.h>

#define SID_6581 0
#define SID_8580 1

/* Envelope states */
#define SID_ATTACK 0
#define SID_DECAY_SUSTAIN 1
#define SID_RELEASE 2
/*
 * The envelope's pipeline lengths, in cycles (SID §3.2), settable for measurements (`sidSetTiming`), as the
 * VIC-II's mode stages are: 0 the state pipeline after a gate on, 1 a rate match to an attack step, 2 a
 * completed exponential count of period 1 to the step, 3 the same for a period above 1, 4 the state pipeline
 * after a gate off (one more behind a step in flight), 5 whether a gate on in a rate match's cycle rescues the
 * step only when the counter is not frozen at 0 (0: always), 6 a decay/release step to the counter. The values
 * were found by a search over the testprogs' SID/env_test (hardware-checked tables, 6581 and 8580) with the
 * envelope side of a write landing a cycle after its waveform side: all twelve envelope entries pass with them.
 */
static uint8_t sidTiming[8] = {2, 2, 1, 2, 2, 0, 1, 0};

static void sidSetTiming(uint32_t index, uint32_t value) {
  if (index < 8) sidTiming[index] = (uint8_t)value;
}

/* The rate counter's compare values for the 16 A/D/R values: one less than the cycles between envelope steps
   (9, 32, 63, ... 31251; SID §3.1), as the counter resets a cycle after it matches */
static const uint16_t sidRatePeriods[16] = {8, 31, 62, 94, 148, 219, 266, 312, 391, 976, 1953, 3125, 3906, 11719, 19531, 31250};

/* Cycles the floating waveform DAC holds its value with no waveform selected (SID §1.6, X7; measured on x64sc) */
#ifndef SID_FLOATING_TTL_6581
#define SID_FLOATING_TTL_6581 0x14000u
#endif
#ifndef SID_FLOATING_TTL_8580
#define SID_FLOATING_TTL_8580 0x4F0000u
#endif

/* Cycles of TEST after which the shift register's floating bits have drifted to 1: $7FFFFF (SID §1.5, X8).
   Provisional bounds, not measurements: the testprogs' SID/resid-test oscsample holds TEST $8000-$C000 cycles
   and its references (a real 6581 and a real 8580, identical) show the register kept, against the test's own
   comment ("$2000-$4000 cycles"); so at least that, $10000 taken. The 8580's longer (its references the same) */
#ifndef SID_LFSR_RESET_6581
#define SID_LFSR_RESET_6581 0x10000u
#endif
#ifndef SID_LFSR_RESET_8580
#define SID_LFSR_RESET_8580 0x950000u
#endif

/* Cycles the data bus keeps the last value written (SID §5.3; measured on x64sc) */
#ifndef SID_BUS_TTL_6581
#define SID_BUS_TTL_6581 0x1D00u
#endif
#ifndef SID_BUS_TTL_8580
#define SID_BUS_TTL_8580 0xA2000u
#endif

typedef struct SidVoice {
  /* --- Registers */
  uint16_t freq;
  uint16_t pw; /* 12 bits */
  uint8_t control;
  uint8_t attackDecay;
  uint8_t sustainRelease;

  /* --- Oscillator */
  uint32_t accumulator; /* 24 bits */
  uint8_t msbRising;    /* bit 23 went 0 -> 1 in this clock (the sync and ring source) */

  /* --- Noise: the 23-bit shift register and its two-phase shift (SID §1.5) */
  uint32_t shiftRegister;
  uint8_t shiftPipeline; /* cycles until a started shift completes (0: none) */
  uint8_t bit19;         /* the accumulator's bit 19 after the last clock */
  uint32_t shiftResetTtl; /* TEST held: cycles until the shift register has drifted to all ones */

  /* --- Outputs */
  uint16_t pulseOutput;    /* the comparator's output, one cycle late (SID §1.4) */
  uint16_t waveformOutput; /* the 12-bit waveform DAC input */
  uint32_t floatingTtl;    /* waveform 0: cycles until the floating output reaches 0 */

  /* --- Envelope (SID §3): the counter, its rate prescaler and the one-cycle pipelines between them */
  uint8_t envelope;
  uint8_t state;
  uint8_t holdZero;
  uint8_t gate;
  uint16_t rateCounter; /* 15 bits */
  uint16_t ratePeriod;
  uint8_t rateMatched;  /* the rate counter met its period: it resets, and the step starts, next cycle */
  uint8_t exponentialCounter;
  uint8_t exponentialPeriod;
  uint8_t nextExponentialPeriod; /* a new period takes effect a cycle after the counter passes its break point */
  uint8_t exponentialPipeline;   /* cycles until a completed exponential count reaches the counter */
  uint8_t envelopePipeline;      /* cycles until a pending step changes the counter */
  uint8_t statePipeline;         /* cycles until a gate change switches the state */
  uint8_t nextState;
} SidVoice;

typedef struct Sid {
  uint8_t model;
  SidVoice voice[3];
  uint8_t fcLo, fcHi, resFilt, modeVol;
  /* --- The data bus value a read of a write-only register returns, and how long it holds (SID §5.3) */
  uint8_t busValue;
  uint16_t owed; /* cycles a machine that runs the SID in batches owes it (`sidRunChunk`); 0 whenever a run has returned */
  uint32_t busTtl;
  /* --- Writes on their way: the 8580's waveform side a cycle late (SID §1.1), the envelope side a cycle after
     the waveform side on both chips (the testprogs' SID/env_test, which need it to the cycle). A
     read-modify-write instruction writes in two consecutive cycles, so a few can be in flight. */
  struct { uint8_t countdown, reg, value, part; } pending[4];
  /* --- The POT registers come from the machine (`c64-pot.c` on the C64) */
} Sid;

/* --- Power-on (SID §1.3): accumulators with even bits high, envelopes with odd bits high, registers 0 */
static void sidVoicePowerOn(SidVoice *v) {
  v->freq = 0;
  v->pw = 0;
  v->control = 0;
  v->attackDecay = 0;
  v->sustainRelease = 0;
  v->accumulator = 0x555555u;
  v->msbRising = 0;
  /* --- The shift register powers up with every bit but bit 0 set: noise reads $FE on OSC3 right after power-on
     (the testprogs' SID/oscinit noiseinit and allinit) */
  v->shiftRegister = 0x7FFFFEu;
  v->shiftPipeline = 0;
  v->shiftResetTtl = 0;
  v->bit19 = (uint8_t)((v->accumulator >> 19) & 1u);
  v->pulseOutput = 0;
  v->waveformOutput = 0;
  v->floatingTtl = 0;
  v->envelope = 0xAA;
  v->state = SID_RELEASE;
  v->nextState = SID_RELEASE;
  v->holdZero = 0;
  v->gate = 0;
  v->rateCounter = 0;
  v->ratePeriod = sidRatePeriods[0];
  v->rateMatched = 0;
  v->exponentialCounter = 0;
  v->exponentialPeriod = 1;
  v->nextExponentialPeriod = 0;
  v->exponentialPipeline = 0;
  v->envelopePipeline = 0;
  v->statePipeline = 0;
}

static void sidBuildCombined(uint8_t model);

static void sidReset(Sid *s, uint8_t model) {
  s->model = model;
  sidBuildCombined(model);
  for (int i = 0; i < 3; i++) sidVoicePowerOn(&s->voice[i]);
  s->fcLo = s->fcHi = s->resFilt = s->modeVol = 0;
  s->busValue = 0;
  s->owed = 0;
  s->busTtl = 0;
  for (int i = 0; i < 4; i++) s->pending[i].countdown = 0;
}

/* The source of voice i's sync and ring modulation: voice 1 <- 3, 2 <- 1, 3 <- 2 (SID §1.1) */
static inline SidVoice *sidSource(Sid *s, int i) {
  return &s->voice[(i + 2) % 3];
}

/* --- The noise output: shift-register bits 20, 18, 14, 11, 9, 5, 2, 0 on DAC bits 11..4 (SID §1.5) */
static inline uint16_t sidNoiseOutput(uint32_t r) {
  return (uint16_t)(((r >> 9) & 0x800u) | ((r >> 8) & 0x400u) | ((r >> 5) & 0x200u) | ((r >> 3) & 0x100u) | ((r >> 2) & 0x080u) |
                    ((r << 1) & 0x040u) | ((r << 3) & 0x020u) | ((r << 4) & 0x010u));
}

/* Whether TEST falling writes the old combination's output back before its shift (`sidApplyWrite`) */
static inline int sidPreWriteback(uint8_t from, uint8_t to, uint8_t model) {
  if (from <= 0x8) return 0;
  if (from == 0xC) return model == SID_8580 && (to == 0x9 || to == 0xE);
  if (model == SID_6581 && (((from & 3) == 1 && (to & 3) == 2) || ((from & 3) == 2 && (to & 3) == 1))) return 0;
  return 1;
}

/* --- Noise writeback: a combined waveform's 0 bits pull the shift register's output bits low (SID §1.5) */
static inline void sidNoiseWriteback(SidVoice *v, uint16_t out) {
  uint32_t r = v->shiftRegister;
  r &= ~((uint32_t)((~out >> 11) & 1u) << 20) & ~((uint32_t)((~out >> 10) & 1u) << 18) & ~((uint32_t)((~out >> 9) & 1u) << 14) &
       ~((uint32_t)((~out >> 8) & 1u) << 11) & ~((uint32_t)((~out >> 7) & 1u) << 9) & ~((uint32_t)((~out >> 6) & 1u) << 5) &
       ~((uint32_t)((~out >> 5) & 1u) << 2) & ~((uint32_t)((~out >> 4) & 1u) << 0);
  v->shiftRegister = r;
}

/*
 * Combined waveforms (SID §2.1; SID_STAGE_A.md A1): Klive's own model of the joined DAC input lines. Each
 * selected waveform drives its 12 lines; joined, line i's level is the weighted average of every driver on lines
 * j, the weight `w[|i - j|]` (1 on its own line), and a selected pulse drives every line with strength `P` at its
 * level; bit i reads 1 when the level exceeds `T`, never where the logical AND is 0. The weights, P and T per chip
 * and combination were fitted by a Klive tool (`dev/scripts/sid/combined-fit.ts`) to real-chip OSC3 dumps (the VICE
 * testprogs' resid-test oscsample*.dat, a 6581 and an 8580; the author's decision D-A1): only these numbers
 * entered Klive. The tables are built from them at first use, indexed by the accumulator's upper 12 bits.
 */
typedef struct SidCombined {
  float w[12]; /* w[0] = 1: a line's own driver */
  float P;
  float T;
} SidCombined;

/* --- SID_COMBINED_PARAMS_BEGIN (generated by dev/scripts/sid/combined-emit.ts) */
/* [chip 6581, 8580][saw+tri, pulse+tri, pulse+saw, pulse+saw+tri]: w[d] = 1 / (1 + a * d^p) with 6581: a 0.7817 p 1.066, a 0.0147 p 1.954, a 0.0333 p 0.705, a 0.0118 p 0.603; 8580: a 10.5816 p 2.919, a 0.0117 p 3.376, a 0.0298 p 2.744, a 0.3251 p 2.279 */
static const SidCombined sidCombinedParams[2][4] = {
  {{{1.0f, 0.56127f, 0.379304f, 0.284003f, 0.225949f, 0.187067f, 0.159291f, 0.138498f, 0.122372f, 0.109515f, 0.099034f, 0.0903314f}, 0.869886f, 0.856879f},
   {{1.0f, 0.985475f, 0.945986f, 0.888029f, 0.818865f, 0.745108f, 0.671827f, 0.602352f, 0.538517f, 0.48107f, 0.430058f, 0.385129f}, 1.54546f, 0.748397f},
   {{1.0f, 0.967772f, 0.948521f, 0.932644f, 0.918738f, 0.906199f, 0.894694f, 0.884012f, 0.874011f, 0.864585f, 0.855655f, 0.84716f}, 0.0519252f, 0.826536f},
   {{1.0f, 0.98836f, 0.982423f, 0.97766f, 0.973539f, 0.96984f, 0.966451f, 0.963302f, 0.960345f, 0.957549f, 0.954888f, 0.952346f}, 1.85021f, 0.910812f}},
  {{{1.0f, 0.0863437f, 0.0123425f, 0.00381208f, 0.0016498f, 0.00086082f, 0.000505768f, 0.000322572f, 0.000218476f, 0.000154927f, 0.000113917f, 0.0000862545f}, 4.85718f, 0.988136f},
   {{1.0f, 0.988393f, 0.891302f, 0.675923f, 0.441217f, 0.270982f, 0.167252f, 0.106624f, 0.0706625f, 0.0486034f, 0.0345571f, 0.0252888f}, 47.159f, 0.959686f},
   {{1.0f, 0.971058f, 0.833524f, 0.621998f, 0.427641f, 0.288253f, 0.197142f, 0.138559f, 0.100311f, 0.0746734f, 0.0569913f, 0.0444574f}, 43.9575f, 0.959608f},
   {{1.0f, 0.754662f, 0.387935f, 0.201005f, 0.115512f, 0.0728197f, 0.0492819f, 0.0351972f, 0.0262046f, 0.0201601f, 0.0159253f, 0.0128561f}, 23.5201f, 0.968127f}}};
/* The fit's bit errors in OSC3's 8 bits over both dumps (2 x 4088 states x 8 bits = 65408 per entry) */
static const uint32_t sidCombinedErrors[2][4] = {{1162, 663, 822, 38}, {1108, 2435, 2224, 1184}};
/* --- SID_COMBINED_PARAMS_END */

/* [chip][0 saw+tri, 1 pulse+tri unfolded, 2 pulse+tri folded, 3 pulse+saw, 4 pulse+saw+tri] */
static uint16_t sidCombinedTable[2][5][4096];
static uint8_t sidCombinedReady[2];

/* The model's 12-bit output for the drivers `tri`, `saw` (-1: not selected) with a high pulse or none */
static uint16_t sidCombinedBits(const SidCombined *q, int32_t tri, int32_t saw, int pulse) {
  uint32_t and = 0x0FFFu;
  if (tri >= 0) and &= (uint32_t)tri;
  if (saw >= 0) and &= (uint32_t)saw;
  uint16_t out = 0;
  for (int i = 0; i < 12; i++) {
    if (!((and >> i) & 1u)) continue;
    float sum = 0.0f, weight = 0.0f;
    for (int j = 0; j < 12; j++) {
      const float w = q->w[i > j ? i - j : j - i];
      if (tri >= 0) {
        sum += w * (float)((tri >> j) & 1);
        weight += w;
      }
      if (saw >= 0) {
        sum += w * (float)((saw >> j) & 1);
        weight += w;
      }
    }
    if (pulse) {
      sum += q->P;
      weight += q->P;
    }
    if (sum > q->T * weight) out |= (uint16_t)(1u << i);
  }
  return out;
}

static void sidBuildCombined(uint8_t model) {
  if (sidCombinedReady[model]) return;
  const SidCombined *q = sidCombinedParams[model];
  for (uint32_t n = 0; n < 4096; n++) {
    const uint32_t acc = n << 12;
    const int32_t plain = (int32_t)((acc >> 11) & 0x0FFEu);
    const int32_t folded = (int32_t)(((~acc) >> 11) & 0x0FFEu);
    sidCombinedTable[model][0][n] = sidCombinedBits(&q[0], plain, (int32_t)n, 0);
    sidCombinedTable[model][1][n] = sidCombinedBits(&q[1], plain, -1, 1);
    sidCombinedTable[model][2][n] = sidCombinedBits(&q[1], folded, -1, 1);
    sidCombinedTable[model][3][n] = sidCombinedBits(&q[2], -1, (int32_t)n, 1);
    sidCombinedTable[model][4][n] = sidCombinedBits(&q[3], plain, (int32_t)n, 1);
  }
  sidCombinedReady[model] = 1;
}

/* The 12-bit waveform output of voice i for its current state (SID §1.4-§1.6, §2) */
static uint16_t sidWaveform(Sid *s, int i) {
  SidVoice *v = &s->voice[i];
  const uint8_t waveform = (uint8_t)(v->control >> 4);
  if (!waveform) {
    /* --- No waveform: the DAC inputs float, holding the last output until it fades (SID §1.6) */
    return v->floatingTtl ? v->waveformOutput : 0;
  }
  uint16_t out = 0x0FFF;
  const uint8_t shape = (uint8_t)(waveform & 0x7);
  if (shape != 1 && shape != 2 && shape != 4 && shape) {
    /* --- Two or three of triangle, saw and pulse: the model's table (a low pulse pulls every line to 0) */
    const uint32_t n = v->accumulator >> 12;
    const uint8_t m = s->model;
    if ((shape & 0x4) && !v->pulseOutput) {
      out = 0;
    } else if (shape == 3) {
      out = sidCombinedTable[m][0][n];
    } else if (shape == 5) {
      uint8_t invert = (uint8_t)((v->accumulator >> 23) & 1u);
      if (v->control & 0x04) invert ^= (uint8_t)(!((sidSource(s, i)->accumulator >> 23) & 1u));
      out = sidCombinedTable[m][invert ? 2 : 1][n];
    } else if (shape == 6) {
      out = sidCombinedTable[m][3][n];
    } else {
      out = sidCombinedTable[m][4][n];
    }
    /* --- The 6581's sawtooth: a 0 on the combined output's top bit pulls the accumulator's MSB low (SID §1.6) */
    if (m == SID_6581 && (shape & 0x2) && !(out & 0x800u)) v->accumulator &= 0x7FFFFFu;
  } else if (waveform & 0x1) {
    /* --- Triangle: the bits below the MSB, inverted when TriXOR = !SAW & ((!sourceMSB & RING) ^ MSB) (the
       testprogs' SID/ringmod readme): with RING MOD the source's MSB enters inverted, and selecting sawtooth
       too turns the inversion off (SID §1.4, §2.1; X12) */
    uint8_t invert = (uint8_t)((v->accumulator >> 23) & 1u);
    if (v->control & 0x04) invert ^= (uint8_t)(!((sidSource(s, i)->accumulator >> 23) & 1u));
    if (waveform & 0x2) invert = 0;
    out &= (uint16_t)(((invert ? ~v->accumulator : v->accumulator) >> 11) & 0x0FFEu);
  }
  if (shape == 2) out &= (uint16_t)(v->accumulator >> 12);
  if (shape == 4) out &= v->pulseOutput;
  if (waveform & 0x8) {
    /* --- Noise with others: ANDed with the model's output (the dumps have no noise combinations; making noise
       a driver of the network lost 13 hardware-checked writeback tests) */
    out &= sidNoiseOutput(v->shiftRegister);
    /* --- Noise with pulse loses more bits (reSID's model, read for facts only, D1; the testprogs' wf12nsr): on
       the 6581 nothing is left below $F00 and above it a bit needs the two below it set too; on the 8580 below
       $FC0 a bit needs the one below it, and from $FC0 the output is $FC0 */
    if ((waveform & 0xC) == 0xC) {
      if (s->model == SID_6581) out = out < 0xF00u ? 0 : (uint16_t)(out & (out << 1) & (out << 2) & 0x0FFFu);
      else out = out < 0xFC0u ? (uint16_t)(out & (out << 1) & 0x0FFFu) : 0xFC0u;
    }
    /* --- The 6581's sawtooth pulls the accumulator's MSB low through any combination, noise too (the
       testprogs' osc_topbit noise) */
    if (s->model == SID_6581 && (waveform & 0x2) && !(out & 0x800u)) v->accumulator &= 0x7FFFFFu;
    /* --- The output writes back into the shift register, but not while TEST holds it and not in the cycle
       before a shift completes (reSID, read for facts only) */
    if (waveform != 0x8 && !(v->control & 0x08) && v->shiftPipeline != 1) sidNoiseWriteback(v, out);
  }
  return out;
}

/* --- The exponential counter's period for the counter's new value, from the next cycle (SID §3.1) */
static inline void sidExponentialBreak(SidVoice *v) {
  switch (v->envelope) {
    case 0xFF: v->nextExponentialPeriod = 1; break;
    case 0x5D: v->nextExponentialPeriod = 2; break;
    case 0x36: v->nextExponentialPeriod = 4; break;
    case 0x1A: v->nextExponentialPeriod = 8; break;
    case 0x0E: v->nextExponentialPeriod = 16; break;
    case 0x06: v->nextExponentialPeriod = 30; break;
    case 0x00:
      v->nextExponentialPeriod = 1;
      v->holdZero = 1; /* a release reaching 0 freezes the counter until the next attack (SID §3.1) */
      break;
    default: break;
  }
}

/* --- A gate change reaches the state over two cycles (three behind a step in flight): an attack runs at the
   decay rate in its first cycle and at the attack rate from its second; a release starts when its turn
   comes (SID §3.2) */
static inline void sidStatePipeline(SidVoice *v, const uint16_t *periods) {
  v->statePipeline--;
  if (v->nextState == SID_ATTACK) {
    if (v->statePipeline >= 1) {
      v->ratePeriod = periods[v->attackDecay & 0x0F];
    } else if (v->statePipeline == 0) {
      v->state = SID_ATTACK;
      v->ratePeriod = periods[v->attackDecay >> 4];
      v->holdZero = 0;
    }
  } else if (v->nextState == SID_RELEASE) {
    if ((v->state == SID_ATTACK && v->statePipeline == 0) || (v->state == SID_DECAY_SUSTAIN && v->statePipeline == 1)) {
      v->state = SID_RELEASE;
      v->ratePeriod = periods[v->sustainRelease & 0x0F];
    }
  }
}

/* One envelope cycle (SID §3): ENV3 reads the counter as it was at the start of the cycle */
static inline void sidClockEnvelope(SidVoice *v) {
  if (v->nextExponentialPeriod) {
    v->exponentialPeriod = v->nextExponentialPeriod;
    v->nextExponentialPeriod = 0;
  }
  if (v->statePipeline) sidStatePipeline(v, sidRatePeriods);
  /* --- A step reaches the counter */
  if (v->envelopePipeline && --v->envelopePipeline == 0 && !v->holdZero) {
    if (v->state == SID_ATTACK) {
      v->envelope = (uint8_t)(v->envelope + 1u);
      if (v->envelope == 0xFF) {
        v->state = SID_DECAY_SUSTAIN;
        v->ratePeriod = sidRatePeriods[v->attackDecay & 0x0F];
      }
    } else {
      /* --- Decay and release count down; a counter at 0 that went to attack and back wraps to $FF and goes
         on down (SID §3.3) */
      v->envelope = (uint8_t)(v->envelope - 1u);
    }
    sidExponentialBreak(v);
  }
  /* --- A completed exponential count: the decay (until the sustain level) or release step follows */
  if (v->exponentialPipeline && --v->exponentialPipeline == 0) {
    v->exponentialCounter = 0;
    if ((v->state == SID_DECAY_SUSTAIN && v->envelope != (uint8_t)((v->sustainRelease >> 4) * 0x11u)) || v->state == SID_RELEASE) {
      v->envelopePipeline = sidTiming[6];
    }
  } else if (v->rateMatched) {
    /* --- The rate counter resets a cycle after its match */
    v->rateCounter = 0;
    v->rateMatched = 0;
    if (v->state == SID_ATTACK) {
      /* --- An attack step resets the exponential counter and reaches the counter two cycles later; a
         counter at $FF that went to release and back to attack wraps to 0 and freezes (SID §3.3) */
      v->exponentialCounter = 0;
      v->envelopePipeline = sidTiming[1];
    } else if (!v->holdZero && ++v->exponentialCounter == v->exponentialPeriod) {
      v->exponentialPipeline = v->exponentialPeriod != 1 ? sidTiming[3] : sidTiming[2];
    }
  }
  /* --- The 15-bit rate counter is never reset by a gate: past the period it runs to the wrap (the delay bug) */
  if (v->rateCounter != v->ratePeriod) {
    if (++v->rateCounter & 0x8000u) v->rateCounter = (uint16_t)((v->rateCounter + 1u) & 0x7FFFu);
  } else {
    v->rateMatched = 1;
  }
}

#define SID_PART_WAVE 1u
#define SID_PART_ENVELOPE 2u

/* A write that takes effect now: its waveform side, its envelope side, or both (`part`) */
static void sidApplyWrite(Sid *s, uint8_t reg, uint8_t value, uint8_t part) {
  if (reg < 21) {
    SidVoice *v = &s->voice[reg / 7];
    if ((reg % 7) >= 5 && !(part & SID_PART_ENVELOPE)) return;
    if ((reg % 7) < 4 && !(part & SID_PART_WAVE)) return;
    switch (reg % 7) {
      case 0: v->freq = (uint16_t)((v->freq & 0xFF00u) | value); break;
      case 1: v->freq = (uint16_t)((v->freq & 0x00FFu) | (value << 8)); break;
      case 2: v->pw = (uint16_t)((v->pw & 0x0F00u) | value); break;
      case 3: v->pw = (uint16_t)((v->pw & 0x00FFu) | ((value & 0x0Fu) << 8)); break;
      case 4: {
        const uint8_t old = v->control;
        if (part & SID_PART_WAVE) v->control = value;
        /* --- Gate on: attack, after a cycle at the decay rate; gate off: release (SID §3.1, §3.2) */
        const uint8_t gate = (uint8_t)(value & 0x01);
        if ((part & SID_PART_ENVELOPE) && gate != v->gate) {
          v->nextState = gate ? SID_ATTACK : SID_RELEASE;
          if (gate) {
            v->state = SID_DECAY_SUSTAIN;
            v->ratePeriod = sidRatePeriods[v->attackDecay & 0x0F];
            v->statePipeline = sidTiming[0];
            if ((!sidTiming[5] || !v->holdZero) && (v->rateMatched || v->exponentialPipeline == 2)) {
              v->envelopePipeline = (v->exponentialPeriod == 1 || v->exponentialPipeline == 2) ? 2 : 4;
            } else if (v->exponentialPipeline == 1) {
              v->statePipeline = 3;
            }
          } else {
            v->statePipeline = (uint8_t)(v->envelopePipeline ? sidTiming[4] + 1 : sidTiming[4]);
          }
          v->gate = gate;
        }
        if (!(part & SID_PART_WAVE)) break;
        /* --- TEST: the accumulator is cleared and held, and the shift register's shift is held in phase 1;
           when TEST falls, phase 2 completes with TEST in the feedback: bit 0 = NOT bit 17 (SID §1.5) */
        if (value & 0x08) {
          v->accumulator = 0;
          v->shiftPipeline = 0;
          v->pulseOutput = 0x0FFF;
          if (!(old & 0x08)) v->shiftResetTtl = s->model == SID_8580 ? SID_LFSR_RESET_8580 : SID_LFSR_RESET_6581;
        } else if (old & 0x08) {
          /* --- Before that shift the old combination's output is latched into the register (reSID's model, read
             for facts only, D1; the testprogs' wb_testsuite): only when noise was combined with others, never from
             noise + pulse except on the 8580 to $9 or $E, and on the 6581 not when triangle and sawtooth swap */
          if (sidPreWriteback((uint8_t)(old >> 4), (uint8_t)(value >> 4), s->model)) sidNoiseWriteback(v, v->waveformOutput);
          const uint32_t r = v->shiftRegister;
          v->shiftRegister = ((r << 1) & 0x7FFFFEu) | ((~(r >> 17)) & 1u);
        }
        /* --- Selecting no waveform starts the floating DAC's fade (SID §1.6) */
        if (!(value >> 4) && (old >> 4)) v->floatingTtl = s->model == SID_8580 ? SID_FLOATING_TTL_8580 : SID_FLOATING_TTL_6581;
        break;
      }
      case 5:
        v->attackDecay = value;
        if (v->state == SID_ATTACK) v->ratePeriod = sidRatePeriods[value >> 4];
        else if (v->state == SID_DECAY_SUSTAIN) v->ratePeriod = sidRatePeriods[value & 0x0F];
        break;
      default:
        v->sustainRelease = value;
        if (v->state == SID_RELEASE) v->ratePeriod = sidRatePeriods[value & 0x0F];
        break;
    }
    return;
  }
  if (!(part & SID_PART_WAVE)) return;
  switch (reg) {
    case 21: s->fcLo = value; break;
    case 22: s->fcHi = value; break;
    case 23: s->resFilt = value; break;
    case 24: s->modeVol = value; break;
    default: break;
  }
}

/* A write's side that lands `countdown` clocks from now (1: at the start of this cycle's clock) */
static void sidQueueWrite(Sid *s, uint8_t reg, uint8_t value, uint8_t part, uint8_t countdown) {
  for (int i = 0; i < 4; i++) {
    if (!s->pending[i].countdown) {
      s->pending[i].countdown = countdown;
      s->pending[i].reg = reg;
      s->pending[i].value = value;
      s->pending[i].part = part;
      return;
    }
  }
}

/* A CPU write in phi2 (registers $00-$1F; the bus takes the value whatever the register) */
static void sidWrite(Sid *s, uint8_t reg, uint8_t value) {
  reg &= 0x1Fu;
  s->busValue = value;
  s->busTtl = s->model == SID_8580 ? SID_BUS_TTL_8580 : SID_BUS_TTL_6581;
  const uint8_t wave = s->model == SID_8580 ? 2u : 0u; /* countdowns: applied at the start of a clock */
  if (wave) sidQueueWrite(s, reg, value, SID_PART_WAVE, wave);
  else sidApplyWrite(s, reg, value, SID_PART_WAVE);
  sidQueueWrite(s, reg, value, SID_PART_ENVELOPE, (uint8_t)(wave ? wave + 1u : 2u));
}

/* A CPU read in phi2 of $1B (OSC3), $1C (ENV3) or a write-only register (the bus value); POTX/POTY are the
   machine's (`pot` is what it reads there) */
static uint8_t sidRead(Sid *s, uint8_t reg) {
  reg &= 0x1Fu;
  switch (reg) {
    case 0x1B:
      s->busValue = (uint8_t)(s->voice[2].waveformOutput >> 4);
      break;
    case 0x1C:
      s->busValue = s->voice[2].envelope;
      break;
    default:
      return s->busTtl ? s->busValue : 0;
  }
  s->busTtl = s->model == SID_8580 ? SID_BUS_TTL_8580 : SID_BUS_TTL_6581;
  return s->busValue;
}

/* What a read returns without its effect on the bus (the debugger's peek) */
static uint8_t sidPeek(const Sid *s, uint8_t reg) {
  reg &= 0x1Fu;
  if (reg == 0x1B) return (uint8_t)(s->voice[2].waveformOutput >> 4);
  if (reg == 0x1C) return s->voice[2].envelope;
  return s->busTtl ? s->busValue : 0;
}

/* One phi2 cycle */
static void sidClock(Sid *s) {
  /* --- The writes whose turn has come, oldest first */
  for (int i = 0; i < 4; i++) {
    if (s->pending[i].countdown && --s->pending[i].countdown == 0) sidApplyWrite(s, s->pending[i].reg, s->pending[i].value, s->pending[i].part);
  }
  if (s->busTtl && --s->busTtl == 0) s->busValue = 0;
  /* --- The oscillators, clocked in parallel (SID §1.3) */
  for (int i = 0; i < 3; i++) {
    SidVoice *v = &s->voice[i];
    if (v->control & 0x08) {
      v->msbRising = 0;
      if (v->shiftResetTtl && --v->shiftResetTtl == 0) v->shiftRegister = 0x7FFFFFu;
      continue;
    }
    const uint32_t before = v->accumulator;
    v->accumulator = (before + v->freq) & 0xFFFFFFu;
    v->msbRising = (uint8_t)(!(before & 0x800000u) && (v->accumulator & 0x800000u));
  }
  /* --- Hard sync after all three: a synced voice whose source's MSB rose restarts, unless the source was
     itself synced in this cycle (SID §1.3) */
  uint8_t synced = 0;
  for (int i = 0; i < 3; i++) {
    SidVoice *v = &s->voice[i];
    const int src = (i + 2) % 3;
    const SidVoice *source = &s->voice[src];
    if ((v->control & 0x02) && source->msbRising && !((source->control & 0x02) && s->voice[(src + 2) % 3].msbRising)) synced |= (uint8_t)(1u << i);
  }
  for (int i = 0; i < 3; i++) {
    if (synced & (1u << i)) s->voice[i].accumulator = 0;
  }
  for (int i = 0; i < 3; i++) {
    SidVoice *v = &s->voice[i];
    /* --- Noise: bit 19 rising starts a shift that completes two cycles later on the 6581 (SID §1.5), one on
       the 8580 (SID/waveforms-80-8580 against the real C64C) */
    const uint8_t bit19 = (uint8_t)((v->accumulator >> 19) & 1u);
    if (v->shiftPipeline && --v->shiftPipeline == 0) {
      const uint32_t r = v->shiftRegister;
      v->shiftRegister = ((r << 1) & 0x7FFFFEu) | (((r >> 22) ^ (r >> 17)) & 1u);
    }
    if (bit19 && !v->bit19 && !(v->control & 0x08)) v->shiftPipeline = s->model == SID_8580 ? 1 : 2;
    v->bit19 = bit19;
    /* --- The pulse comparator: a cycle late on the 6581 (SID §1.4), at once on the 8580 (the testprogs'
       SID/waveforms against gpz's C64C: the 8580's pulse and noise come half a cycle before its triangle/saw) */
    const uint16_t pulse = (v->control & 0x08) || (uint16_t)(v->accumulator >> 12) >= v->pw ? 0x0FFF : 0;
    if (s->model == SID_8580) v->pulseOutput = pulse;
    /* --- The waveform output */
    if (v->control >> 4) v->waveformOutput = sidWaveform(s, i);
    else if (v->floatingTtl && --v->floatingTtl == 0) v->waveformOutput = 0;
    v->pulseOutput = pulse;
    sidClockEnvelope(v);
  }
}

/*
 * A batch of cycles (the C64 core README, "Speed"). Between two accesses of the CPU nothing outside reads the SID, so
 * a machine may owe it cycles and run them together. While no write is on its way, no voice is held by TEST and
 * none is synced or ring modulated, the voices do not see each other: each runs its cycles on its own, and its
 * envelope moves only its rate counter between two steps, so those cycles need no look at it. Every other case
 * goes cycle by cycle through `sidClock`, the definition both must equal (`test/c64-hw/fast-paths.test.ts`).
 */
#define SID_CHUNK 128u

/* Whether `sidRunChunk` may run the next cycles */
static inline int sidChunkable(const Sid *s) {
  return !(s->pending[0].countdown | s->pending[1].countdown | s->pending[2].countdown | s->pending[3].countdown) &&
         !((s->voice[0].control | s->voice[1].control | s->voice[2].control) & 0x0E);
}

/* The cycles of a voice, with `waveform` (control's high nibble) and `new8580` constants after inlining; `single` 0
   for the combined waveforms, which go through `sidWaveform` */
static inline __attribute__((always_inline)) void sidVoiceCycles(Sid *s, int i, uint32_t n, uint16_t *wave, uint8_t *envelope,
                                                                 uint8_t waveform, int single, int new8580) {
  SidVoice *v = &s->voice[i];
  const uint32_t freq = v->freq, pw = v->pw;
  uint32_t acc = v->accumulator, before = acc, r = v->shiftRegister;
  uint8_t bit19 = v->bit19, pipeline = v->shiftPipeline;
  uint16_t pulseOutput = v->pulseOutput, out = v->waveformOutput;
  uint32_t c = 0;
  while (c < n) {
    /* --- The cycles before the envelope's next step, or one with it */
    uint32_t end = c + 1u;
    int step = 1;
    if (!(v->nextExponentialPeriod | v->statePipeline | v->envelopePipeline | v->exponentialPipeline | v->rateMatched)) {
      const uint32_t quiet = (v->rateCounter <= v->ratePeriod ? v->ratePeriod : 0x7FFFu) - (uint32_t)v->rateCounter;
      if (quiet) {
        step = 0;
        end = quiet < n - c ? c + quiet : n;
      }
    }
    const uint32_t from = c;
    for (; c < end; c++) {
      before = acc;
      acc = (acc + freq) & 0xFFFFFFu;
      const uint8_t now19 = (uint8_t)((acc >> 19) & 1u);
      if (pipeline && --pipeline == 0) r = ((r << 1) & 0x7FFFFEu) | (((r >> 22) ^ (r >> 17)) & 1u);
      if (now19 & (bit19 ^ 1u)) pipeline = new8580 ? 1 : 2;
      bit19 = now19;
      const uint16_t pulse = (acc >> 12) >= pw ? 0x0FFF : 0;
      if (new8580) pulseOutput = pulse;
      if (!single) {
        v->msbRising = (uint8_t)(!(before & 0x800000u) && (acc & 0x800000u));
        v->accumulator = acc;
        v->shiftRegister = r;
        v->shiftPipeline = pipeline;
        v->pulseOutput = pulseOutput;
        out = v->waveformOutput = sidWaveform(s, i);
        acc = v->accumulator;
        r = v->shiftRegister;
      } else if (waveform == 1) {
        out = (uint16_t)((((acc & 0x800000u) ? ~acc : acc) >> 11) & 0x0FFEu);
      } else if (waveform == 2) {
        out = (uint16_t)(acc >> 12);
      } else if (waveform == 4) {
        out = pulseOutput;
      } else if (waveform == 8) {
        out = sidNoiseOutput(r);
      } else if (v->floatingTtl && --v->floatingTtl == 0) {
        out = 0;
      }
      pulseOutput = pulse;
      wave[c] = out;
    }
    if (step) sidClockEnvelope(v);
    else v->rateCounter = (uint16_t)(v->rateCounter + (c - from));
    for (uint32_t k = from; k < c; k++) envelope[k] = v->envelope;
  }
  if (single) v->msbRising = (uint8_t)(!(before & 0x800000u) && (acc & 0x800000u));
  v->accumulator = acc;
  v->shiftRegister = r;
  v->shiftPipeline = pipeline;
  v->bit19 = bit19;
  v->pulseOutput = pulseOutput;
  v->waveformOutput = out;
}

/* `n` cycles (1-SID_CHUNK) while `sidChunkable`: the state after them, and each voice's waveform output and envelope
   in every one, which the analog part takes */
static void sidRunChunk(Sid *s, uint32_t n, uint16_t wave[3][SID_CHUNK], uint8_t envelope[3][SID_CHUNK]) {
  if (s->busTtl) {
    if (s->busTtl <= n) {
      s->busTtl = 0;
      s->busValue = 0;
    } else {
      s->busTtl -= n;
    }
  }
  const int new8580 = s->model == SID_8580;
  for (int i = 0; i < 3; i++) {
    switch (s->voice[i].control >> 4) {
      case 0: sidVoiceCycles(s, i, n, wave[i], envelope[i], 0, 1, new8580); break;
      case 1: sidVoiceCycles(s, i, n, wave[i], envelope[i], 1, 1, new8580); break;
      case 2: sidVoiceCycles(s, i, n, wave[i], envelope[i], 2, 1, new8580); break;
      case 4: sidVoiceCycles(s, i, n, wave[i], envelope[i], 4, 1, new8580); break;
      case 8: sidVoiceCycles(s, i, n, wave[i], envelope[i], 8, 1, new8580); break;
      default: sidVoiceCycles(s, i, n, wave[i], envelope[i], 0, 0, new8580); break;
    }
  }
}
