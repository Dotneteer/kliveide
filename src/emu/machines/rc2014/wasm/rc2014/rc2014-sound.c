/*
 * The YM2149 Sound Module (Ed Brindley; `dev/research/rc2014/README.md` §14). The chip runs on the CPU's clock divided by four, and
 * is the Spectrum's PSG here (`zx-spectrum-psg.c`), as on the HT-1080Z. Two things of the YM2149 are heard as the AY-3-8910's:
 * its envelope has 16 levels, not 32, and the volume steps are the AY's.
 *
 * The board mixes two sides from three channels: B with C on the left, A with C on the right, through 1K for A and B and 1K6 for C.
 *
 * Time counts in the frame's tacts; at a frame's end every absolute point moves back (`rc2014SoundEndFrame`), as in
 * `ht1080z-audio.c`.
 */

#define RC2014_AUDIO_CAPACITY 2048u
/* The chip's input is the CPU's clock / 4, and its prescaler divides by 8. The IDE's clock multiplier leaves the pitch alone */
#define SP128_PSG_CLOCK_STEP (32u * rc2014ClockMultiplier)
#define SP128_PSG_ROUTE_GAIN 0.5
/* 1K against 1K6, as shares of the sum */
#define RC2014_SIDE_NEAR (1.6 / 2.6)
#define RC2014_SIDE_SHARED (1.0 / 2.6)

#define KLIVE_AUDIO_CHANNELS 3u
#include "../../../common/wasm/audio-channels.c"
#define SP128_PSG_CHANNEL_TAPS
#define SP128_PSG_CHANNEL_GAIN(channel) kliveAudioChannelGain[channel]
#define sp128Tacts rc2014FrameTacts
#include "../../../zxSpectrum/wasm/common/zx-spectrum-psg.c"
#undef sp128Tacts
_Static_assert(RC2014_AUDIO_CAPACITY <= KLIVE_AUDIO_TAP_CAPACITY, "The audio taps are smaller than the sample buffer");

/* What the host plays, with the mixer's gains: volatile, and so is its filter */
static double rc2014AudioSamples[RC2014_AUDIO_CAPACITY * 2u];
static double rc2014AudioInLeft, rc2014AudioInRight;
static double rc2014AudioOutLeft, rc2014AudioOutRight;
static uint32_t rc2014AudioCount;
static uint32_t rc2014AudioRate;
static uint32_t rc2014AudioOverflows;
static double rc2014AudioLength;
static double rc2014AudioNext;
static double rc2014AudioAlpha;

/* Takes the constant part out of one side */
static double rc2014AudioFilter(double *lastIn, double *lastOut, double raw) {
  const double out = raw - *lastIn + rc2014AudioAlpha * *lastOut;
  *lastIn = raw;
  *lastOut = out;
  return out > 1.0 ? 1.0 : out < -1.0 ? -1.0 : out;
}

static void RC2014_NOINLINE rc2014AudioEmit(void) {
  sp128PsgPrepareAudioSample(rc2014AudioNext);
  double level[3];
  for (uint32_t ch = 0u; ch < 3u; ch++) level[ch] = sp128PsgChannelAudioLevel(ch) * kliveAudioChannelGain[ch];
  const double shared = level[2] * RC2014_SIDE_SHARED;
  const double left = rc2014AudioFilter(&rc2014AudioInLeft, &rc2014AudioOutLeft, level[1] * RC2014_SIDE_NEAR + shared);
  const double right = rc2014AudioFilter(&rc2014AudioInRight, &rc2014AudioOutRight, level[0] * RC2014_SIDE_NEAR + shared);
  if (rc2014AudioCount < RC2014_AUDIO_CAPACITY) {
    rc2014AudioSamples[rc2014AudioCount * 2u] = left;
    rc2014AudioSamples[rc2014AudioCount * 2u + 1u] = right;
    int16_t *tap = kliveAudioTapRow(rc2014AudioCount);
    if (tap) {
      for (uint32_t ch = 0u; ch < 3u; ch++) tap[ch] = kliveAudioTapWord(sp128PsgChannelAudioLevel(ch));
    }
    rc2014AudioCount++;
  } else {
    rc2014AudioOverflows++;
  }
  rc2014AudioNext += rc2014AudioLength;
}

