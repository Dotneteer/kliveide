/*
 * The C64's sound output (`dev/plans/commodore/C64.md` §6.3): the SID's analog part, stage A
 * (`../../../common/wasm/sid-analog.c`: DACs, the voices' DC, the mixer, the filter, the board's output stage),
 * its voices mixed every cycle, its filter and output stage every SID_ANALOG_STEP cycles (half rate), and
 * band-limited to the host's rate (`../../../common/wasm/sid-decimator.c`, A6: a CIC, then a
 * windowed-sinc FIR). While no host rate is set (headless runs) the analog path is skipped; the digital SID is
 * not. Part of `c64.c`'s translation unit.
 *
 * The audio mixer (`common/wasm/audio-channels.c`) has the three voices as its channels: a tap per voice (its
 * level before mixing) and a heard mix with the gains, which the host plays: a second run of the analog path with
 * the gains, made only while a gain is not unity (the filter is shared by the voices, so a gain cannot be applied
 * after it). The taps are level meters: they stay averaged over each host sample.
 */

#define KLIVE_AUDIO_CHANNELS 3u
#include "../../../../common/wasm/audio-channels.c"
#include "../../../common/wasm/sid-analog.c"
#include "../../../common/wasm/sid-decimator.c"
#include "../../../common/wasm/drive-sound.c"

#define C64_AUDIO_SAMPLE_CAPACITY 2048u
/* A voice spans about 1 at full scale and volume: three of them, without their DC, about 1.5 x this */
/* The output gain per chip, matched to x64sc's level (an open sawtooth's RMS; `sid-oracle.ts`, 2026-12-01: Klive's
   was 1.74x x64sc's on the 6581 and 2.30x on the 8580 at 0.5, VICE parity) */
#define C64_SID_GAIN_6581 (0.5 / 1.74)
#define C64_SID_GAIN_8580 (0.5 / 2.30)
#define C64_SID_GAIN (c64Sid.model == SID_8580 ? C64_SID_GAIN_8580 : C64_SID_GAIN_6581)

static double c64AudioSamples[C64_AUDIO_SAMPLE_CAPACITY * 2u];
/* The heard mix the host plays: the voices with their gains (the core's own samples at unity gains) */
static double c64AudioHeardSamples[C64_AUDIO_SAMPLE_CAPACITY * 2u];
_Static_assert(C64_AUDIO_SAMPLE_CAPACITY <= KLIVE_AUDIO_TAP_CAPACITY, "The audio taps are smaller than the sample buffer");
static uint32_t c64AudioSampleCount;
static uint32_t c64AudioSampleRate;
static uint32_t c64AudioOverflows;
/* Cycles per host sample, and the next sample's time in cycles from the frame's start */
static double c64AudioSampleLength;
static double c64AudioNextSample;
static uint32_t c64AudioCycleInFrame;
/* 2: the VIC finished a frame (the host reads its samples after the run returns); 1: the host has had them, the
   next cycle starts the new frame's buffer. A run export moves 2 to 1 as it starts (`c64AudioTakeFrame`), never a
   cycle: the cycles `c64FinishInstruction` runs past the frame's end go into the frame the host is about to read */
static uint8_t c64AudioNewFrame;
/* The voices' taps, summed since the last sample (kept whole: the build script's volatile list names it, T9a) */
static double c64AudioTapAccumulated[3] __attribute__((used));
static uint32_t c64AudioAccumulatedCycles;
/* (`used`: kept whole for the build script's volatile list, T9a) */
static SidAnalog c64SidAnalog __attribute__((used));
static SidAnalog c64SidAnalogHeard __attribute__((used));
/* The analog step (`SID_ANALOG_STEP`): the voices' direct and filtered levels summed over it, the cycles into it,
   and the last step's output, held for the decimator until the next */
static float c64AudioDirectSum, c64AudioFilterSum, c64AudioHeardDirectSum, c64AudioHeardFilterSum;
static uint32_t c64AudioStep;
static float c64AudioHeld, c64AudioHeardHeld;
/* The analog path's output and the heard mix's, band-limited */
static SidDecimator c64SidDecimator;
static SidDecimator c64SidDecimatorHeard;
/* Drive 8's motor and stepper sounds (`drive-sound.c`, step 7k): off unless the host sets a level */
static DriveSound c64DriveSound;

