/*
 * The speaker (`dev/research/southern-cross/README.md` §9; plan milestone d): port 85h bit 7 drives a
 * transistor that switches a magnetic transducer, with no filter. The model is the trainers' shared one-bit
 * speaker (`common/wasm/trainer/speaker-audio.c`): its exports are `scSetAudioSampleRate` ... `scGetSpeakerEdges`.
 */

#define SPK_EXPORT_PREFIX sc
#define SPK_FRAME_TACTS() scFrameTacts
#define SPK_CLOCK_HZ() scClockFrequency
#define SPK_CLOCK_MULTIPLIER() scClockMultiplier
#define SPK_NOINLINE SC_NOINLINE
#include "../../../common/wasm/trainer/speaker-audio.c"

/* The scan latch changed: the speaker follows bit 7 from this tact on */
static inline void scSpeakerUpdate(uint8_t scanLatch) { spkSet((scanLatch & 0x80u) ? 1u : 0u); }
