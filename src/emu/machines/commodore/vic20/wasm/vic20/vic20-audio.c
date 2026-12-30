/*
 * The VIC-20's sound (`dev/plans/commodore/VIC20.md` §3, step 9f): the VIC's three voices and noise, the volume, the
 * output's filter, and the way to the host's rate. Klive's own code, written from `dev/research/commodore/VIC20.md`
 * §2.7; its constants were measured on xvic 3.9 (`dev/scripts/vic20-sound-oracle.ts`). Part of `vic20.c`'s unit.
 *
 * - **The generators are machine state** and run every cycle, whether or not a host listens.
 * - **The rest is output only** (the build script's volatile list names it) and is skipped while no host rate is set:
 *   the level, the board's filter once a cycle, then `sid-decimator.c`'s band-limiting. The audio mixer
 *   (`common/wasm/audio-channels.c`) has the four voices as its channels. A gain cannot be applied after the mix, whose
 *   curve bends, so the heard mix is a second run of the path, made only while a gain is not unity.
 */

#define KLIVE_AUDIO_CHANNELS 4u
#include "../../../../common/wasm/audio-channels.c"
#include "../../../common/wasm/sid-decimator.c"

/* ------------------------------------------------------------------------------------------------
 * The generators (VIC20 §2.7)
 * ---------------------------------------------------------------------------------------------- */

/*
 * A voice is a 7-bit counter and an 8-bit ring. The counter counts up to $7F, then reloads the register's value plus one
 * and moves the ring: 127 less the value steps, 128 for $7F. The ring takes the inverse of the bit that leaves it, or 0
 * while the voice is off; its bit 0 is the output. Eight highs, eight lows, unless the on bit was played with in time
 * (viznut's waveforms). The noise's counter runs twice as fast as the highest voice's and moves a 16-bit register, whose
 * bit 0 moves the noise's ring each time it falls.
 */
typedef struct Vic20Sound {
  uint8_t clock;      /* counts cycles, for the voices' dividers: 16, 8, 4 and the noise's 2 */
  uint8_t counter[4]; /* the low, middle and high voice, the noise */
  uint8_t ring[4];
  uint16_t noise;
} Vic20Sound;
static Vic20Sound vic20Sound;

static inline void vic20RingStep(uint32_t voice) {
  const uint8_t ring = vic20Sound.ring[voice];
  const uint8_t on = vic20Vic.reg[0xA + voice] >> 7;
  vic20Sound.ring[voice] = (uint8_t)((ring << 1) | (on & (ring >> 7 ^ 1u)));
}

/* Whether the counter ran out */
static inline uint8_t vic20CounterStep(uint32_t voice) {
  if (vic20Sound.counter[voice] < 0x7Fu) {
    vic20Sound.counter[voice]++;
    return 0;
  }
  vic20Sound.counter[voice] = (uint8_t)((vic20Vic.reg[0xA + voice] + 1u) & 0x7Fu);
  return 1;
}

/* One cycle */
static inline void vic20SoundTick(void) {
  const uint8_t clock = ++vic20Sound.clock;
  if (clock & 1u) return;
  if (vic20CounterStep(3)) {
    const uint16_t n = vic20Sound.noise;
    const uint16_t in = (uint16_t)(((n >> 3) ^ (n >> 12) ^ (n >> 14) ^ (n >> 15) ^ 1u) & (vic20Vic.reg[0xD] >> 7));
    vic20Sound.noise = (uint16_t)((n << 1) | in);
    if ((n & 1u) && !in) vic20RingStep(3);
  }
  if (clock & 3u) return;
  if (vic20CounterStep(2)) vic20RingStep(2);
  if (clock & 7u) return;
  if (vic20CounterStep(1)) vic20RingStep(1);
  if (clock & 15u) return;
  if (vic20CounterStep(0)) vic20RingStep(0);
}