/* Drive 8's sound for one host sample (0 while it is off the bus or the sounds are off) */
static inline float c64DriveSoundSample(void) {
  const uint8_t on = c64Drive8Attached;
  const uint8_t pins = on ? via6522PinsB(&c64Drive8.via2) : 0;
  return driveSoundSample(&c64DriveSound, c64AudioSampleRate, (uint8_t)(on && c64Drive8.head.motor), (uint8_t)(pins & 3u),
                          c64Drive8.head.halfTrack);
}

/* A host sample, `late` cycles (0..1) before the end of the current cycle */
static void C64_NOINLINE c64AudioEmitSample(float late) {
  const double cycles = c64AudioAccumulatedCycles ? (double)c64AudioAccumulatedCycles : 1.0;
  int16_t *tap = kliveAudioTapRow(c64AudioSampleCount);
  for (int i = 0; i < 3; i++) {
    if (tap) tap[i] = kliveAudioTapWord(c64AudioTapAccumulated[i] / cycles * C64_SID_GAIN);
    c64AudioTapAccumulated[i] = 0.0;
  }
  c64AudioAccumulatedCycles = 0;
  double out = sidDecimatorOutput(&c64SidDecimator, late) * C64_SID_GAIN;
  double heard = kliveAudioGainsUnity ? out : sidDecimatorOutput(&c64SidDecimatorHeard, late) * C64_SID_GAIN;
  /* --- Drive 8's mechanics, beside the SID in both mixes */
  const double drive = c64DriveSoundSample();
  out += drive;
  heard += drive;
  if (out > 1.0) out = 1.0;
  if (out < -1.0) out = -1.0;
  heard = kliveAudioGainsUnity ? out : kliveAudioClamp(heard);
  if (c64AudioSampleCount < C64_AUDIO_SAMPLE_CAPACITY) {
    c64AudioSamples[c64AudioSampleCount * 2u] = out;
    c64AudioSamples[c64AudioSampleCount * 2u + 1u] = out;
    c64AudioHeardSamples[c64AudioSampleCount * 2u] = heard;
    c64AudioHeardSamples[c64AudioSampleCount * 2u + 1u] = heard;
    c64AudioSampleCount++;
  } else {
    c64AudioOverflows++;
  }
  c64AudioNextSample += c64AudioSampleLength;
}

/* The first cycle after the host took a frame's samples */
static inline void c64AudioStartFrame(void) {
  if (c64AudioNewFrame == 1) {
    /* --- The host took the last frame's samples: a new buffer, times from the new frame's start */
    c64AudioNewFrame = 0;
    c64AudioSampleCount = 0;
    c64AudioNextSample -= (double)c64AudioCycleInFrame;
    c64AudioCycleInFrame = 0;
  }
}

/* One cycle, after the SID's clock: the voices' levels, and a sample when its time has come */
static inline void c64AudioCycle(void) {
  if (c64AudioSampleLength <= 0.0) return;
  c64AudioStartFrame();
  /* --- The voices every cycle; the filter and output stage once a step, on the step's average */
  float direct, filterIn;
  sidAnalogVoices(&c64Sid, &c64SidAnalog, 0, &direct, &filterIn);
  c64AudioDirectSum += direct;
  c64AudioFilterSum += filterIn;
  if (!kliveAudioGainsUnity) {
    const float gains[3] = {(float)kliveAudioChannelGain[0], (float)kliveAudioChannelGain[1], (float)kliveAudioChannelGain[2]};
    sidAnalogVoices(&c64Sid, &c64SidAnalogHeard, gains, &direct, &filterIn);
    c64AudioHeardDirectSum += direct;
    c64AudioHeardFilterSum += filterIn;
  }
  if (++c64AudioStep >= SID_ANALOG_STEP) {
    const float scale = 1.0f / (float)SID_ANALOG_STEP;
    c64AudioStep = 0;
    c64AudioHeld = sidAnalogFilter(&c64Sid, &c64SidAnalog, c64AudioDirectSum * scale, c64AudioFilterSum * scale);
    c64AudioDirectSum = c64AudioFilterSum = 0.0f;
    if (!kliveAudioGainsUnity) {
      c64AudioHeardHeld = sidAnalogFilter(&c64Sid, &c64SidAnalogHeard, c64AudioHeardDirectSum * scale, c64AudioHeardFilterSum * scale);
    }
    c64AudioHeardDirectSum = c64AudioHeardFilterSum = 0.0f;
  }
  sidDecimatorPush(&c64SidDecimator, c64AudioHeld);
  if (!kliveAudioGainsUnity) sidDecimatorPush(&c64SidDecimatorHeard, c64AudioHeardHeld);
  for (int i = 0; i < 3; i++) c64AudioTapAccumulated[i] += c64SidAnalog.voice[i];
  c64AudioAccumulatedCycles++;
  c64AudioCycleInFrame++;
  if ((double)c64AudioCycleInFrame >= c64AudioNextSample) c64AudioEmitSample((float)((double)c64AudioCycleInFrame - c64AudioNextSample));
}

