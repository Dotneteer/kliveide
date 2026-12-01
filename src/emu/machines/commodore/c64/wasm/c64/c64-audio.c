/*
 * The C64's sound output (`dev/plans/commodore/C64.md` §6.3): the SID's simple audio path, until the analog
 * stages A and B replace it (the author's decision, 2026-12-01). Part of `c64.c`'s translation unit.
 *
 * Each cycle the three voices' levels - waveform x envelope, the waveform centred on the DAC's midpoint - are
 * added up; a host sample is their average over its interval (a box filter: it removes the worst of the
 * aliasing of a 1 MHz signal, not all of it), times the master volume, with voice 3 left out under 3OFF. The
 * filter routing ($D417) and the analog effects (the DACs' non-linearity, the filter, the DC offsets that make
 * $D418 digis audible on the 6581) are stage A's. Then a DC high-pass, as the other cores', and both sides of a
 * stereo buffer.
 *
 * The audio mixer (`common/wasm/audio-channels.c`) has the three voices as its channels: a tap per voice (its
 * level before the volume and the gain) and a heard mix with the gains, which the host plays.
 */

#define KLIVE_AUDIO_CHANNELS 3u
#include "../../../../common/wasm/audio-channels.c"

#define C64_AUDIO_SAMPLE_CAPACITY 2048u
/* The three voices at full scale and full volume reach 3 x this */
#define C64_SID_GAIN 0.25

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
/* 2: the VIC finished a frame in this cycle (the host reads the samples after it); 1: the next cycle starts
   the new frame's buffer */
static uint8_t c64AudioNewFrame;
/* The voices' levels summed since the last sample, and over how many cycles */
static double c64AudioAccumulated[3];
static uint32_t c64AudioAccumulatedCycles;
static double c64DcAlpha;
static double c64DcPrevInput, c64DcPrevOutput;
static double c64DcHeardPrevInput, c64DcHeardPrevOutput;

/* A voice's level now, -1..1: the waveform DAC's input around its midpoint times the envelope */
static inline double c64VoiceLevel(const SidVoice *v) {
  return ((double)v->waveformOutput - 2048.0) * (double)v->envelope * (1.0 / (2048.0 * 255.0));
}

static void C64_NOINLINE c64AudioEmitSample(void) {
  const double cycles = c64AudioAccumulatedCycles ? (double)c64AudioAccumulatedCycles : 1.0;
  const double volume = (double)(c64Sid.modeVol & 0x0Fu) / 15.0 * C64_SID_GAIN;
  double raw = 0.0, heardRaw = 0.0;
  int16_t *tap = kliveAudioTapRow(c64AudioSampleCount);
  for (int i = 0; i < 3; i++) {
    const double level = c64AudioAccumulated[i] / cycles;
    c64AudioAccumulated[i] = 0.0;
    if (tap) tap[i] = kliveAudioTapWord(level);
    /* --- 3OFF takes voice 3 off the direct path only (SID §1.7) */
    if (i == 2 && (c64Sid.modeVol & 0x80u)) continue;
    raw += level * volume;
    heardRaw += level * volume * kliveAudioChannelGain[i];
  }
  c64AudioAccumulatedCycles = 0;
  double out = raw - c64DcPrevInput + c64DcAlpha * c64DcPrevOutput;
  c64DcPrevInput = raw;
  c64DcPrevOutput = out;
  double heard = heardRaw - c64DcHeardPrevInput + c64DcAlpha * c64DcHeardPrevOutput;
  c64DcHeardPrevInput = heardRaw;
  c64DcHeardPrevOutput = heard;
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

/* One cycle, after the SID's clock: the voices' levels, and a sample when its time has come */
static inline void c64AudioCycle(void) {
  if (c64AudioSampleLength <= 0.0) return;
  if (c64AudioNewFrame == 1) {
    /* --- The host took the last frame's samples: a new buffer, times from the new frame's start */
    c64AudioNewFrame = 0;
    c64AudioSampleCount = 0;
    c64AudioNextSample -= (double)c64AudioCycleInFrame;
    c64AudioCycleInFrame = 0;
  }
  for (int i = 0; i < 3; i++) c64AudioAccumulated[i] += c64VoiceLevel(&c64Sid.voice[i]);
  c64AudioAccumulatedCycles++;
  c64AudioCycleInFrame++;
  if ((double)c64AudioCycleInFrame >= c64AudioNextSample) c64AudioEmitSample();
  if (c64AudioNewFrame == 2) c64AudioNewFrame = 1;
}

/* The VIC finished a frame: the next cycle starts the next frame's samples */
static inline void c64AudioFrameCompleted(void) { c64AudioNewFrame = 2; }

static void c64AudioReset(void) {
  c64AudioSampleCount = 0;
  c64AudioCycleInFrame = 0;
  c64AudioNewFrame = 0;
  c64AudioNextSample = c64AudioSampleLength;
  for (int i = 0; i < 3; i++) c64AudioAccumulated[i] = 0.0;
  c64AudioAccumulatedCycles = 0;
  c64DcPrevInput = c64DcPrevOutput = 0.0;
  c64DcHeardPrevInput = c64DcHeardPrevOutput = 0.0;
}

/* The host's sample rate and the DC filter's coefficient (`exp(-2 * pi * 1.4 / rate)`); 0 stops the samples */
void c64SetAudioSampleRate(uint32_t rate, double dcAlpha) {
  c64AudioSampleRate = rate;
  c64AudioSampleLength = rate ? (double)c64CpuHz / (double)rate : 0.0;
  c64DcAlpha = dcAlpha;
  c64AudioNextSample = (double)c64AudioCycleInFrame + c64AudioSampleLength;
}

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
