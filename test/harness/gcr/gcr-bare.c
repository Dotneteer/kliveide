/*
 * The 1541's read and write logic on its own, for its tests (`dev/plans/commodore/DRIVE_1541.md` §4.2, steps 6d-6e):
 * two heads, each on its own copy of a disk (a write changes the disk), `lazy` run by `gcrAdvance` and `ticked` by
 * `gcrTick` one reference cycle at a time, so a test can prove the two equal. Test-only
 * (`dev/scripts/build-gcr-bare-wasm.cjs`).
 */
#include <stdint.h>

#include "../../../src/emu/machines/commodore/common/wasm/gcr-disk.c"

static GcrDisk lazyDisk, tickedDisk;
static GcrHead lazy, ticked;
static uint64_t target;   /* the time the lazy head has been run to (its counters may be behind) */

static GcrHead *head(uint32_t which) { return which ? &ticked : &lazy; }
static GcrDisk *diskOf(uint32_t which) { return which ? &tickedDisk : &lazyDisk; }

/* The lazy head's disk: tracks are written here, then copied to the other with `gcrBareInsert` */
uint8_t *gcrBareTrackPtr(uint32_t halfTrack) { return lazyDisk.data[halfTrack % GCR_HALF_TRACKS]; }
void gcrBareSetTrackBits(uint32_t halfTrack, uint32_t bits) { lazyDisk.bits[halfTrack % GCR_HALF_TRACKS] = bits; }
void gcrBareInsert(uint32_t inserted, uint32_t writeProtected) {
  lazyDisk.inserted = (uint8_t)inserted;
  lazyDisk.writeProtected = (uint8_t)writeProtected;
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) lazyDisk.dirty[i] = 0;
  for (uint32_t t = 0; t < GCR_HALF_TRACKS; t++) {
    for (uint32_t i = 0; i < GCR_TRACK_BYTES; i++) tickedDisk.data[t][i] = lazyDisk.data[t][i];
    tickedDisk.bits[t] = lazyDisk.bits[t];
    tickedDisk.dirty[t] = 0;
  }
  tickedDisk.inserted = lazyDisk.inserted;
  tickedDisk.writeProtected = lazyDisk.writeProtected;
  gcrSync(&lazy, target);
  gcrSelectTrack(&lazy, &lazyDisk);
  gcrReplan(&lazy);
  gcrSelectTrack(&ticked, &tickedDisk);
}
void gcrBarePowerOn(void) {
  target = 0;
  gcrHeadPowerOn(&lazy, &lazyDisk);
  gcrHeadPowerOn(&ticked, &tickedDisk);
}
/* VIA2's port B and the mode, to both heads (they must be at the same time) */
void gcrBareSetPortB(uint32_t pb) {
  gcrSync(&lazy, target);
  gcrSetPortB(&lazy, &lazyDisk, (uint8_t)pb);
  gcrSetPortB(&ticked, &tickedDisk, (uint8_t)pb);
}
void gcrBareSetWriteMode(uint32_t on) {
  gcrSync(&lazy, target);
  gcrSetWriteMode(&lazy, &lazyDisk, (uint8_t)on);
  gcrSetWriteMode(&ticked, &tickedDisk, (uint8_t)on);
}
/* Port A as the CPU drives it: taken at the next byte boundary */
void gcrBareSetWriteData(uint32_t value) { lazy.writeData = ticked.writeData = (uint8_t)value; }
/* Runs `cycles` reference cycles: the lazy head in one advance, the other a cycle at a time */
void gcrBareRun(uint32_t cycles) {
  target += cycles;
  gcrAdvance(&lazy, target);
  for (uint32_t i = 0; i < cycles; i++) gcrTick(&ticked);
}
/* Brings the lazy head's counters to its time (the whole-state comparison) */
void gcrBareSync(void) { gcrSync(&lazy, target); }
/* Both heads' writes into their tracks now */
void gcrBareFlush(void) {
  gcrSync(&lazy, target);
  gcrFlushWrite(&lazy, &lazyDisk);
  gcrReplan(&lazy);
  gcrFlushWrite(&ticked, &tickedDisk);
}
/* Runs only the lazy head (the read and write tests) */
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
    case 18: return h->writeMode;
    case 19: return h->writeReg;
    case 20: return h->writeStartRot;
    case 21: return h->writeTicks;
    case 22: return h->written;
    default: return 0;
  }
}
uint32_t gcrBareFieldCount(void) { return 23; }

/* A disk's half-track: its length, whether written, a hash of its bits (FNV-1a over the bits) */
uint32_t gcrBareTrackBits(uint32_t which, uint32_t halfTrack) { return diskOf(which)->bits[halfTrack % GCR_HALF_TRACKS]; }
uint32_t gcrBareTrackDirty(uint32_t which, uint32_t halfTrack) { return diskOf(which)->dirty[halfTrack % GCR_HALF_TRACKS]; }
uint32_t gcrBareTrackHash(uint32_t which, uint32_t halfTrack) {
  const GcrDisk *d = diskOf(which);
  const uint32_t ht = halfTrack % GCR_HALF_TRACKS;
  uint32_t hash = 2166136261u;
  for (uint32_t i = 0; i < d->bits[ht]; i++) hash = (hash ^ gcrBit(d->data[ht], i)) * 16777619u;
  return hash;
}
/* The lazy disk's track bytes (to read a written track back) */
uint8_t *gcrBareLazyTrackPtr(uint32_t halfTrack) { return lazyDisk.data[halfTrack % GCR_HALF_TRACKS]; }