/* The next sample's cycle in the frame: its time rounded up */
static inline uint32_t c64AudioDueCycle(void) {
  const double next = c64AudioNextSample;
  if (next <= 0.0) return 0;
  const uint32_t whole = (uint32_t)next;
  return whole + ((double)whole < next ? 1u : 0u);
}

/* A chunk's buffers. Statics, not locals: a state file keeps the C stack's stale bytes, and these depend on the
   host's sound settings; as statics they are on the build script's volatile list (T9a; `used` keeps them whole) */
static struct {
  uint16_t wave[3][SID_CHUNK];
  uint8_t envelope[3][SID_CHUNK];
  float level[3][SID_CHUNK], direct[SID_CHUNK], filterIn[SID_CHUNK], heardDirect[SID_CHUNK], heardFilterIn[SID_CHUNK];
} c64SidChunk __attribute__((used));

/* The cycles of a `sidRunChunk`, as `c64AudioCycle` takes them one by one: the same sums in the same order. The SID's
   registers hold through a chunk (a write ends it) */
static void c64AudioChunk(uint32_t n) {
  c64AudioStartFrame();
  if (!sidDacsReady[c64Sid.model]) sidBuildDacs(c64Sid.model);
  const SidDacs *dacs = &sidDacs[c64Sid.model];
  const float dc = dacs->voiceDc, zero = dacs->waveZero;
  const int unity = kliveAudioGainsUnity;
  uint16_t(*const wave)[SID_CHUNK] = c64SidChunk.wave;
  uint8_t(*const envelope)[SID_CHUNK] = c64SidChunk.envelope;
  float(*const level)[SID_CHUNK] = c64SidChunk.level;
  float *const direct = c64SidChunk.direct, *const filterIn = c64SidChunk.filterIn;
  float *const heardDirect = c64SidChunk.heardDirect, *const heardFilterIn = c64SidChunk.heardFilterIn;
  for (uint32_t c = 0; c < n; c++) direct[c] = filterIn[c] = 0.0f;
  if (!unity) for (uint32_t c = 0; c < n; c++) heardDirect[c] = heardFilterIn[c] = 0.0f;
  for (int i = 0; i < 3; i++) {
    /* --- FILT sends the voice to the filter, 3OFF takes an unrouted voice 3 off the direct path */
    const int routed = (c64Sid.resFilt >> i) & 1;
    float *to = routed ? filterIn : direct;
    const int heard = routed || !(i == 2 && (c64Sid.modeVol & 0x80u));
    for (uint32_t c = 0; c < n; c++) {
      const float l = dc + (dacs->wave[wave[i][c] & 0x0FFFu] - zero) * dacs->envelope[envelope[i][c]];
      level[i][c] = l;
      if (heard) to[c] += l;
    }
    if (unity || !heard) continue;
    const float gain = (float)kliveAudioChannelGain[i];
    to = routed ? heardFilterIn : heardDirect;
    for (uint32_t c = 0; c < n; c++) to[c] += level[i][c] * gain;
  }
  SidAnalog analog = c64SidAnalog;
  const float scale = 1.0f / (float)SID_ANALOG_STEP;
  float directSum = c64AudioDirectSum, filterSum = c64AudioFilterSum;
  uint32_t step = c64AudioStep;
  /* --- The held level as the decimator's integer: made once a step, pushed every cycle */
  uint32_t word = sidDecimatorWord(c64AudioHeld), heardWord = sidDecimatorWord(c64AudioHeardHeld);
  /* --- A sample is due in the first cycle at or past its time */
  uint32_t due = c64AudioDueCycle();
  /* --- The meters' sums, in locals between two samples */
  double tap0 = c64AudioTapAccumulated[0], tap1 = c64AudioTapAccumulated[1], tap2 = c64AudioTapAccumulated[2];
  uint32_t cycleInFrame = c64AudioCycleInFrame, sampleFrom = cycleInFrame;
  for (uint32_t c = 0; c < n; c++) {
    directSum += direct[c];
    filterSum += filterIn[c];
    if (!unity) {
      c64AudioHeardDirectSum += heardDirect[c];
      c64AudioHeardFilterSum += heardFilterIn[c];
    }
    if (++step >= SID_ANALOG_STEP) {
      step = 0;
      c64AudioHeld = sidAnalogFilter(&c64Sid, &analog, directSum * scale, filterSum * scale);
      word = sidDecimatorWord(c64AudioHeld);
      directSum = filterSum = 0.0f;
      if (!unity) {
        c64AudioHeardHeld = sidAnalogFilter(&c64Sid, &c64SidAnalogHeard, c64AudioHeardDirectSum * scale, c64AudioHeardFilterSum * scale);
        heardWord = sidDecimatorWord(c64AudioHeardHeld);
      }
      c64AudioHeardDirectSum = c64AudioHeardFilterSum = 0.0f;
    }
    sidDecimatorPushWord(&c64SidDecimator, word);
    if (!unity) sidDecimatorPushWord(&c64SidDecimatorHeard, heardWord);
    tap0 += level[0][c];
    tap1 += level[1][c];
    tap2 += level[2][c];
    if (++cycleInFrame >= due) {
      c64AudioTapAccumulated[0] = tap0;
      c64AudioTapAccumulated[1] = tap1;
      c64AudioTapAccumulated[2] = tap2;
      c64AudioAccumulatedCycles += cycleInFrame - sampleFrom;
      sampleFrom = cycleInFrame;
      c64AudioEmitSample((float)((double)cycleInFrame - c64AudioNextSample));
      tap0 = tap1 = tap2 = 0.0; /* taken by the sample */
      due = c64AudioDueCycle();
    }
  }
  c64AudioTapAccumulated[0] = tap0;
  c64AudioTapAccumulated[1] = tap1;
  c64AudioTapAccumulated[2] = tap2;
  c64AudioAccumulatedCycles += cycleInFrame - sampleFrom;
  c64AudioCycleInFrame = cycleInFrame;
  c64AudioDirectSum = directSum;
  c64AudioFilterSum = filterSum;
  c64AudioStep = step;
  for (int i = 0; i < 3; i++) analog.voice[i] = c64SidAnalogHeard.voice[i] = level[i][n - 1u];
  c64SidAnalog = analog;
}

