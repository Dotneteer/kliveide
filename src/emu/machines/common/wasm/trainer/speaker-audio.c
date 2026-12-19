/*
 * A one-bit speaker, shared by the trainer boards (the Southern Cross, the TEC-1; `dev/plans/TEC1_PLAN.md`
 * §4). A port bit drives a transistor that switches a magnetic transducer, with no filter. The level is the
 * bit: 1 while it is set, 0 while it is clear, averaged over each host sample, then a DC high-pass (its
 * coefficient from the host - `exp` is not available here) and a clamp, as the HT-1080Z's beeper
 * (`ht1080z-audio.c`).
 *
 * Time: the sample schedule counts in the frame's tacts, so nothing wraps; at the end of a frame every
 * absolute point moves back by the frame's length (`spkEndFrame`). The sample length in CPU tacts follows
 * the clock and the multiplier, so the samples keep their real-time rate.
 *
 * The audio mixer (`common/wasm/audio-channels.c`): one source, slot 0, the speaker.
 *
 * The including core defines, before including this file:
 *   SPK_EXPORT_PREFIX          its export prefix (`<prefix>SetAudioSampleRate`, `<prefix>AudioSamplesPtr` ...)
 *   SPK_FRAME_TACTS()          the current frame's tact counter
 *   SPK_CLOCK_HZ()             the CPU clock now, in Hz
 *   SPK_CLOCK_MULTIPLIER()     the IDE's clock multiplier
 *   SPK_NOINLINE               its no-inline attribute
 *
 * Every other name here is `spk*` (and the mixer's `kliveAudio*`): one core includes one speaker.
 */

#ifndef SPK_EXPORT_PREFIX
#error "Define SPK_EXPORT_PREFIX before including speaker-audio.c"
#endif

#define SPK_PASTE2(a, b) a##b
#define SPK_PASTE(a, b) SPK_PASTE2(a, b)
#define SPK_EXPORT(name) SPK_PASTE(SPK_EXPORT_PREFIX, name)

#define SPK_SAMPLE_CAPACITY 2048u
#define SPK_EPSILON 1.0e-7
/* A full swing of the speaker bit against the mixer's scale: as the HT-1080Z's beeper */
#define SPK_GAIN 0.5

#define KLIVE_AUDIO_CHANNELS 1u
#include "../audio-channels.c"
#define SPK_CH_SPEAKER 0u

static double spkSamples[SPK_SAMPLE_CAPACITY * 2u];
/* The audio mixer's heard mix, which the host plays (volatile): the core's own samples at unity */
static double spkHeardSamples[SPK_SAMPLE_CAPACITY * 2u];
_Static_assert(SPK_SAMPLE_CAPACITY <= KLIVE_AUDIO_TAP_CAPACITY, "The audio taps are smaller than the sample buffer");
static uint32_t spkSampleCount;
static uint32_t spkSampleRate;
static uint32_t spkOverflows;
static double spkSampleLength;
static double spkNextSampleTact;
static double spkDcAlpha;
static double spkDcPrevInput;
static double spkDcPrevOutput;

/* The speaker: its level now (0 or 1), and its level integrated since the last sample */
static double spkLevel;
static double spkAccumulated;
static double spkAccumulatedTacts;
static double spkLastTact;
/* Speaker edges in the current frame (both directions), for the I/O view and the tests */
static uint32_t spkEdges;

static void spkAccumulateUntil(double tact) {
  if (tact <= spkLastTact) return;
  const double duration = tact - spkLastTact;
  spkAccumulated += spkLevel * duration;
  spkAccumulatedTacts += duration;
  spkLastTact = tact;
}

/* The speaker bit is `on` from this tact on */
static void spkSet(uint8_t on) {
  const double level = on ? 1.0 : 0.0;
  if (level == spkLevel) return;
  spkAccumulateUntil((double)SPK_FRAME_TACTS());
  spkLevel = level;
  spkEdges++;
}

