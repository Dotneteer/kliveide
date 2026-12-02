/*
 * The 1541's read logic on its own, for its tests (`dev/plans/commodore/DRIVE_1541.md` §4.2, step 6d): one disk and two
 * heads on it, `lazy` run by `gcrAdvance` and `ticked` by `gcrTick` one reference cycle at a time, so a test can prove
 * the two equal. Test-only (`dev/scripts/build-gcr-bare-wasm.cjs`).
 */
#include <stdint.h>

#include "../../../src/emu/machines/commodore/common/wasm/gcr-disk.c"

static GcrDisk disk;
static GcrHead lazy, ticked;
static uint64_t target;   /* the time the lazy head has been run to (its counters may be behind) */

static GcrHead *head(uint32_t which) { return which ? &ticked : &lazy; }

uint8_t *gcrBareTrackPtr(uint32_t halfTrack) { return disk.data[halfTrack % GCR_HALF_TRACKS]; }
void gcrBareSetTrackBits(uint32_t halfTrack, uint32_t bits) { disk.bits[halfTrack % GCR_HALF_TRACKS] = bits; }
void gcrBareInsert(uint32_t inserted) {
  disk.inserted = (uint8_t)inserted;
  gcrSync(&lazy, target);
  gcrSelectTrack(&lazy, &disk);
  gcrReplan(&lazy);
  gcrSelectTrack(&ticked, &disk);
}
void gcrBarePowerOn(void) {
  target = 0;
  gcrHeadPowerOn(&lazy, &disk);
  gcrHeadPowerOn(&ticked, &disk);
}
/* VIA2's port B and the mode, to both heads (they must be at the same time) */
void gcrBareSetPortB(uint32_t pb) {
  gcrSync(&lazy, target);
  gcrSetPortB(&lazy, &disk, (uint8_t)pb);
  gcrSetPortB(&ticked, &disk, (uint8_t)pb);
}
void gcrBareSetWriteMode(uint32_t on) {
  gcrSync(&lazy, target);
  gcrSetWriteMode(&lazy, (uint8_t)on);
  gcrSetWriteMode(&ticked, (uint8_t)on);
}
/* Runs `cycles` reference cycles: the lazy head in one advance, the other a cycle at a time */
void gcrBareRun(uint32_t cycles) {
  target += cycles;
  gcrAdvance(&lazy, target);
  for (uint32_t i = 0; i < cycles; i++) gcrTick(&ticked);
}
/* Brings the lazy head's counters to its time (the whole-state comparison) */
void gcrBareSync(void) { gcrSync(&lazy, target); }
/* Runs only the lazy head (the read tests) */
void gcrBareAdvance(uint32_t cycles) {
  target += cycles;
  gcrAdvance(&lazy, target);
}

/* A head's state, field by field (the equality test compares them all) */
uint32_t gcrBareField(uint32_t which, uint32_t field) {
  const GcrHead *h = head(which);
  switch (field) {
    case 0: return (uint32_t)h->time;
    case 1: return h->rot;
    case 2: return h->acc;
    case 3: return h->cell;
    case 4: return h->since;
    case 5: return h->noiseAt;
    case 6: return h->rng;
    case 7: return h->ue7;
    case 8: return h->uf4;
    case 9: return h->shift;
    case 10: return h->bitCount;
    case 11: return h->byte;
    case 12: return h->byteReady;
    case 13: return h->sync;
    case 14: return h->halfTrack;
    case 15: return h->motor;
    case 16: return h->ds;
    case 17: return h->length;
    default: return 0;
  }
}
uint32_t gcrBareFieldCount(void) { return 18; }