/*
 * Runs the cycles a lazily run SID owes, and their sound (`c64Cycle`; the core README, "Speed"): before the CPU or a
 * peek touches a SID register, before a frame's samples close and before a run returns to the host
 */
static C64_NOINLINE void c64SidRunOwed(void) {
  uint32_t owed = c64Sid.owed;
  c64Sid.owed = 0;
  while (owed) {
    if (!sidChunkable(&c64Sid)) {
      sidClock(&c64Sid);
      c64AudioCycle();
      owed--;
      continue;
    }
    const uint32_t n = owed < SID_CHUNK ? owed : SID_CHUNK;
    sidRunChunk(&c64Sid, n, c64SidChunk.wave, c64SidChunk.envelope);
    if (c64AudioSampleLength > 0.0) c64AudioChunk(n);
    owed -= n;
  }
}
static inline void c64SidSync(void) {
  if (c64Sid.owed) c64SidRunOwed();
}

/* The VIC finished a frame: its samples stay until the host's next run (`c64AudioTakeFrame`) */
static inline void c64AudioFrameCompleted(void) { c64AudioNewFrame = 2; }

/* A run export starts: the host has read the finished frame's samples, the next cycle starts a new buffer */
static inline void c64AudioTakeFrame(void) {
  if (c64AudioNewFrame == 2) c64AudioNewFrame = 1;
}

static void c64AudioReset(void) {
  c64AudioSampleCount = 0;
  c64AudioCycleInFrame = 0;
  c64AudioNewFrame = 0;
  c64AudioNextSample = c64AudioSampleLength;
  for (int i = 0; i < 3; i++) c64AudioTapAccumulated[i] = 0.0;
  c64AudioAccumulatedCycles = 0;
  sidAnalogConfigure(c64CpuHz / SID_ANALOG_STEP, sidFilterBias); /* the bias is a host setting: a reset keeps it */
  c64AudioDirectSum = c64AudioFilterSum = c64AudioHeardDirectSum = c64AudioHeardFilterSum = 0.0f;
  c64AudioStep = 0;
  c64AudioHeld = c64AudioHeardHeld = 0.0f;
  sidDecimatorConfigure(c64CpuHz, c64AudioSampleRate);
  sidAnalogReset(&c64SidAnalog);
  sidAnalogReset(&c64SidAnalogHeard);
  sidDecimatorReset(&c64SidDecimator);
  sidDecimatorReset(&c64SidDecimatorHeard);
  driveSoundReset(&c64DriveSound); /* the level is a host setting: a reset keeps it */
}

