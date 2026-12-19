/*
 * The speaker (`dev/research/tec-1g/README.md` §9): port 01h bit 7 drives Q8 and the speaker, as on the TEC-1. The
 * model is the trainers' shared one-bit speaker (`common/wasm/trainer/speaker-audio.c`).
 */

#define SPK_EXPORT_PREFIX tec1g
#define SPK_FRAME_TACTS() tec1gFrameTacts
#define SPK_CLOCK_HZ() tec1gClockFrequency
#define SPK_CLOCK_MULTIPLIER() tec1gClockMultiplier
#define SPK_NOINLINE TEC1G_NOINLINE
#include "../../../common/wasm/trainer/speaker-audio.c"

/* The digit latch changed: the speaker follows bit 7 from this tact on */
static inline void tec1gSpeakerUpdate(uint8_t digitLatch) { spkSet((digitLatch & 0x80u) ? 1u : 0u); }
