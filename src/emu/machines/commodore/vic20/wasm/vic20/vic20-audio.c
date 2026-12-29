/*
 * The VIC-20's sound (`dev/plans/commodore/VIC20.md` §3): step 9f. Until then the core is silent, and this file holds
 * only what drive 8's shared block asks of a machine (`drive8-host.h`): the host's rate, the start of a frame, and the
 * level of the drive's sounds, which step 9f mixes in.
 */

static uint32_t vic20AudioSampleRate;

static inline void vic20AudioTakeFrame(void) {}

static void vic20AudioReset(void) { driveSoundReset(&vic20DriveSound); /* the level is a host setting: a reset keeps it */ }

void vic20SetDriveSound(uint32_t milli) { driveSoundSetLevel(&vic20DriveSound, milli); }
uint32_t vic20GetDriveSound(void) { return (uint32_t)(vic20DriveSound.level * 1000.0f + 0.5f); }
