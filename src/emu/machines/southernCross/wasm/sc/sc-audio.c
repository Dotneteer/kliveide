/*
 * The speaker (`dev/research/southern-cross/README.md` §9; plan milestone d): port 85h bit 7 drives a
 * transistor that switches a magnetic transducer, with no filter. The level is the bit: 1 while it is
 * set, 0 while it is clear, averaged over each host sample, then a DC high-pass (its coefficient from the
 * host - `exp` is not available here) and a clamp, as the HT-1080Z's beeper (`ht1080z-audio.c`).
 *
 * Time: the sample schedule counts in the frame's tacts (`scFrameTacts`), so nothing wraps; at the end of
 * a frame every absolute point moves back by the frame's length (`scAudioEndFrame`). The sample length in
 * CPU tacts follows the clock (FAST, SLOW and the multiplier), so the samples keep their real-time rate.
 *
 * The audio mixer (`common/wasm/audio-channels.c`): one source, slot 0, the speaker.
 */

#define SC_AUDIO_SAMPLE_CAPACITY 2048u
#define SC_AUDIO_EPSILON 1.0e-7
/* A full swing of the speaker bit against the mixer's scale: as the HT-1080Z's beeper */
#define SC_SPEAKER_GAIN 0.5

#define KLIVE_AUDIO_CHANNELS 1u
#include "../../../common/wasm/audio-channels.c"
#define SC_AUDIO_CH_SPEAKER 0u

static double scAudioSamples[SC_AUDIO_SAMPLE_CAPACITY * 2u];
/* The audio mixer's heard mix, which the host plays (volatile): the core's own samples at unity */
static double scAudioHeardSamples[SC_AUDIO_SAMPLE_CAPACITY * 2u];
_Static_assert(SC_AUDIO_SAMPLE_CAPACITY <= KLIVE_AUDIO_TAP_CAPACITY, "The audio taps are smaller than the sample buffer");
static uint32_t scAudioSampleCount;
static uint32_t scAudioSampleRate;
static uint32_t scAudioOverflows;
static double scAudioSampleLength;
static double scAudioNextSampleTact;
static double scDcAlpha;
static double scDcPrevInput;
static double scDcPrevOutput;

/* The speaker: its level now (0 or 1), and its level integrated since the last sample */
static double scSpeakerLevel;
static double scSpeakerAccumulated;
static double scSpeakerAccumulatedTacts;
static double scSpeakerLastTact;
/* Speaker edges in the current frame (both directions), for the I/O view and the tests */
static uint32_t scSpeakerEdges;

static void scSpeakerAccumulateUntil(double tact) {
  if (tact <= scSpeakerLastTact) return;
  const double duration = tact - scSpeakerLastTact;
  scSpeakerAccumulated += scSpeakerLevel * duration;
  scSpeakerAccumulatedTacts += duration;
  scSpeakerLastTact = tact;
}

/* The scan latch changed: the speaker follows bit 7 from this tact on */
static void scSpeakerUpdate(uint8_t scanLatch) {
  const double level = (scanLatch & 0x80u) ? 1.0 : 0.0;
  if (level == scSpeakerLevel) return;
  scSpeakerAccumulateUntil((double)scFrameTacts);
  scSpeakerLevel = level;
  scSpeakerEdges++;
}

static void SC_NOINLINE scAudioEmitSample(void) {
  const double at = scAudioNextSampleTact;
  scSpeakerAccumulateUntil(at);
  double speaker = scSpeakerLevel;
  if (scSpeakerAccumulatedTacts > 0.0) speaker = scSpeakerAccumulated / scSpeakerAccumulatedTacts;
  scSpeakerAccumulated = 0.0;
  scSpeakerAccumulatedTacts = 0.0;
  const double raw = speaker * SC_SPEAKER_GAIN;
  double out = raw - scDcPrevInput + scDcAlpha * scDcPrevOutput;
  scDcPrevInput = raw;
  scDcPrevOutput = out;
  /* --- One source and a linear filter: the gain goes after the filter, the filter's state stays the machine's */
  const double heard = kliveAudioGainsUnity ? 0.0 : kliveAudioClamp(out * kliveAudioChannelGain[SC_AUDIO_CH_SPEAKER]);
  if (out > 1.0) out = 1.0;
  if (out < -1.0) out = -1.0;
  if (scAudioSampleCount < SC_AUDIO_SAMPLE_CAPACITY) {
    scAudioSamples[scAudioSampleCount * 2u] = out;
    scAudioSamples[scAudioSampleCount * 2u + 1u] = out;
    scAudioHeardSamples[scAudioSampleCount * 2u] = kliveAudioGainsUnity ? out : heard;
    scAudioHeardSamples[scAudioSampleCount * 2u + 1u] = kliveAudioGainsUnity ? out : heard;
    int16_t *tap = kliveAudioTapRow(scAudioSampleCount);
    if (tap) tap[SC_AUDIO_CH_SPEAKER] = kliveAudioTapWord(raw);
    scAudioSampleCount++;
  } else {
    scAudioOverflows++;
  }
  scAudioNextSampleTact += scAudioSampleLength;
}

