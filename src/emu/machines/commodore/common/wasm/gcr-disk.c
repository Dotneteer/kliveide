/*
 * The 1541's disk surface and its read logic (`dev/plans/commodore/DRIVE_1541.md` §4.2; research
 * `dev/research/commodore/DRIVE_1541.md` §1.5-§1.8, §3, cited as DRIVE §n). Klive's own code, written from the
 * research pack's description of the long board's read circuit; step 6d: reading, step 6e: writing.
 *
 * - **The surface:** per half-track (0 = track 1, 1 = track 1.5, ... 83 = track 42.5) a circular bit stream, 1 = a
 *   flux reversal in that bit cell. A track's bits are spread evenly over one revolution (300 RPM: 3 200 000 cycles of
 *   the 16 MHz reference clock), so its cell length comes from its own length, as DRIVE §3.4 records for G64 tracks.
 *   Every track starts at the same angle (index-aligned, plan R7). A half-track with no bits has no flux (plan R3:
 *   the D64's half-tracks between two tracks are equally near both, so neither is read).
 * - **The rotation, exactly:** the angle `rot` counts reference cycles in a revolution; a track of L bits keeps the
 *   cell index `rot x L / REV` and the remainder `acc = rot x L mod REV`. Each reference cycle adds L to `acc`; when it
 *   reaches REV a new cell starts, and a 1 there is a reversal. Stepping recomputes both from `rot` for the new track.
 * - **The read logic** (DRIVE §3.5), one reference cycle at a time:
 *   1. The time-domain filter: a reversal within `GCR_FILTER` (2.5 us) of the last accepted one is dropped.
 *   2. The AGC noise (DRIVE §3.6): with no accepted reversal for `GCR_NOISE_FIRST` (18 us) the read amplifier's gain
 *      has risen until noise makes a reversal of its own; after a noise reversal the next comes after
 *      `GCR_NOISE_MIN` + a random 0..`GCR_NOISE_SPAN` - 1 cycles. Klive's own constants and generator (an xorshift32
 *      with Klive's seed), the author's decision for 6d; the generator is drawn only at a noise reversal, so runs are
 *      reproducible (the debugger's history needs it).
 *   3. An accepted reversal loads UE7 with the density DS (VIA2 PB5-PB6) and clears UF4. Otherwise UE7 counts; at 16
 *      it reloads DS and UF4 counts (mod 16), so UF4 steps every 16 - DS cycles, four steps a bit cell.
 *   4. When UF4's bit 1 rises (UF4 = 2, 6, 10, 14) a bit enters the 10-bit read register: 1 when UF4's bits 2-3 are
 *      clear (the first point after a reversal), else 0 - the clock recovery.
 *   5. SYNC: the last 10 bits all 1 in read mode; it holds the bit counter at 0. Outside SYNC every 8th bit latches
 *      the register's low byte for port A and raises BYTE READY, which lasts while UF4's bit 1 stays set (until the
 *      next UF4 step that clears it, or a reversal): 2 UF4 steps at most, never shorter than a drive cycle (plan R2).
 * - **Writing** (CB2 low; DRIVE §3.5 step 6, step 6e): the counters run on the density alone (no reversal from the
 *   surface, no noise: the read side is off), so bits are framed as in reading, without SYNC. At each byte boundary the
 *   write register is loaded with port A as the CPU drives it (in read mode with the byte just read, as the research
 *   describes the circuit); at each bit point its top bit goes out. The written bits are collected and, when the write
 *   ends (read mode again, a step, a disk change, `gcrFlushWrite`), spliced into the track in place of the cells the
 *   head passed over: the track's length changes by the difference, so no written bit is lost or doubled where the
 *   drive's clock and the track's cells drift apart (the author's decision). A write that went round more than once
 *   (FORMAT) keeps the last revolution's worth. A write-protected disk, or no disk, keeps nothing. Written tracks are
 *   marked dirty for the write-back (6f). An empty half-track is written as if it held zero bits at the length of the
 *   current density.
 * - **Advanced lazily but exactly** (plan §4.2): an *event* is a cycle that changes more than the counters' values: a
 *   reversal from the surface, a noise reversal, or a UF4 step that shifts a bit in or ends BYTE READY. `gcrAdvance`
 *   runs the events up to a time, each through the same step as `gcrTick`, and leaves the counters behind: between
 *   events they move in closed form, and nothing the drive reads (the byte, BYTE READY, SYNC) changes. `gcrSync` also
 *   brings the counters to the time; it comes before any change of the controls or the surface. A drive cycle without
 *   an event costs one comparison. `test/drive-hw/gcr-disk.test.ts` proves the lazy run equal to the per-cycle one on
 *   random tracks, both in what the drive reads every cycle and, synced, in the whole state.
 */

