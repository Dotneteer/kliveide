/*
 * The SID's analog part, stage A (`dev/plans/commodore/SID_STAGE_A.md` A2-A5; C64.md §6.2): the DACs, the
 * voices' DC, the mixer, a linear state-variable filter and the C64 board's output stage. Klive's own code from
 * `dev/research/commodore/SID.md` (cited as SID §n); shared with the C128. It only shapes the audio: nothing here
 * is machine state the CPU can see (the digital part, `sid.c`, is), so it may be skipped while audio is muted.
 *
 * Levels are in "voice units": a voice at full waveform swing and full envelope spans about 1.
 *
 * - **DACs (A2)**: the 12-bit waveform DAC and the 8-bit envelope DAC are R-2R ladders. The 6581's have a 2R/R
 *   ratio of about 2.2 and no termination, the 8580's 2.0 and terminated (SID §3.1), so the 6581's steps are
 *   uneven. Klive solves the ladder for each bit (a node-voltage system, `sidLadderWeights`) at first use.
 * - **Voices and mixer (A3)**: a voice is its DC level plus (waveform DAC - its zero) x envelope DAC. On the 6581
 *   the waveform's zero is at $380 of $FFF and the voices ride on a DC level (SID §4.3; 0.34 of a voice's swing,
 *   tuned so a digi's level against an open sawtooth matches x64sc's), which the volume DAC multiplies: writing
 *   $D418 plays a 4-bit digi. The 8580's voices carry a small DC (0.07; D-A5 had none, revised for VICE parity on
 *   2026-12-01), tuned the same way, so its digis are faint, as x64sc's are. FILT1-3 send a voice to the filter, the rest go direct (3OFF takes voice 3 off the
 *   direct path only); EXT IN is 0 (SID OQ9).
 * - **Filter (A4)**: a two-integrator (state-variable) filter run every cycle: HP, BP and LP summed by the mode
 *   bits, the resonance from RES. The cutoff comes from FC through a per-chip curve (the author's decision D-A2):
 *   the 8580's linear, 30 Hz + 10 Hz per step (the data sheet's 5.8 Hz is for 2200 pF; 10 matches x64sc's
 *   brightness within about 8% at five cutoffs); the 6581's Klive's own S-shaped curve from about 220 Hz
 *   (the minimum measured on one chip, SID §4.1) to about 18 kHz, its midpoint (36% of FC's range) tuned against
 *   x64sc's brightness at five cutoffs and movable by a bias, as real 6581s differ from chip to chip.
 * - **Output stage (A5)**: the C64 board's first-order low-pass at about 16 kHz and high-pass at about 16 Hz
 *   (SID §4.4), which also removes the DC.
 * - **The 6581's non-linear filter (stage B, `SID_STAGE_B.md` B2)**, while `sidFilterAccurate` (a host setting: it
 *   selects code, never state): Klive's own model from SID §4.1 (self-biased NMOS inverters as the active stages,
 *   FETs as voltage-controlled resistors). The filtered voices, their DC included, enter around the stages'
 *   operating point V0; each integrator's VCR passes a square-law current, c x v x (1 + a v), so the cutoff moves
 *   with the signal and loud signals distort (even harmonics), more where the gate's overdrive (the cutoff) is low:
 *   a = A (1 kHz / fc)^P; every stage saturates, S x tanh(x / S); the resonance network's Q grows with RES, damping
 *   D0 / (1 + D1 RES / 15) (B3); the mixer takes BP and HP with their own gains (B3); its own cutoff curve. The parameters are fitted to x64sc's measurements of Klive's programs
 *   by `dev/scripts/sid/filter6581-fit.ts` (D-B2 (a)); the 8580 and the Linear setting keep stage A's filter.
 */

/* tuned against x64sc: a $D418 digi relative to an open sawtooth (dev/scripts/sid/sid-oracle.ts, 2026-12-01) */
#define SID_ANALOG_VOICE_DC_6581 0.34f
/* the 8580's (VICE parity, 2026-12-01: D-A5 had none): tuned so a digi's level against an open sawtooth matches x64sc's */
#define SID_ANALOG_VOICE_DC_8580 0.07f
#define SID_ANALOG_WAVE_ZERO_6581 0x380u
#define SID_ANALOG_WAVE_ZERO_8580 0x800u
#define SID_ANALOG_PI 3.14159265358979f