/* The host's sample rate and the DC filter's coefficient (`exp(-2 * pi * 1.4 / rate)`); 0 stops the samples */
void c64SetAudioSampleRate(uint32_t rate, double dcAlpha) {
  c64AudioSampleRate = rate;
  c64AudioSampleLength = rate ? (double)c64CpuHz / (double)rate : 0.0;
  (void)dcAlpha; /* unused: the board's output stage is the high-pass */
  c64AudioNextSample = (double)c64AudioCycleInFrame + c64AudioSampleLength;
  sidDecimatorConfigure(c64CpuHz, rate);
}

/* Drive 8's motor and head sounds, a host setting in thousandths of the default loudness: 0 turns them off */
void c64SetDriveSound(uint32_t milli) { driveSoundSetLevel(&c64DriveSound, milli); }
uint32_t c64GetDriveSound(void) { return (uint32_t)(c64DriveSound.level * 1000.0f + 0.5f); }

/* What the host plays: the audio mixer's heard mix (the core's own samples while every gain is unity) */
uint32_t c64AudioSamplesPtr(void) { return (uint32_t)(uintptr_t)c64AudioHeardSamples; }
/* The core's own samples, before the mixer's gains (tests) */
uint32_t c64AudioRawSamplesPtr(void) { return (uint32_t)(uintptr_t)c64AudioSamples; }
/* The audio mixer (`common/wasm/audio-channels.c`) */
void c64AudioSetChannelGain(uint32_t channel, uint32_t milli) { kliveAudioSetChannelGainMilli(channel, milli); }
uint32_t c64AudioGetChannelGain(uint32_t channel) { return kliveAudioGetChannelGainMilli(channel); }
void c64AudioSetTapsEnabled(uint32_t enabled) { kliveAudioSetTapsEnabled(enabled); }
uint32_t c64AudioTapsPtr(void) { return (uint32_t)(uintptr_t)kliveAudioTaps; }
uint32_t c64GetAudioChannelCount(void) { return KLIVE_AUDIO_CHANNELS; }
uint32_t c64GetAudioSampleCapacity(void) { return C64_AUDIO_SAMPLE_CAPACITY; }
uint32_t c64GetAudioSampleCount(void) { return c64AudioSampleCount; }
uint32_t c64GetAudioSampleRate(void) { return c64AudioSampleRate; }
uint32_t c64GetAudioOverflows(void) { return c64AudioOverflows; }
/* The 6581 filter curve's bias (`sid-analog.c`, D-A2): -1..1 in thousandths, its midpoint 0.15 per unit */
void c64SetSidFilterBias(int32_t milli) { sidAnalogConfigure(c64CpuHz / SID_ANALOG_STEP, (float)milli / 1000.0f); }

/* The 6581's filter (`sid-analog.c`, SID_STAGE_B.md): 1 the non-linear model, 0 stage A's linear filter */
void c64SetSidFilterQuality(uint32_t accurate) { sidFilterAccurate = accurate ? 1 : 0; }
/* The host settings back, for tests: the filter's quality, and the bias in thousandths */
uint32_t c64GetSidFilterQuality(void) { return sidFilterAccurate; }
int32_t c64GetSidFilterBias(void) { return (int32_t)(sidFilterBias * 1000.0f + (sidFilterBias < 0.0f ? -0.5f : 0.5f)); }

/* The SID's DACs (`sid-analog.c`), for tests: `kind` 0 the waveform DAC (n 0-4095), 1 the envelope DAC (0-255) */
double c64GetSidDac(uint32_t model, uint32_t kind, uint32_t n) {
  const uint8_t m = model ? SID_8580 : SID_6581;
  if (!sidDacsReady[m]) sidBuildDacs(m);
  return kind ? sidDacs[m].envelope[n & 0xFFu] : sidDacs[m].wave[n & 0xFFFu];
}
