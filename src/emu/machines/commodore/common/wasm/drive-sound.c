/*
 * A disk drive's mechanical sounds (`dev/plans/commodore/IDE_INTEGRATION.md` step 7k, D-7.14): the spindle motor
 * and the head's stepper, synthesised from the drive's state at the host's sample rate. Klive's own sounds: no
 * recordings. Off unless the host sets a level (`driveSoundSetLevel`).
 *
 * - The motor: a low, slightly rough whir (low-passed noise, a hum near 100 Hz), its loudness swinging gently with
 *   the disk's turn (5 Hz at 300 RPM); it runs up over about 0.3 s and down over about 0.5 s.
 * - The stepper: every change of the energised phase is a step, a short tick (a 2.2 kHz ring and a burst of
 *   noise, a few milliseconds long). A phase change that does not move the head - the head at the stop on track 1,
 *   the DOS's "bump" - is a knock instead: lower, louder and longer, the 1541's famous rattle.
 *
 * Its state is sound output only (the build's volatile list names it, as the rest of the audio path): it reads the
 * drive's pins and changes nothing in the machine. Part of the machine's translation unit.
 */

#ifndef DRIVE_SOUND_C
#define DRIVE_SOUND_C

#define DRIVE_SOUND_PI 3.14159265358979

/* exp(x) for x <= 0 without libm (coefficients, once per rate): halve into [-0.5, 0], a Taylor series, square back */
static double driveSoundExp(double x) {
  uint32_t halvings = 0;
  while (x < -0.5) {
    x *= 0.5;
    halvings++;
  }
  double term = 1.0, sum = 1.0;
  for (uint32_t n = 1; n < 12; n++) {
    term *= x / (double)n;
    sum += term;
  }
  while (halvings--) sum *= sum;
  return sum;
}

/* A sine-like wave of the phase (0..1 cycles): two parabolas, exact at the peaks and the zeros */
static inline float driveSoundWave(double phase) {
  const float t = (float)(2.0 * phase - 1.0);
  return -4.0f * t * (1.0f - (t < 0.0f ? -t : t));
}

typedef struct DriveSound {
  float level;            /* 0: off; 1: the default loudness */
  uint8_t started;        /* the last phase and half-track are known */
  uint8_t lastPhase;
  uint8_t lastHalfTrack;
  float motorLevel;       /* the motor's run-up, 0..1 */
  float motorNoise;       /* the noise's low-pass state */
  double motorPhase;      /* the hum's and the turn's phases, in cycles */
  double turnPhase;
  float tick;             /* the step's envelope and its ring's phase */
  double tickPhase;
  float knock;            /* the knock's envelope and its phase */
  double knockPhase;
  uint32_t rng;
  /* --- Per-sample coefficients for `rate` (computed when it changes) */
  uint32_t rate;
  float upGlide, downGlide, noisePole, tickDecay, knockDecay;
} DriveSound;

static inline float driveSoundNoise(DriveSound *s) {
  s->rng = s->rng * 1664525u + 1013904223u;
  return (float)((int32_t)s->rng) / 2147483648.0f;
}

static void driveSoundReset(DriveSound *s) {
  const float level = s->level;
  for (uint32_t i = 0; i < sizeof(*s); i++) ((uint8_t *)s)[i] = 0;
  s->level = level;
  s->rng = 0x1541D15Cu;
}

/* The host's loudness in thousandths: 0 turns the sounds off */
static void driveSoundSetLevel(DriveSound *s, uint32_t milli) { s->level = (float)milli / 1000.0f; }

/*
 * One host sample at `rate` Hz from the drive's state: the motor, the stepper's energised phase (0-3) and the head's
 * half-track. Follows the drive while the sounds are off too, so turning them on does not play a step.
 */
static void driveSoundConfigure(DriveSound *s, uint32_t rate) {
  const double dt = 1.0 / (double)rate;
  s->rate = rate;
  s->upGlide = (float)(1.0 - driveSoundExp(-dt / 0.1));
  s->downGlide = (float)(1.0 - driveSoundExp(-dt / 0.17));
  s->noisePole = (float)(1.0 - driveSoundExp(-2.0 * DRIVE_SOUND_PI * 400.0 * dt));
  s->tickDecay = (float)driveSoundExp(-dt / 0.0025);
  s->knockDecay = (float)driveSoundExp(-dt / 0.02);
}

static float driveSoundSample(DriveSound *s, uint32_t rate, uint8_t motor, uint8_t phase, uint8_t halfTrack) {
  if (!s->started) {
    s->started = 1;
    s->lastPhase = phase;
    s->lastHalfTrack = halfTrack;
  }
  if (phase != s->lastPhase) {
    if (halfTrack != s->lastHalfTrack) {
      s->tick = 1.0f;
      s->tickPhase = 0.0;
    } else {
      s->knock = 1.0f;
      s->knockPhase = 0.0;
    }
    s->lastPhase = phase;
  }
  s->lastHalfTrack = halfTrack;
  if (s->level <= 0.0f || !rate) {
    s->motorLevel = motor ? 1.0f : 0.0f;
    s->tick = s->knock = 0.0f;
    return 0.0f;
  }
  if (rate != s->rate) driveSoundConfigure(s, rate);
  const double dt = 1.0 / (double)rate;
  float out = 0.0f;

  /* --- The motor: runs up and down, a rough whir and a hum, swinging with the disk's turn */
  /* --- (a one-pole glide whose time constant is a third of the run-up or run-down) */
  const float target = motor ? 1.0f : 0.0f;
  s->motorLevel += (target - s->motorLevel) * (motor ? s->upGlide : s->downGlide);
  if (s->motorLevel > 0.001f) {
    const float noise = driveSoundNoise(s);
    s->motorNoise += (noise - s->motorNoise) * s->noisePole;
    s->motorPhase += 98.0 * s->motorLevel * dt;
    if (s->motorPhase >= 1.0) s->motorPhase -= 1.0;
    s->turnPhase += 5.0 * dt;
    if (s->turnPhase >= 1.0) s->turnPhase -= 1.0;
    const float swing = 1.0f + 0.25f * driveSoundWave(s->turnPhase);
    const float hum = driveSoundWave(s->motorPhase);
    out += s->motorLevel * swing * (0.2f * s->motorNoise + 0.02f * hum);
  }

  /* --- A step: a short tick */
  if (s->tick > 0.001f) {
    s->tickPhase += 2200.0 * dt;
    if (s->tickPhase >= 1.0) s->tickPhase -= 1.0;
    out += s->tick * (0.10f * driveSoundWave(s->tickPhase) + 0.12f * driveSoundNoise(s));
    s->tick *= s->tickDecay;
  } else {
    s->tick = 0.0f;
  }

  /* --- A knock against the stop: lower, louder, longer */
  if (s->knock > 0.001f) {
    s->knockPhase += 180.0 * dt;
    if (s->knockPhase >= 1.0) s->knockPhase -= 1.0;
    out += s->knock * (0.30f * driveSoundWave(s->knockPhase) + 0.10f * driveSoundNoise(s));
    s->knock *= s->knockDecay;
  } else {
    s->knock = 0.0f;
  }
  return out * s->level;
}

#endif