typedef struct SidDacs {
  float wave[4096];
  float envelope[256];
  float waveZero;
  float voiceDc;
  float cutoff[2048]; /* the filter's integrator coefficient per FC at the chip's clock */
  float cutoffNl[2048]; /* the same for the 6581's non-linear filter (its own fitted curve) */
  float vcrNl[2048];    /* the non-linear filter's square-law term per FC, A (1 kHz / fc)^P */
} SidDacs;

typedef struct SidAnalog {
  float lp, bp;                 /* the filter's integrators */
  float outLp, outHp;           /* the output stage: its low-pass, and the low-pass the high-pass subtracts */
  float stageLpA, stageHpA;     /* their coefficients at the clock */
  float voice[3];               /* the voices' last levels before mixing (the audio mixer's taps) */
} SidAnalog;

/* --- The 8580's linear filter (VICE parity, 2026-12-01): reSID's resonance mapping from the die (read for facts only,
   D1), 1/Q = 2^((4 - RES) / 8); the cutoff line and the mixer's paths fitted to x64sc by
   `dev/scripts/sid/filter8580-fit.ts` (every case within 0.6 dB; stage A had 30 Hz + 10 Hz a step, unity gains) */
#define SID_8580_F0 56.66f    /* the cutoff at FC 0, Hz */
#define SID_8580_FS 9.9147f    /* Hz per FC step */
#define SID_8580_G 1.0348f     /* the low-pass path's gain */
#define SID_8580_GB 1.1392f    /* the band-pass path's */
#define SID_8580_GH 1.1693f    /* the high-pass path's */
static float sid8580Damping[16];

static SidDacs sidDacs[2];
/* The 6581 non-linear filter's input loading (reSID's summer and mixer, read for facts only, D1: finite-gain stages
   whose gain falls with the inputs connected): by the summer's N (routed voices + the two feedbacks, 2-5) and the
   mixer's M (direct voices + selected filter outputs, 0-6) */
static float sidNlSummerGain[6], sidNlMixerGain[7];
static uint8_t sidDacsReady[2];
static float sidFilterBias = 0.0f; /* the 6581 curve's midpoint shift, -1..1 (a user setting later) */
/* The 6581's filter: 1 the non-linear model (stage B), 0 stage A's linear one (a host setting) */
static uint8_t sidFilterAccurate = 1;

/* --- The 6581's non-linear filter (stage B2), fitted by `dev/scripts/sid/filter6581-fit.ts` to x64sc's measurements of
   18 cases at SID_ANALOG_STEP 2, half rate (2026-12-01; B2 error 484 -> 82.7, B3 -> 63.9 at full rate, 63.8 refitted
   for half rate). Then refitted after the author's listening (the "middle" weighting: H2 / 1.6 dB, H3 / 2.5 dB, the
   resonance levels twice; FIT_H2_SCALE=1.6 FIT_H3_SCALE=2.5 FIT_RES_WEIGHT=2): the pulses' extra 2nd harmonic at
   high cutoffs gone (x64sc has none), the low-passed triangles' octave closer, chosen over a stronger weighting
   that dulled the low-cutoff pulses */
#define SID_NL_MID 0.3732f    /* the cutoff curve's midpoint, as a fraction of FC's range (bias moves it) */
#define SID_NL_SLOPE 4.1211f  /* its steepness */
#define SID_NL_TOP 7913.6f   /* its top in Hz */
#define SID_NL_A 0.0027f      /* the VCRs' square-law term at a 1 kHz cutoff */
#define SID_NL_P -0.2543f         /* its growth towards low cutoffs */
#define SID_NL_S 5.0702f      /* the stages' saturation level */
#define SID_NL_V0 0.9427f     /* the stages' operating point */
#define SID_NL_D0 1.4776f    /* the damping at RES 0 */
#define SID_NL_D1 100.0000f    /* the resonance network: the damping is D0 / (1 + D1 RES / 15) */
#define SID_NL_G 0.7287f      /* the filter's output gain */
#define SID_NL_GB 1.3906f        /* the band-pass path's gain in the mixer */
#define SID_NL_AS 1.5390f      /* the summer's loading: its gain falls with its inputs, (1 + 3/AS) / (1 + N/AS) */
#define SID_NL_AM 3.0433f      /* the mixer's: (1 + 4/AM) / (1 + (M + 1)/AM), unity with three inputs */
#define SID_NL_GH 1.0802f        /* the high-pass path's */
static uint32_t sidAnalogClockHz = 985249u;

/*
 * The output voltage of an R-2R ladder of `bits` legs for each bit alone, relative to the full-scale sum:
 * nodes 0 (LSB) .. bits-1 (the output, unloaded), each with a leg of `ratio` x R to its bit (1 V or 0 V) and R to
 * the next node; node 0 has a leg of `ratio` x R to ground when `terminated`. Solved by Gaussian elimination.
 */
