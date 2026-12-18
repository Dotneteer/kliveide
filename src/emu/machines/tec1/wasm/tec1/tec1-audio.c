/*
 * The speaker (`dev/research/tec-1/README.md` §9): port 1 bit 7 drives a BC547 that switches the speaker
 * (TE10 p62, p66). The model is the trainers' shared one-bit speaker (`common/wasm/trainer/speaker-audio.c`):
 * its exports are `tec1SetAudioSampleRate` ... `tec1GetSpeakerEdges`.
 */

#define SPK_EXPORT_PREFIX tec1
#define SPK_FRAME_TACTS() tec1FrameTacts
#define SPK_CLOCK_HZ() tec1ClockFrequency
#define SPK_CLOCK_MULTIPLIER() tec1ClockMultiplier
#define SPK_NOINLINE TEC1_NOINLINE
#include "../../../common/wasm/trainer/speaker-audio.c"

/* The digit latch changed: the speaker follows bit 7 from this tact on */
static inline void tec1SpeakerUpdate(uint8_t digitLatch) { spkSet((digitLatch & 0x80u) ? 1u : 0u); }
