/*
 * The SID's band-limiting to the host's rate (`dev/plans/commodore/SID_STAGE_A.md` A6; SID §6.1): the analog
 * path's output at the chip's clock (about 1 MHz) down to 44.1/48 kHz without audible aliasing. Klive's own code;
 * shared with the C128. Two stages (the author's decision, 2026-12-01):
 *
 * - **A third-order CIC** (cascaded integrator-comb) decimating by 4: three integrators every cycle, three combs
 *   every fourth, in wrapping 32-bit integers (exact, so the integrators never drift). Its nulls at multiples of a
 *   quarter of the clock take the bands that would fold onto the audio band down by 60 dB and more.
 * - **A windowed-sinc FIR** from that intermediate rate (about 246 kHz) to the host's, at any ratio: a Kaiser
 *   window (80 dB) on a sinc with its cutoff halfway between 0.40 and 0.60 of the host rate (what folds lands
 *   above 17.6 kHz at 44.1 kHz, past the board's 16 kHz corner), tabulated at `SID_FIR_PHASES` points per
 *   intermediate sample and interpolated linearly at the host sample's sub-cycle time. Evaluated only when a host
 *   sample is due, about 140 taps at 44.1 kHz; it delays the sound by half its length (about 0.3 ms).
 *
 * The core has no libm: the table is built with `sidDecSin` and `sidDecI0` below (double precision, at
 * configuration only) and `__builtin_sqrt` (a WASM instruction).
 */

#define SID_CIC_RATIO 4u
#define SID_CIC_SCALE 4194304.0f /* 2^22: a level of +-8 times the CIC's gain of 64 fits 31 bits */
#define SID_DEC_RING 1024u       /* intermediate samples kept (a power of two above the FIR's length) */
#define SID_FIR_PHASES 64
#define SID_FIR_MAX_HALF 256

typedef struct SidDecimator {
  uint32_t i1, i2, i3;   /* the CIC's integrators */
  uint32_t c1, c2, c3;   /* its combs' delayed values */
  uint32_t phase;        /* cycles since the last intermediate sample */
  uint32_t count;        /* intermediate samples written */
  float ring[2 * SID_DEC_RING]; /* each sample written twice, at i and i + RING: the FIR's taps are contiguous */
} SidDecimator;

/* the kernel at 2 x half x PHASES + 1 points, then zeros (a tap may reach less than one sample past the end) */
static float sidFirTable[(2 * SID_FIR_MAX_HALF + 1) * SID_FIR_PHASES + 2];
/* the slope to the next point, for the linear interpolation */
static float sidFirSlope[(2 * SID_FIR_MAX_HALF + 1) * SID_FIR_PHASES + 1];
static int sidFirHalf;
static uint32_t sidFirClockHz, sidFirRate;

/* sin for the table's construction: reduced to [-pi/2, pi/2], then the Taylor series to x^15 (error ~1e-9) */
static double sidDecSin(double x) {
  const double pi = 3.14159265358979323846;
  const double turns = x / (2.0 * pi);
  x -= 2.0 * pi * (double)(long long)(turns + (turns >= 0.0 ? 0.5 : -0.5));
  if (x > pi / 2.0) x = pi - x;
  if (x < -pi / 2.0) x = -pi - x;
  const double x2 = x * x;
  double term = x, sum = x;
  for (int k = 1; k <= 7; k++) {
    term *= -x2 / (double)((2 * k) * (2 * k + 1));
    sum += term;
  }
  return sum;
}

/* The modified Bessel function I0 (the Kaiser window), by its power series */
static double sidDecI0(double x) {
  double term = 1.0, sum = 1.0;
  for (int k = 1; k < 64 && term > 1e-12 * sum; k++) {
    const double h = x / (2.0 * (double)k);
    term *= h * h;
    sum += term;
  }
  return sum;
}

/* The FIR for a clock and a host rate: the Kaiser design (80 dB) for a pass band to 0.40 and a stop band from
   0.60 of the host rate, in intermediate samples */