static void sidLadderWeights(int bits, float ratio, int terminated, float *weights) {
  float m[12][13];
  float total = 0.0f;
  for (int b = 0; b < bits; b++) {
    for (int r = 0; r < bits; r++) {
      for (int c = 0; c <= bits; c++) m[r][c] = 0.0f;
    }
    /* --- Node r: (Vr - Vbit)/(ratio R) + sum (Vr - Vn)/R + [term] Vr/(ratio R) = 0, in conductances (R = 1) */
    for (int r = 0; r < bits; r++) {
      const float g = 1.0f / ratio;
      m[r][r] += g;
      if (r == b) m[r][bits] += g; /* the bit's leg to 1 V */
      if (r > 0) {
        m[r][r] += 1.0f;
        m[r][r - 1] -= 1.0f;
      }
      if (r < bits - 1) {
        m[r][r] += 1.0f;
        m[r][r + 1] -= 1.0f;
      }
      if (r == 0 && terminated) m[r][r] += g;
    }
    for (int c = 0; c < bits; c++) {
      for (int r = c + 1; r < bits; r++) {
        const float f = m[r][c] / m[c][c];
        for (int k = c; k <= bits; k++) m[r][k] -= f * m[c][k];
      }
    }
    float v[12];
    for (int r = bits - 1; r >= 0; r--) {
      float sum = m[r][bits];
      for (int k = r + 1; k < bits; k++) sum -= m[r][k] * v[k];
      v[r] = sum / m[r][r];
    }
    weights[b] = v[bits - 1];
    total += weights[b];
  }
  for (int b = 0; b < bits; b++) weights[b] /= total;
}

/* tanh without libm (the core has none): a rational approximation, close enough for a curve's shape */
static inline float sidTanh(float x) {
  if (x > 4.0f) return 1.0f;
  if (x < -4.0f) return -1.0f;
  const float x2 = x * x;
  return x * (27.0f + x2) / (27.0f + 9.0f * x2);
}

/* The cutoff in Hz for FC on a chip (D-A2: Klive's own curves) */
static float sidCutoffHz(uint8_t model, uint32_t fc) {
  const float x = (float)fc / 2047.0f;
  if (model == SID_8580) return SID_8580_F0 + SID_8580_FS * (float)fc;
  /* --- The midpoint tuned against x64sc's 6581 (a low-passed 220 Hz pulse's spectral centroid at FC hi 16, 48,
     96, 160 and 224: within about 20% at each; the author's decision D-A2) */
  const float mid = 0.3625f + 0.15f * sidFilterBias;
  const float s = 0.5f * (1.0f + sidTanh((x - mid) * 5.0f));
  return 220.0f + (18000.0f - 220.0f) * s;
}

/* x^p for x > 0 without libm (table building only): exp(p ln x), ln by the atanh series, exp by halving */
static double sidPow(double x, double p) {
  int e = 0;
  while (x > 1.5) { x *= 0.5; e++; }
  while (x < 0.75) { x *= 2.0; e--; }
  const double z = (x - 1.0) / (x + 1.0), z2 = z * z;
  double term = z, ln = 0.0;
  for (int k = 1; k < 40; k += 2) { ln += term / (double)k; term *= z2; }
  double y = p * (2.0 * ln + (double)e * 0.69314718055994531);
  int halvings = 0;
  while (y > 0.5 || y < -0.5) { y *= 0.5; halvings++; }
  double sum = 1.0, t = 1.0;
  for (int k = 1; k < 20; k++) { t *= y / (double)k; sum += t; }
  while (halvings--) sum *= sum;
  return sum;
}

/* The 6581's cutoff in Hz for the non-linear filter (fitted with it; the bias moves its midpoint as above) */
static float sidCutoffNlHz(uint32_t fc) {
  const float x = (float)fc / 2047.0f;
  const float mid = SID_NL_MID + 0.15f * sidFilterBias;
  return 220.0f + (SID_NL_TOP - 220.0f) * 0.5f * (1.0f + sidTanh((x - mid) * SID_NL_SLOPE));
}