/* ------------------------------------------------------------------------------------------------
 * The output
 * ---------------------------------------------------------------------------------------------- */

/*
 * The level before the filter: the voices that are high, and a little more, times the volume, on a curve that bends as it
 * gets loud. So a volume change is heard with no voice on, and three loud voices are hardly louder than two. The three
 * constants and the curve's form are Klive's own fit to the levels xvic 3.9 plays: a voice's swing within 1.5 dB at every
 * volume from 3 up. 1.0 is xvic's full scale
 */
#define VIC20_LEVEL_IDLE (1.35f / 7.0f) /* with no voice high, of one voice's */
#define VIC20_LEVEL_VOICE (7.0f * 154.0f / 32768.0f)
#define VIC20_LEVEL_LIMIT (30250.0f / 32768.0f)
static inline float vic20Curve(float voicesTimesVolume) {
  const float linear = voicesTimesVolume * VIC20_LEVEL_VOICE;
  const float bend = linear * (1.0f / VIC20_LEVEL_LIMIT);
  return linear / __builtin_sqrtf(__builtin_sqrtf(1.0f + bend * bend * bend * bend));
}

/* The board's filter between the VIC and the audio socket: a low-pass at 0.1 ms (1.6 kHz) and a high-pass at 1 ms */
#define VIC20_LOWPASS_SECONDS 1e-4
#define VIC20_HIGHPASS_SECONDS 1e-3

typedef struct Vic20Output {
  float level, low, dc; /* the level, after the low-pass, and the slow part the high-pass takes away */
  SidDecimator decimator;
} Vic20Output;

#define VIC20_AUDIO_SAMPLE_CAPACITY 2048u
_Static_assert(VIC20_AUDIO_SAMPLE_CAPACITY <= KLIVE_AUDIO_TAP_CAPACITY, "The audio taps are smaller than the sample buffer");
/* `used`: each stays whole under its own name for the build script's volatile list (`dev/ai/wasm-core-debug.md` T9a) */
#define VIC20_OUTPUT_STATE static __attribute__((used))
VIC20_OUTPUT_STATE Vic20Output vic20Output, vic20OutputHeard;
VIC20_OUTPUT_STATE float vic20LowpassStep, vic20HighpassStep;
/* The volume and the voices' bits the levels were made for; above 0xFF: make them again */
VIC20_OUTPUT_STATE uint32_t vic20LevelFor;
VIC20_OUTPUT_STATE float vic20TapLevel[4];
VIC20_OUTPUT_STATE double vic20TapSum[4];
VIC20_OUTPUT_STATE uint32_t vic20TapCycles;
/* What the host plays, and the core's own samples before the mixer's gains: [left, right] pairs */
VIC20_OUTPUT_STATE double vic20AudioHeardSamples[VIC20_AUDIO_SAMPLE_CAPACITY * 2u];
VIC20_OUTPUT_STATE double vic20AudioSamples[VIC20_AUDIO_SAMPLE_CAPACITY * 2u];
VIC20_OUTPUT_STATE uint32_t vic20AudioSampleCount;
VIC20_OUTPUT_STATE uint32_t vic20AudioSampleRate;
VIC20_OUTPUT_STATE uint32_t vic20AudioOverflows;
/* Cycles per host sample, and the next sample's time in cycles from the buffer's start */
VIC20_OUTPUT_STATE double vic20AudioSampleLength, vic20AudioNextSample;
VIC20_OUTPUT_STATE uint32_t vic20AudioCycleInFrame;
/* As `c64AudioNewFrame`: 2 a frame ended, its samples wait for the host; 1 the host had them, the next cycle starts anew */
VIC20_OUTPUT_STATE uint8_t vic20AudioNewFrame;

static inline void vic20AudioTakeFrame(void) {
  if (vic20AudioNewFrame == 2) vic20AudioNewFrame = 1;
}
static inline void vic20AudioFrameCompleted(void) { vic20AudioNewFrame = 2; }