static void SPK_NOINLINE spkEmitSample(void) {
  const double at = spkNextSampleTact;
  spkAccumulateUntil(at);
  double speaker = spkLevel;
  if (spkAccumulatedTacts > 0.0) speaker = spkAccumulated / spkAccumulatedTacts;
  spkAccumulated = 0.0;
  spkAccumulatedTacts = 0.0;
  const double raw = speaker * SPK_GAIN;
  double out = raw - spkDcPrevInput + spkDcAlpha * spkDcPrevOutput;
  spkDcPrevInput = raw;
  spkDcPrevOutput = out;
  /* --- One source and a linear filter: the gain goes after the filter, the filter's state stays the machine's */
  const double heard = kliveAudioGainsUnity ? 0.0 : kliveAudioClamp(out * kliveAudioChannelGain[SPK_CH_SPEAKER]);
  if (out > 1.0) out = 1.0;
  if (out < -1.0) out = -1.0;
  if (spkSampleCount < SPK_SAMPLE_CAPACITY) {
    spkSamples[spkSampleCount * 2u] = out;
    spkSamples[spkSampleCount * 2u + 1u] = out;
    spkHeardSamples[spkSampleCount * 2u] = kliveAudioGainsUnity ? out : heard;
    spkHeardSamples[spkSampleCount * 2u + 1u] = kliveAudioGainsUnity ? out : heard;
    int16_t *tap = kliveAudioTapRow(spkSampleCount);
    if (tap) tap[SPK_CH_SPEAKER] = kliveAudioTapWord(raw);
    spkSampleCount++;
  } else {
    spkOverflows++;
  }
  spkNextSampleTact += spkSampleLength;
}

/* Every clock step: the samples whose point the frame has reached */
static inline void spkAdvance(void) {
  while (spkSampleLength > 0.0 && (double)SPK_FRAME_TACTS() + SPK_EPSILON >= spkNextSampleTact) {
    spkEmitSample();
  }
}

/* The end of a frame (the frame's tact counter is about to drop by `frameLength`) */
static void spkEndFrame(uint32_t frameLength) {
  const double length = (double)frameLength;
  spkAccumulateUntil(length);
  spkLastTact -= length;
  spkNextSampleTact -= length;
}

/* The sample length in CPU tacts at the clock and multiplier now */
static void spkSyncSampleLength(void) {
  spkSampleLength =
    spkSampleRate ? (double)SPK_CLOCK_HZ() * (double)SPK_CLOCK_MULTIPLIER() / (double)spkSampleRate : 0.0;
}

/* A new frame's samples start at the front of the buffer */
static void spkNewFrame(void) {
  spkSampleCount = 0u;
  spkEdges = 0u;
  spkSyncSampleLength();
}

static void spkReset(void) {
  spkSampleCount = 0u;
  spkSyncSampleLength();
  spkNextSampleTact = (double)SPK_FRAME_TACTS() + spkSampleLength;
  spkDcPrevInput = 0.0;
  spkDcPrevOutput = 0.0;
  spkLevel = 0.0;
  spkAccumulated = 0.0;
  spkAccumulatedTacts = 0.0;
  spkLastTact = (double)SPK_FRAME_TACTS();
  spkEdges = 0u;
}

/*
 * The host's sample rate and the DC filter's coefficient (`exp(-2 * pi * 1.4 / rate)`); 0 stops the
 * samples. The first sample is one sample length from now.
 */
void SPK_EXPORT(SetAudioSampleRate)(uint32_t rate, double dcAlpha) {
  spkSampleRate = rate;
  spkSyncSampleLength();
  spkNextSampleTact = (double)SPK_FRAME_TACTS() + spkSampleLength;
  spkDcAlpha = rate ? dcAlpha : 0.0;
}

uint32_t SPK_EXPORT(AudioSamplesPtr)(void) { return (uint32_t)(uintptr_t)spkHeardSamples; }
void SPK_EXPORT(AudioSetChannelGain)(uint32_t channel, uint32_t milli) { kliveAudioSetChannelGainMilli(channel, milli); }
uint32_t SPK_EXPORT(AudioGetChannelGain)(uint32_t channel) { return kliveAudioGetChannelGainMilli(channel); }
void SPK_EXPORT(AudioSetTapsEnabled)(uint32_t enabled) { kliveAudioSetTapsEnabled(enabled); }
uint32_t SPK_EXPORT(AudioTapsPtr)(void) { return (uint32_t)(uintptr_t)kliveAudioTaps; }
uint32_t SPK_EXPORT(GetAudioChannelCount)(void) { return KLIVE_AUDIO_CHANNELS; }
uint32_t SPK_EXPORT(GetAudioSampleCapacity)(void) { return SPK_SAMPLE_CAPACITY; }
uint32_t SPK_EXPORT(GetAudioSampleCount)(void) { return spkSampleCount; }
uint32_t SPK_EXPORT(GetAudioSampleRate)(void) { return spkSampleRate; }
uint32_t SPK_EXPORT(GetAudioOverflows)(void) { return spkOverflows; }
uint32_t SPK_EXPORT(GetSpeakerLevel)(void) { return spkLevel != 0.0 ? 1u : 0u; }
uint32_t SPK_EXPORT(GetSpeakerEdges)(void) { return spkEdges; }