static void sidBuildDacs(uint8_t model) {
  SidDacs *d = &sidDacs[model];
  float w12[12], w8[8];
  const float ratio = model == SID_8580 ? 2.0f : 2.2f;
  const int terminated = model == SID_8580;
  sidLadderWeights(12, ratio, terminated, w12);
  sidLadderWeights(8, ratio, terminated, w8);
  for (uint32_t n = 0; n < 4096; n++) {
    float sum = 0.0f;
    for (int b = 0; b < 12; b++) {
      if (n & (1u << b)) sum += w12[b];
    }
    d->wave[n] = sum;
  }
  for (uint32_t n = 0; n < 256; n++) {
    float sum = 0.0f;
    for (int b = 0; b < 8; b++) {
      if (n & (1u << b)) sum += w8[b];
    }
    d->envelope[n] = sum;
  }
  d->waveZero = d->wave[model == SID_8580 ? SID_ANALOG_WAVE_ZERO_8580 : SID_ANALOG_WAVE_ZERO_6581];
  d->voiceDc = model == SID_8580 ? SID_ANALOG_VOICE_DC_8580 : SID_ANALOG_VOICE_DC_6581;
  for (uint32_t fc = 0; fc < 2048; fc++) {
    d->cutoff[fc] = 2.0f * SID_ANALOG_PI * sidCutoffHz(model, fc) / (float)sidAnalogClockHz;
    d->cutoffNl[fc] = 2.0f * SID_ANALOG_PI * sidCutoffNlHz(fc) / (float)sidAnalogClockHz;
    d->vcrNl[fc] = (float)(SID_NL_A * sidPow(1000.0 / (double)sidCutoffNlHz(fc), SID_NL_P));
  }
  for (int r = 0; r < 16; r++) sid8580Damping[r] = (float)sidPow(2.0, (4.0 - (double)r) / 8.0);
  for (int n = 0; n < 6; n++) sidNlSummerGain[n] = (1.0f + 3.0f / SID_NL_AS) / (1.0f + (float)n / SID_NL_AS);
  for (int m = 0; m < 7; m++) sidNlMixerGain[m] = (1.0f + 4.0f / SID_NL_AM) / (1.0f + (float)(m + 1) / SID_NL_AM);
  sidDacsReady[model] = 1;
}

/* The chip's clock (the filter and the output stage run at it) and a bias for the 6581's curve */
static void sidAnalogConfigure(uint32_t clockHz, float bias) {
  if (clockHz == sidAnalogClockHz && bias == sidFilterBias) return;
  sidAnalogClockHz = clockHz;
  sidFilterBias = bias;
  sidDacsReady[0] = sidDacsReady[1] = 0;
}

static void sidAnalogReset(SidAnalog *a) {
  a->lp = a->bp = 0.0f;
  a->outLp = a->outHp = 0.0f;
  /* --- First-order sections: a = 1 - e^(-2 pi f / fs), ~ 2 pi f / fs for these */
  const float fs = (float)sidAnalogClockHz;
  a->stageLpA = 2.0f * SID_ANALOG_PI * 16000.0f / fs / (1.0f + 2.0f * SID_ANALOG_PI * 16000.0f / fs);
  a->stageHpA = 2.0f * SID_ANALOG_PI * 16.0f / fs;
  for (int i = 0; i < 3; i++) a->voice[i] = 0.0f;
}

/* The non-linear filter's stage saturation and VCR factor (the factor clamped to 0..4: the square law's valid part) */
static inline float sidNlSat(float x) { return SID_NL_S * sidTanh(x * (1.0f / SID_NL_S)); }
static inline float sidNlVcr(float vcr, float v) {
  const float k = 1.0f + vcr * v;
  return k < 0.0f ? 0.0f : (k > 4.0f ? 4.0f : k);
}

/*
 * The analog path runs its filter and output stage every SID_ANALOG_STEP cycles (the plan's D-B5 fallback, the
 * author's decision of 2026-12-01: 2, half rate), on the voices' levels averaged over the step; the voices are
 * mixed every cycle. The cutoff tables and the output stage are built for the step's rate, so the cutoffs stay
 * where they are. 1 runs everything every cycle (the reference the half rate is measured against).
 */
#ifndef SID_ANALOG_STEP
#define SID_ANALOG_STEP 2
#endif

/* The voices' levels in a cycle: the filter's input and the direct path (FILT, 3OFF; EXT IN is 0), and each
   voice's level before mixing in `a->voice` (the audio mixer's taps). `gains` weights them (null: unity) */