static __attribute__((noinline)) void vic20MakeLevels(uint32_t bits, uint32_t volume) {
  float mix = VIC20_LEVEL_IDLE, heard = VIC20_LEVEL_IDLE;
  for (uint32_t i = 0; i < 4u; i++) {
    const float high = (bits >> i) & 1u ? 1.0f : 0.0f;
    mix += high;
    heard += high * (float)kliveAudioChannelGain[i];
    vic20TapLevel[i] = vic20Curve(high * (float)volume);
  }
  vic20Output.level = vic20Curve(mix * (float)volume);
  vic20OutputHeard.level = vic20Curve(heard * (float)volume);
}

static inline void vic20OutputCycle(Vic20Output *o) {
  o->low += (o->level - o->low) * vic20LowpassStep;
  o->dc += (o->low - o->dc) * vic20HighpassStep;
  sidDecimatorPush(&o->decimator, o->low - o->dc);
}

/* A host sample, `late` cycles (0..1) before the end of the current cycle */
static __attribute__((noinline)) void vic20EmitSample(float late) {
  int16_t *tap = kliveAudioTapRow(vic20AudioSampleCount);
  for (uint32_t i = 0; i < 4u; i++) {
    if (tap) tap[i] = kliveAudioTapWord(vic20TapSum[i] / (double)vic20TapCycles);
    vic20TapSum[i] = 0.0;
  }
  vic20TapCycles = 0;
  const double drive = vic20DriveSoundSample(); /* drive 8's mechanics, beside the VIC in both mixes */
  const double out = kliveAudioClamp(sidDecimatorOutput(&vic20Output.decimator, late) + drive);
  const double heard = kliveAudioGainsUnity ? out : kliveAudioClamp(sidDecimatorOutput(&vic20OutputHeard.decimator, late) + drive);
  if (vic20AudioSampleCount < VIC20_AUDIO_SAMPLE_CAPACITY) {
    const uint32_t at = vic20AudioSampleCount++ * 2u;
    vic20AudioSamples[at] = vic20AudioSamples[at + 1u] = out;
    vic20AudioHeardSamples[at] = vic20AudioHeardSamples[at + 1u] = heard;
  } else {
    vic20AudioOverflows++;
  }
  vic20AudioNextSample += vic20AudioSampleLength;
}

/* One cycle of the output, after the generators' */
static inline void vic20AudioCycle(void) {
  if (vic20AudioSampleLength <= 0.0) return;
  if (vic20AudioNewFrame == 1) {
    /* --- The host took the last frame's samples: a new buffer, times from the new frame's start */
    vic20AudioNewFrame = 0;
    vic20AudioSampleCount = 0;
    vic20AudioNextSample -= (double)vic20AudioCycleInFrame;
    vic20AudioCycleInFrame = 0;
  }
  const uint8_t *ring = vic20Sound.ring;
  const uint32_t bits = (ring[0] & 1u) | (ring[1] & 1u) << 1 | (ring[2] & 1u) << 2 | (ring[3] & 1u) << 3;
  const uint32_t volume = vic20Vic.reg[0xE] & 0x0Fu;
  const uint32_t levelFor = bits << 4 | volume;
  if (levelFor != vic20LevelFor) {
    vic20LevelFor = levelFor;
    vic20MakeLevels(bits, volume);
  }
  vic20OutputCycle(&vic20Output);
  if (!kliveAudioGainsUnity) vic20OutputCycle(&vic20OutputHeard);
  if (kliveAudioTapsEnabled) {
    for (uint32_t i = 0; i < 4u; i++) vic20TapSum[i] += vic20TapLevel[i];
  }
  vic20TapCycles++;
  if ((double)++vic20AudioCycleInFrame >= vic20AudioNextSample) {
    vic20EmitSample((float)((double)vic20AudioCycleInFrame - vic20AudioNextSample));
  }
}