static void sidDecimatorConfigure(uint32_t clockHz, uint32_t rate) {
  if (!rate || (clockHz == sidFirClockHz && rate == sidFirRate)) return;
  sidFirClockHz = clockHz;
  sidFirRate = rate;
  const double pi = 3.14159265358979323846;
  const double inter = (double)clockHz / (double)SID_CIC_RATIO;
  const double pass = 0.40 * (double)rate, stop = 0.60 * (double)rate;
  const double attenuation = 80.0;
  const double beta = 0.1102 * (attenuation - 8.7);
  const double width = 2.0 * pi * (stop - pass) / inter;
  int half = (int)((attenuation - 8.0) / (2.285 * width) / 2.0) + 1;
  if (half > SID_FIR_MAX_HALF) half = SID_FIR_MAX_HALF;
  sidFirHalf = half;
  const double fc = 0.5 * (pass + stop) / inter; /* the cutoff in cycles per intermediate sample */
  const double i0Beta = sidDecI0(beta);
  const int points = 2 * half * SID_FIR_PHASES;
  for (int n = 0; n <= points; n++) {
    const double t = (double)n / SID_FIR_PHASES - (double)half; /* -half .. half */
    const double r = t / (double)half;
    const double window = sidDecI0(beta * __builtin_sqrt(r * r < 1.0 ? 1.0 - r * r : 0.0)) / i0Beta;
    const double x = 2.0 * pi * fc * t;
    const double sinc = t == 0.0 ? 2.0 * fc : sidDecSin(x) / (pi * t);
    sidFirTable[n] = (float)(sinc * window);
  }
  for (int n = points + 1; n < (2 * SID_FIR_MAX_HALF + 1) * SID_FIR_PHASES + 2; n++) sidFirTable[n] = 0.0f;
  /* --- Unity gain at DC: the taps at one phase sum to 1 */
  double sum = 0.0;
  for (int n = 0; n <= points; n += SID_FIR_PHASES) sum += sidFirTable[n];
  for (int n = 0; n <= points; n++) sidFirTable[n] = (float)(sidFirTable[n] / sum);
  for (int n = 0; n < (2 * SID_FIR_MAX_HALF + 1) * SID_FIR_PHASES + 1; n++) {
    sidFirSlope[n] = sidFirTable[n + 1] - sidFirTable[n];
  }
}

static void sidDecimatorReset(SidDecimator *d) {
  d->i1 = d->i2 = d->i3 = 0;
  d->c1 = d->c2 = d->c3 = 0;
  d->phase = 0;
  d->count = 0;
  for (uint32_t i = 0; i < 2 * SID_DEC_RING; i++) d->ring[i] = 0.0f;
}

/* A level (voice units) as the CIC's integer */
static inline uint32_t sidDecimatorWord(float x) {
  if (x > 7.9f) x = 7.9f;
  if (x < -7.9f) x = -7.9f;
  return (uint32_t)(int32_t)(x * SID_CIC_SCALE);
}

/* One cycle's level, as `sidDecimatorWord` made it */
static inline void sidDecimatorPushWord(SidDecimator *d, uint32_t word) {
  d->i1 += word;
  d->i2 += d->i1;
  d->i3 += d->i2;
  if (++d->phase < SID_CIC_RATIO) return;
  d->phase = 0;
  const uint32_t s1 = d->i3 - d->c1;
  d->c1 = d->i3;
  const uint32_t s2 = s1 - d->c2;
  d->c2 = s1;
  const uint32_t s3 = s2 - d->c3;
  d->c3 = s2;
  const float level = (float)(int32_t)s3 * (1.0f / (SID_CIC_SCALE * (float)(SID_CIC_RATIO * SID_CIC_RATIO * SID_CIC_RATIO)));
  const uint32_t at = d->count++ & (SID_DEC_RING - 1u);
  d->ring[at] = level;
  d->ring[at + SID_DEC_RING] = level;
}

/* One cycle's level (voice units) */
static inline void sidDecimatorPush(SidDecimator *d, float x) { sidDecimatorPushWord(d, sidDecimatorWord(x)); }

/*
 * The host sample `late` cycles (0 <= late < 1) before the end of the current cycle: the FIR centred `half + 1`
 * intermediate samples back (so every tap it reads is written). With a = (phase - late) / 4, tap k (relative to
 * `count`) sits at a - 1 - k intermediate samples from the kernel's start; the taps run from kHi = floor(a - 1)
 * down 2 x half more (the last may reach past the table's end by less than one sample: zeros there).
 */
static float sidDecimatorOutput(const SidDecimator *d, float late) {
  const int half = sidFirHalf;
  if (!half) return 0.0f;
  const float a = ((float)d->phase - late) / (float)SID_CIC_RATIO;
  const int kHi = a >= 0.0f ? -1 : -2;
  const int kLo = kHi - 2 * half;
  const float start = (a - 1.0f - (float)kLo) * (float)SID_FIR_PHASES;
  int pos = (int)start;
  const float frac = start - (float)pos;
  /* --- The taps from the oldest: contiguous in the doubled ring */
  const float *x = &d->ring[((d->count + (uint32_t)kLo) & (SID_DEC_RING - 1u))];
  const float *h = &sidFirTable[pos];
  const float *slope = &sidFirSlope[pos];
  const int taps = kHi - kLo + 1;
  float sum = 0.0f;
  for (int k = 0; k < taps; k++) {
    const int o = -k * SID_FIR_PHASES;
    sum += x[k] * (h[o] + frac * slope[o]);
  }
  return sum;
}