static inline void sidAnalogVoices(const Sid *s, SidAnalog *a, const float *gains, float *direct, float *filterIn) {
  const uint8_t model = s->model;
  if (!sidDacsReady[model]) sidBuildDacs(model);
  const SidDacs *d = &sidDacs[model];
  float dir = 0.0f, fin = 0.0f;
  const uint8_t routing = s->resFilt;
  for (int i = 0; i < 3; i++) {
    const SidVoice *v = &s->voice[i];
    float level = d->voiceDc + (d->wave[v->waveformOutput & 0x0FFFu] - d->waveZero) * d->envelope[v->envelope];
    a->voice[i] = level;
    if (gains) level *= gains[i];
    if (routing & (1u << i)) fin += level;
    else if (!(i == 2 && (s->modeVol & 0x80u))) dir += level;
  }
  *direct = dir;
  *filterIn = fin;
}

/* One step of the filter, the volume DAC and the board's output stage: the output in voice units (before the
   board's amplifier) */
static inline __attribute__((always_inline)) float sidAnalogFilter(const Sid *s, SidAnalog *a, float direct, float filterIn) {
  const uint8_t model = s->model;
  const SidDacs *d = &sidDacs[model];
  const uint8_t routing = s->resFilt;
  const uint32_t fc = ((uint32_t)s->fcHi << 3) | (s->fcLo & 7u);
  float hp;
  float gain = 1.0f, bpGain = 1.0f, hpGain = 1.0f, mixerGain = 1.0f;
  if (model == SID_6581 && sidFilterAccurate) {
    /* --- The 6581's non-linear filter (stage B): saturating stages, square-law VCRs */
    const float f = d->cutoffNl[fc];
    const float vcr = d->vcrNl[fc];
    const float damping = SID_NL_D0 / (1.0f + SID_NL_D1 * (float)(routing >> 4) / 15.0f);
    /* --- The inputs connected to the summer and the mixer (3OFF disconnects an unrouted voice 3) */
    const uint8_t routed = (uint8_t)(routing & 7u);
    const uint8_t directMask = (uint8_t)(~routing & ((s->modeVol & 0x80u) ? 3u : 7u));
    const int summerInputs = (routed & 1) + ((routed >> 1) & 1) + ((routed >> 2) & 1) + 2;
    const int mixerInputs = (directMask & 1) + ((directMask >> 1) & 1) + ((directMask >> 2) & 1) + ((s->modeVol >> 4) & 1) +
                            ((s->modeVol >> 5) & 1) + ((s->modeVol >> 6) & 1);
    mixerGain = sidNlMixerGain[mixerInputs];
    hp = sidNlSat(sidNlSummerGain[summerInputs] * (filterIn - SID_NL_V0 - a->lp - damping * a->bp));
    a->bp = sidNlSat(a->bp + f * hp * sidNlVcr(vcr, hp));
    a->lp = sidNlSat(a->lp + f * a->bp * sidNlVcr(vcr, a->bp));
    gain = SID_NL_G;
    bpGain = SID_NL_GB;
    hpGain = SID_NL_GH;
  } else if (model == SID_8580) {
    /* --- The 8580's linear filter: reSID's resonance mapping, the fitted cutoff line and paths */
    const float f = d->cutoff[fc];
    hp = filterIn - a->lp - sid8580Damping[routing >> 4] * a->bp;
    a->bp += f * hp;
    a->lp += f * a->bp;
    gain = SID_8580_G;
    bpGain = SID_8580_GB / SID_8580_G;
    hpGain = SID_8580_GH / SID_8580_G;
  } else {
    /* --- The state-variable filter (the 6581's Linear setting, stage A): hp = in - lp - bp/Q; bp += f hp; lp += f bp */
    const float f = d->cutoff[fc];
    const float damping = 1.41f - 1.25f * (float)(routing >> 4) / 15.0f; /* 1/Q: ~0.7 at RES 0, ~6 at 15 */
    hp = filterIn - a->lp - damping * a->bp;
    a->bp += f * hp;
    a->lp += f * a->bp;
  }
  float filtered = 0.0f;
  if (s->modeVol & 0x10u) filtered += a->lp;
  if (s->modeVol & 0x20u) filtered += bpGain * a->bp;
  if (s->modeVol & 0x40u) filtered += hpGain * hp;
  filtered *= gain;
  /* --- The volume DAC multiplies the mix, DC included (the 6581's digis) */
  const float mix = mixerGain * (direct + filtered) * (float)(s->modeVol & 0x0Fu) / 15.0f;
  /* --- The board's output stage: a 16 kHz low-pass, then a 16 Hz high-pass */
  a->outLp += a->stageLpA * (mix - a->outLp);
  a->outHp += a->stageHpA * (a->outLp - a->outHp);
  return a->outLp - a->outHp;
}