#define GCR_HALF_TRACKS 84u
#define GCR_TRACK_BYTES 8192u               /* the room per half-track: G64 tracks are at most 7928 bytes */
#define GCR_REV 3200000u                    /* 16 MHz reference cycles per revolution at 300 RPM (plan R4) */
#define GCR_FILTER 40u                      /* 2.5 us: the time-domain filter (DRIVE §3.5) */
#define GCR_NOISE_FIRST 288u                /* 18 us without flux: the first noise reversal (DRIVE §3.6) */
#define GCR_NOISE_MIN 32u                   /* then every 2 us ... */
#define GCR_NOISE_SPAN 352u                 /* ... + 0..22 us: Klive's own constants */
#define GCR_NOISE_SEED 0x15410D64u          /* Klive's seed */
#define GCR_SINCE_MAX 0xFFFFu               /* the silence counter saturates here (beyond every threshold) */
#define GCR_TRACK_BITS (GCR_TRACK_BYTES * 8u)
#define GCR_WRITE_BITS 131072u              /* the written bits kept (a power of 2, two revolutions and more) */

/* The disk in the drive: the surface; owned by the machine, uploaded from the image readers (D64File.ts) */
typedef struct GcrDisk {
  uint8_t data[GCR_HALF_TRACKS][GCR_TRACK_BYTES];
  uint32_t bits[GCR_HALF_TRACKS];          /* each half-track's length in bits; 0 = nothing recorded */
  uint8_t dirty[GCR_HALF_TRACKS];          /* written since the image was uploaded */
  uint8_t inserted;
  uint8_t writeProtected;
} GcrDisk;

/* The head and the read logic: the drive's own state */
typedef struct GcrHead {
  /* --- Controls from VIA2 */
  uint8_t motor;                           /* PB2 */
  uint8_t ds;                              /* PB5-PB6: the density, UE7's load value */
  uint8_t writeMode;                       /* CB2 low (step 6e) */
  uint8_t halfTrack;                       /* the head's position; its low two bits are the phase that holds it */
  /* --- The rotation (see above) */
  uint32_t rot, acc, cell, length;         /* length: the current half-track's bits (0: no flux) */
  const uint8_t *track;
  /* --- The read logic */
  uint32_t since;                          /* reference cycles since the last accepted reversal (saturating) */
  uint32_t noiseAt;                        /* the silence after which noise makes a reversal */
  uint32_t rng;
  uint8_t ue7, uf4;
  uint16_t shift;                          /* the 10-bit read register */
  uint8_t bitCount;
  uint8_t byte;                            /* the latched byte (port A) */
  uint8_t byteReady;                       /* BYTE READY (1 = active; the line is low) */
  uint8_t sync;                            /* SYNC (1 = found; PB7 reads 0) */
  /* --- The write path */
  uint8_t writeData;                       /* port A as the CPU drives it */
  uint8_t writeReg;                        /* the write shift register */
  uint32_t writeStartRot;                  /* the angle where the current write began */
  uint32_t writeTicks;                     /* reference cycles the disk turned during it */
  uint32_t written;                        /* bits written in it (the last GCR_WRITE_BITS kept) */
  uint8_t writeBits[GCR_WRITE_BITS / 8u];
  uint64_t time;                           /* reference cycles since power-on: the state is at this time */
  uint64_t eventAt;                        /* the next event's cycle (the lazy run; see above) */
} GcrHead;

/* --- The surface */

static inline uint8_t gcrBit(const uint8_t *track, uint32_t cell) {
  return (uint8_t)((track[cell >> 3] >> (7u - (cell & 7u))) & 1u);
}

/* Puts the head's rotation onto its current half-track at the current angle */
static void gcrSelectTrack(GcrHead *h, const GcrDisk *disk) {
  const uint32_t length = (disk && disk->inserted) ? disk->bits[h->halfTrack] : 0;
  h->length = length;
  h->track = length ? disk->data[h->halfTrack] : 0;
  const uint64_t position = (uint64_t)h->rot * length;
  h->cell = length ? (uint32_t)(position / GCR_REV) : 0;
  h->acc = length ? (uint32_t)(position % GCR_REV) : 0;
}