/* Every clock step: the samples whose point the frame has reached */
static inline void scAudioAdvance(void) {
  while (scAudioSampleLength > 0.0 && (double)scFrameTacts + SC_AUDIO_EPSILON >= scAudioNextSampleTact) {
    scAudioEmitSample();
  }
}

/* The end of a frame (`scFrameTacts` is about to drop by `frameLength`) */
static void scAudioEndFrame(uint32_t frameLength) {
  const double length = (double)frameLength;
  scSpeakerAccumulateUntil(length);
  scSpeakerLastTact -= length;
  scAudioNextSampleTact -= length;
}

/* The sample length in CPU tacts at the clock and multiplier now */
static void scAudioSyncSampleLength(void) {
  scAudioSampleLength =
    scAudioSampleRate ? (double)scClockFrequency * (double)scClockMultiplier / (double)scAudioSampleRate : 0.0;
}

/* A new frame's samples start at the front of the buffer */
static void scAudioNewFrame(void) {
  scAudioSampleCount = 0u;
  scSpeakerEdges = 0u;
  scAudioSyncSampleLength();
}

static void scAudioReset(void) {
  scAudioSampleCount = 0u;
  scAudioSyncSampleLength();
  scAudioNextSampleTact = (double)scFrameTacts + scAudioSampleLength;
  scDcPrevInput = 0.0;
  scDcPrevOutput = 0.0;
  scSpeakerLevel = 0.0;
  scSpeakerAccumulated = 0.0;
  scSpeakerAccumulatedTacts = 0.0;
  scSpeakerLastTact = (double)scFrameTacts;
  scSpeakerEdges = 0u;
}

/*
 * The host's sample rate and the DC filter's coefficient (`exp(-2 * pi * 1.4 / rate)`); 0 stops the
 * samples. The first sample is one sample length from now.
 */
void scSetAudioSampleRate(uint32_t rate, double dcAlpha) {
  scAudioSampleRate = rate;
  scAudioSyncSampleLength();
  scAudioNextSampleTact = (double)scFrameTacts + scAudioSampleLength;
  scDcAlpha = rate ? dcAlpha : 0.0;
}

uint32_t scAudioSamplesPtr(void) { return (uint32_t)(uintptr_t)scAudioHeardSamples; }
void scAudioSetChannelGain(uint32_t channel, uint32_t milli) { kliveAudioSetChannelGainMilli(channel, milli); }
uint32_t scAudioGetChannelGain(uint32_t channel) { return kliveAudioGetChannelGainMilli(channel); }
void scAudioSetTapsEnabled(uint32_t enabled) { kliveAudioSetTapsEnabled(enabled); }
uint32_t scAudioTapsPtr(void) { return (uint32_t)(uintptr_t)kliveAudioTaps; }
uint32_t scGetAudioChannelCount(void) { return KLIVE_AUDIO_CHANNELS; }
uint32_t scGetAudioSampleCapacity(void) { return SC_AUDIO_SAMPLE_CAPACITY; }
uint32_t scGetAudioSampleCount(void) { return scAudioSampleCount; }
uint32_t scGetAudioSampleRate(void) { return scAudioSampleRate; }
uint32_t scGetAudioOverflows(void) { return scAudioOverflows; }
uint32_t scGetSpeakerLevel(void) { return scSpeakerLevel != 0.0 ? 1u : 0u; }
uint32_t scGetSpeakerEdges(void) { return scSpeakerEdges; }