static void vic20OutputReset(Vic20Output *o) {
  o->level = o->low = o->dc = 0.0f;
  sidDecimatorReset(&o->decimator);
}

/* Power on. The host's settings stay: the rate, the gains, the drive sounds' level */
static void vic20AudioReset(void) {
  vic20Sound.clock = 0;
  vic20Sound.noise = 0;
  for (uint32_t i = 0; i < 4u; i++) {
    vic20Sound.counter[i] = vic20Sound.ring[i] = 0;
    vic20TapSum[i] = 0.0;
  }
  vic20TapCycles = 0;
  vic20OutputReset(&vic20Output);
  vic20OutputReset(&vic20OutputHeard);
  vic20LevelFor = 0x100u;
  vic20AudioSampleCount = 0;
  vic20AudioCycleInFrame = 0;
  vic20AudioNewFrame = 0;
  vic20AudioNextSample = vic20AudioSampleLength;
  vic20LowpassStep = (float)(1.0 - driveSoundExp(-1.0 / (VIC20_LOWPASS_SECONDS * (double)vic20GetCpuHz())));
  vic20HighpassStep = (float)(1.0 - driveSoundExp(-1.0 / (VIC20_HIGHPASS_SECONDS * (double)vic20GetCpuHz())));
  sidDecimatorConfigure(vic20GetCpuHz(), vic20AudioSampleRate);
  driveSoundReset(&vic20DriveSound);
}

/* The host's sample rate; 0 stops the samples. `dcAlpha` is the C64's signature: the board's own high-pass does its work */
void vic20SetAudioSampleRate(uint32_t rate, double dcAlpha) {
  (void)dcAlpha;
  vic20AudioSampleRate = rate;
  vic20AudioSampleLength = rate ? (double)vic20GetCpuHz() / (double)rate : 0.0;
  vic20AudioNextSample = (double)vic20AudioCycleInFrame + vic20AudioSampleLength;
  sidDecimatorConfigure(vic20GetCpuHz(), rate);
}

void vic20SetDriveSound(uint32_t milli) { driveSoundSetLevel(&vic20DriveSound, milli); }
uint32_t vic20GetDriveSound(void) { return (uint32_t)(vic20DriveSound.level * 1000.0f + 0.5f); }

/* What the host plays, and the core's own samples (tests) */
uint32_t vic20AudioSamplesPtr(void) { return (uint32_t)(uintptr_t)vic20AudioHeardSamples; }
uint32_t vic20AudioRawSamplesPtr(void) { return (uint32_t)(uintptr_t)vic20AudioSamples; }
/* The audio mixer (`common/wasm/audio-channels.c`) */
void vic20AudioSetChannelGain(uint32_t channel, uint32_t milli) {
  kliveAudioSetChannelGainMilli(channel, milli);
  vic20LevelFor = 0x100u;
}
uint32_t vic20AudioGetChannelGain(uint32_t channel) { return kliveAudioGetChannelGainMilli(channel); }
void vic20AudioSetTapsEnabled(uint32_t enabled) { kliveAudioSetTapsEnabled(enabled); }
uint32_t vic20AudioTapsPtr(void) { return (uint32_t)(uintptr_t)kliveAudioTaps; }
uint32_t vic20GetAudioChannelCount(void) { return KLIVE_AUDIO_CHANNELS; }
uint32_t vic20GetAudioSampleCapacity(void) { return VIC20_AUDIO_SAMPLE_CAPACITY; }
uint32_t vic20GetAudioSampleCount(void) { return vic20AudioSampleCount; }
uint32_t vic20GetAudioSampleRate(void) { return vic20AudioSampleRate; }
uint32_t vic20GetAudioOverflows(void) { return vic20AudioOverflows; }

/* A voice's ring (0-2, 3 the noise's): its bit 0 is the output */
uint32_t vic20GetVoiceRing(uint32_t voice) { return vic20Sound.ring[voice & 3u]; }