static uint32_t gcrNextEvent(const GcrHead *h);

static void gcrHeadPowerOn(GcrHead *h, GcrDisk *disk) {
  h->motor = 0;
  h->ds = 0;
  h->writeMode = 0;
  h->halfTrack = 34;                       /* track 18: where the head rests is not known; the DOS seeks anyway */
  h->rot = 0;
  h->since = 0;
  h->noiseAt = GCR_NOISE_FIRST;
  h->rng = GCR_NOISE_SEED;
  h->ue7 = 0;
  h->uf4 = 0;
  h->shift = 0;
  h->bitCount = 0;
  h->byte = 0;
  h->byteReady = 0;
  h->sync = 0;
  h->writeData = 0xFFu;
  h->writeReg = 0;
  h->writeStartRot = 0;
  h->writeTicks = 0;
  h->written = 0;
  h->time = 0;
  gcrSelectTrack(h, disk);
  h->eventAt = gcrNextEvent(h);
}

/* Klive's noise generator: xorshift32 */
static inline uint32_t gcrRandom(GcrHead *h) {
  uint32_t x = h->rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  h->rng = x;
  return x;
}

/* --- One reference cycle (the definition the lazy run must equal) */

/* A bit enters the read register (UF4's bit 1 has risen) */
static inline void gcrShiftBit(GcrHead *h) {
  const uint8_t bit = (uint8_t)((h->uf4 & 0x0Cu) == 0);
  h->shift = (uint16_t)(((h->shift << 1) | bit) & 0x3FFu);
  if (h->writeMode) {
    /* --- The write register's top bit goes out */
    const uint32_t at = h->written & (GCR_WRITE_BITS - 1u);
    const uint8_t mask = (uint8_t)(0x80u >> (at & 7u));
    if (h->writeReg & 0x80u) h->writeBits[at >> 3] |= mask;
    else h->writeBits[at >> 3] &= (uint8_t)~mask;
    h->written++;
    h->writeReg = (uint8_t)(h->writeReg << 1);
  }
  h->sync = (uint8_t)(!h->writeMode && h->shift == 0x3FFu);
  if (h->sync) {
    h->bitCount = 0;
    return;
  }
  if (++h->bitCount == 8) {
    h->bitCount = 0;
    h->byte = (uint8_t)h->shift;
    h->byteReady = 1;
    /* --- The byte boundary loads the write register: port A when writing, the byte read otherwise */
    h->writeReg = h->writeMode ? h->writeData : h->byte;
  }
}

/* The read logic's step in a cycle whose rotation has been done: `flux` is a reversal from the surface */
static inline void gcrLogic(GcrHead *h, uint8_t flux) {
  if (h->since < GCR_SINCE_MAX) h->since++;
  uint8_t reversal = 0;
  if (h->writeMode) {
    /* --- Writing: the read side is off */
  } else if (flux && h->since >= GCR_FILTER) reversal = 1;
  else if (h->since >= h->noiseAt) reversal = 2;
  if (reversal) {
    h->ue7 = h->ds;
    h->uf4 = 0;
    h->byteReady = 0;
    h->since = 0;
    h->noiseAt = reversal == 1 ? GCR_NOISE_FIRST : GCR_NOISE_MIN + gcrRandom(h) % GCR_NOISE_SPAN;
    return;
  }
  if (++h->ue7 < 16u) return;
  h->ue7 = h->ds;
  h->uf4 = (uint8_t)((h->uf4 + 1u) & 15u);
  if ((h->uf4 & 3u) == 2u) gcrShiftBit(h);
  else if ((h->uf4 & 3u) == 0) h->byteReady = 0;
}

/* One reference cycle: the rotation (with the motor on), then the read logic */
static inline void gcrTick(GcrHead *h) {
  uint8_t flux = 0;
  if (h->motor) {
    if (++h->rot == GCR_REV) h->rot = 0;
    if (h->writeMode) h->writeTicks++;
    if (h->length) {
      h->acc += h->length;
      if (h->acc >= GCR_REV) {
        h->acc -= GCR_REV;
        if (++h->cell == h->length) h->cell = 0;
        flux = gcrBit(h->track, h->cell);
      }
    }
  }
  gcrLogic(h, flux);
  h->time++;
}

/* --- The lazy run */