/* The samples whose point the frame has reached; without the module there is no sample length */
static inline void rc2014SoundAdvance(void) {
  while (rc2014AudioLength > 0.0 && (double)rc2014FrameTacts + 1.0e-7 >= rc2014AudioNext) rc2014AudioEmit();
}

static void rc2014SoundEndFrame(uint32_t length) {
  sp128PsgAdvanceToTact((double)length);
  sp128PsgNextClockTact -= length;
  sp128PsgLastAccumulationTact -= (double)length;
  rc2014AudioNext -= (double)length;
}

static void rc2014AudioSetLength(void) {
  rc2014AudioLength =
    rc2014AudioRate && rc2014SoundModule ? (double)rc2014Clock * (double)rc2014ClockMultiplier / (double)rc2014AudioRate : 0.0;
}
static void rc2014SoundNewFrame(void) {
  rc2014AudioCount = 0u;
  rc2014AudioSetLength();
}

/* /RESET is on the chip's pin */
static void rc2014SoundReset(void) { resetPsg(); }
/* The frame starts again: the samples do too */
static void rc2014SoundRestart(void) {
  rc2014SoundNewFrame();
  rc2014AudioNext = rc2014AudioLength;
  rc2014AudioInLeft = rc2014AudioInRight = rc2014AudioOutLeft = rc2014AudioOutRight = 0.0;
}

/* The chip's register as the CPU reads it. A YM2149 gives all eight bits back (RP §14); a port that is an input has nothing on it */
static uint8_t rc2014SoundPeek(void) {
  const uint8_t index = sp128PsgRegisterIndex & 0x0fu;
  if (!sp128PsgActive) return 0xffu;
  if (index >= 14u && !(sp128PsgRegisters[7] & (0x40u << (index - 14u)))) return 0xffu;
  return sp128PsgRegisters[index];
}

void rc2014SetAudioSampleRate(uint32_t rate, double dcAlpha) {
  rc2014AudioRate = rate;
  rc2014AudioAlpha = rate ? dcAlpha : 0.0;
  rc2014AudioSetLength();
  rc2014AudioNext = (double)rc2014FrameTacts + rc2014AudioLength;
}
uint32_t rc2014AudioSamplesPtr(void) { return (uint32_t)(uintptr_t)rc2014AudioSamples; }
void rc2014AudioSetChannelGain(uint32_t channel, uint32_t milli) { kliveAudioSetChannelGainMilli(channel, milli); }
uint32_t rc2014AudioGetChannelGain(uint32_t channel) { return kliveAudioGetChannelGainMilli(channel); }
void rc2014AudioSetTapsEnabled(uint32_t enabled) { kliveAudioSetTapsEnabled(enabled); }
uint32_t rc2014AudioTapsPtr(void) { return (uint32_t)(uintptr_t)kliveAudioTaps; }
uint32_t rc2014GetAudioChannelCount(void) { return KLIVE_AUDIO_CHANNELS; }
uint32_t rc2014GetAudioSampleCapacity(void) { return RC2014_AUDIO_CAPACITY; }
uint32_t rc2014GetAudioSampleCount(void) { return rc2014AudioCount; }
uint32_t rc2014GetAudioOverflows(void) { return rc2014AudioOverflows; }
/* The register selected, and registers 0-15 */
uint32_t rc2014GetPsgRegisterIndex(void) { return sp128PsgRegisterIndex; }
uint32_t rc2014GetPsgRegisterValue(uint32_t index) { return sp128PsgGetRegisterValue(index); }