/* Reference cycles from now to the next accepted reversal from the surface, if it comes within `limit` (else 0) */
static inline uint32_t gcrNextFlux(const GcrHead *h, uint32_t limit) {
  if (!h->motor || !h->length) return 0;
  uint32_t acc = h->acc, cell = h->cell, ticks = 0;
  for (;;) {
    /* --- The next cell starts at the cycle where acc reaches REV */
    const uint32_t step = (GCR_REV - acc + h->length - 1u) / h->length;
    ticks += step;
    if (ticks > limit) return 0;
    acc = acc + step * h->length - GCR_REV;
    if (++cell == h->length) cell = 0;
    if (gcrBit(h->track, cell) && h->since + ticks >= GCR_FILTER) return ticks;
  }
}

/* Reference cycles from `time` to the next event (at least 1) */
static uint32_t gcrNextEvent(const GcrHead *h) {
  /* --- The next UF4 step that shifts a bit in (UF4 & 3 becomes 2) or ends BYTE READY (becomes 0) */
  uint32_t steps = 1;
  while (((h->uf4 + steps) & 3u) != 2u && !(h->byteReady && ((h->uf4 + steps) & 3u) == 0)) steps++;
  uint32_t next = (16u - h->ue7) + (steps - 1u) * (16u - h->ds);
  if (h->writeMode) return next;
  const uint32_t noise = h->since >= h->noiseAt ? 1u : h->noiseAt - h->since;
  if (noise < next) next = noise;
  const uint32_t flux = gcrNextFlux(h, next);
  return flux ? flux : next;
}

static inline void gcrReplan(GcrHead *h) { h->eventAt = h->time + gcrNextEvent(h); }

/* `n` cycles without an event: the counters move in closed form, as `n` calls of `gcrTick` would move them */
static void gcrQuiet(GcrHead *h, uint32_t n) {
  if (!n) return;
  if (h->motor) {
    h->rot += n;
    if (h->rot >= GCR_REV) h->rot -= GCR_REV;
    if (h->writeMode) h->writeTicks += n;
    if (h->length) {
      h->acc += n * h->length;
      if (h->acc >= GCR_REV) {
        h->cell = (h->cell + h->acc / GCR_REV) % h->length;
        h->acc %= GCR_REV;
      }
    }
  }
  h->since = h->since + n < GCR_SINCE_MAX ? h->since + n : GCR_SINCE_MAX;
  /* --- UE7 and UF4: the first carry after 16 - UE7 cycles, the next every 16 - DS (none of them an event) */
  if (h->ue7 + n < 16u) {
    h->ue7 = (uint8_t)(h->ue7 + n);
  } else {
    const uint32_t rest = n - (16u - h->ue7);
    const uint32_t period = 16u - h->ds;
    h->uf4 = (uint8_t)((h->uf4 + 1u + rest / period) & 15u);
    h->ue7 = (uint8_t)(h->ds + rest % period);
  }
  h->time += n;
}

/* Runs the events up to `target` (reference cycles since power-on); the counters may stay behind (see above) */
static void gcrRunEvents(GcrHead *h, uint64_t target) {
  while (h->eventAt <= target) {
    gcrQuiet(h, (uint32_t)(h->eventAt - h->time - 1u));
    gcrTick(h);
    gcrReplan(h);
  }
}

static inline void gcrAdvance(GcrHead *h, uint64_t target) {
  if (h->eventAt <= target) gcrRunEvents(h, target);
}

/* The whole state at `target`: before a change of the controls or the surface */
static void gcrSync(GcrHead *h, uint64_t target) {
  gcrAdvance(h, target);
  if (target > h->time) gcrQuiet(h, (uint32_t)(target - h->time));
}

/* --- The write path: the written bits into the track (see above) */

static uint8_t gcrSpliced[GCR_TRACK_BYTES];

static inline uint8_t gcrWrittenBit(const GcrHead *h, uint32_t k) {
  const uint32_t at = k & (GCR_WRITE_BITS - 1u);
  return (uint8_t)((h->writeBits[at >> 3] >> (7u - (at & 7u))) & 1u);
}

/* The current write's bits into the track under the head; the write goes on from here (if still writing) */
static void gcrFlushWrite(GcrHead *h, GcrDisk *disk) {
  if (!h->writeMode) return;
  const uint32_t n = h->written;
  const uint32_t startRot = h->writeStartRot, ticks = h->writeTicks;
  h->written = 0;
  h->writeTicks = 0;
  h->writeStartRot = h->rot;
  if (!n || !disk || !disk->inserted || disk->writeProtected) return;
  const uint32_t ht = h->halfTrack;
  /* --- The old track: an empty one counts as zero bits at the current density's length */
  uint32_t length = disk->bits[ht];
  const uint8_t empty = length == 0;
  if (empty) length = GCR_REV / (64u - 4u * h->ds);
  /* --- The cells the head passed: from the one under it at the start to the one under it now */
  const uint64_t s = (uint64_t)startRot * length / GCR_REV;
  const uint64_t e = ((uint64_t)startRot + ticks) * length / GCR_REV;
  const uint64_t passed = e - s;
  uint32_t keep, from, newLength;
  if (passed < length) {
    /* --- The written bits, then the old cells after the last one passed, round to the first */
    keep = n < GCR_WRITE_BITS ? n : GCR_WRITE_BITS;
    from = n - keep;
    newLength = keep + (uint32_t)(length - passed);
  } else {
    /* --- Round more than once: the last revolution's worth */
    keep = (uint32_t)((uint64_t)n * length / passed);
    if (keep > n) keep = n;
    if (keep > GCR_WRITE_BITS) keep = GCR_WRITE_BITS;
    if (!keep) keep = 1;
    from = n - keep;
    newLength = keep;
  }
  if (newLength > GCR_TRACK_BITS) newLength = GCR_TRACK_BITS;
  const uint32_t written = keep < newLength ? keep : newLength;
  /* --- The last written bit sits under the head: the cell the head is over now on the new length */
  const uint32_t head = (uint32_t)((uint64_t)h->rot * newLength / GCR_REV);
  const uint32_t base = (head + newLength - (written - 1u) % newLength) % newLength;
  for (uint32_t i = 0; i < GCR_TRACK_BYTES; i++) gcrSpliced[i] = 0;
  const uint8_t *old = disk->data[ht];
  for (uint32_t k = 0; k < newLength; k++) {
    uint8_t bit;
    if (k < written) bit = gcrWrittenBit(h, from + (keep - written) + k);
    else bit = empty ? 0 : gcrBit(old, (uint32_t)((e + 1u + (k - written)) % length));
    if (bit) {
      const uint32_t at = (base + k) % newLength;
      gcrSpliced[at >> 3] |= (uint8_t)(0x80u >> (at & 7u));
    }
  }
  for (uint32_t i = 0; i < GCR_TRACK_BYTES; i++) disk->data[ht][i] = gcrSpliced[i];
  disk->bits[ht] = newLength;
  disk->dirty[ht] = 1;
  gcrSelectTrack(h, disk);
}

/* --- The controls (VIA2's outputs), applied at the head's time: `gcrSync` it first */

/* Port B's outputs: the stepper (PB0-PB1), the motor (PB2), the density (PB5-PB6). The stepper's rotor follows the
   energised phase to the nearest half-track that phase holds (a half-track's low two bits): one half-track inward or
   outward, none for the opposite phase; it cannot pass the stop at track 1 (no track-0 sensor, DRIVE §1.7) or the
   last half-track, and catches up once the phases come round again */
static void gcrSetPortB(GcrHead *h, GcrDisk *disk, uint8_t pb) {
  const uint8_t toward = (uint8_t)(((pb & 3u) - h->halfTrack) & 3u);
  if (toward == 1u && h->halfTrack < GCR_HALF_TRACKS - 1u) {
    gcrFlushWrite(h, disk);
    h->halfTrack++;
    gcrSelectTrack(h, disk);
  } else if (toward == 3u && h->halfTrack > 0) {
    gcrFlushWrite(h, disk);
    h->halfTrack--;
    gcrSelectTrack(h, disk);
  }
  h->motor = (uint8_t)((pb >> 2) & 1u);
  h->ds = (uint8_t)((pb >> 5) & 3u);
  gcrReplan(h);
}

/* The mode (VIA2's CB2: low = write): a write begins at the head's angle, or ends into the track */
static void gcrSetWriteMode(GcrHead *h, GcrDisk *disk, uint8_t writeMode) {
  if (writeMode == h->writeMode) return;
  if (writeMode) {
    h->writeStartRot = h->rot;
    h->writeTicks = 0;
    h->written = 0;
  } else {
    gcrFlushWrite(h, disk);
    h->since = 0;                          /* the read side starts again on the bits just written */
  }
  h->writeMode = writeMode;
  gcrReplan(h);
}
