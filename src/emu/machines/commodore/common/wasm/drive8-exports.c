/*
 * Drive 8 inside a Commodore machine's core: its exports for the host - the DOS ROM, the disk, and the fields of the
 * IDE's drive panel. `drive8-host.h` has the drive and what the machine provides; include this file among the machine's
 * own exports.
 */

/* Drive 8 (DRIVE_1541.md, step 6c): its DOS ROM (16K), attached or not, and views for tests and the debugger */
uint8_t *CBM(DriveRomPtr)(void) { return CBM(DriveRom); }
void CBM(SetDrive8)(uint32_t attached) { CBM(Drive8Attached) = (uint8_t)(attached != 0); }
uint32_t CBM(GetDrive8)(void) { return CBM(Drive8Attached); }
uint32_t CBM(GetDrivePc)(void) { return CBM(Drive8).cpu.pc; }
uint32_t CBM(GetDriveCycles)(void) { return (uint32_t)CBM(Drive8).cycles; }
uint32_t CBM(DrivePeek)(uint32_t address) { return drive1541Peek(&CBM(Drive8), (uint16_t)address); }
uint8_t *CBM(DriveRamPtr)(void) { return CBM(Drive8).ram; }
uint32_t CBM(GetDriveHalfTrack)(void) { return CBM(Drive8).head.halfTrack; }
/* VIA2's port B pins: the stepper, the motor (PB2), the LED (PB3), the density */
uint32_t CBM(GetDriveVia2PortB)(void) { return via6522PinsB(&CBM(Drive8).via2); }
/* The disk (step 6d): write a half-track's bytes at `<prefix>DiskTrackPtr(halfTrack)` (`<prefix>DiskTrackBytes` at most), set
   its length in bits, then insert; a length of 0 leaves the half-track without flux */
uint8_t *CBM(DiskTrackPtr)(uint32_t halfTrack) { return CBM(Disk8).data[halfTrack % GCR_HALF_TRACKS]; }
uint32_t CBM(DiskTrackBytes)(void) { return GCR_TRACK_BYTES; }
void CBM(DiskSetTrackBits)(uint32_t halfTrack, uint32_t bits) {
  const uint32_t max = GCR_TRACK_BYTES * 8u;
  CBM(Disk8).bits[halfTrack % GCR_HALF_TRACKS] = bits < max ? bits : max;
}
void CBM(DiskInsert)(uint32_t writeProtected) {
  drive1541SenseCancel(&CBM(Drive8));
  CBM(Disk8).inserted = 1;
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) CBM(Disk8).dirty[i] = 0;
  CBM(Disk8).writeProtected = (uint8_t)(writeProtected != 0);
  drive1541DiskChanged(&CBM(Drive8));
}
/* Reading the disk back (step 6e): `<prefix>DiskFlush` puts a write in progress into its track first; a track written since
   the upload is dirty */
void CBM(DiskFlush)(void) { drive1541FlushWrite(&CBM(Drive8)); }
uint32_t CBM(DiskGetTrackBits)(uint32_t halfTrack) { return CBM(Disk8).bits[halfTrack % GCR_HALF_TRACKS]; }
uint32_t CBM(DiskIsDirty)(uint32_t halfTrack) { return CBM(Disk8).dirty[halfTrack % GCR_HALF_TRACKS]; }
uint32_t CBM(DiskIsInserted)(void) { return CBM(Disk8).inserted; }
/* The written tracks taken (step 6f): the machine has published them */
void CBM(DiskClearDirty)(void) {
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) CBM(Disk8).dirty[i] = 0;
}
void CBM(DiskEject)(void) {
  drive1541SenseCancel(&CBM(Drive8));
  CBM(Disk8).inserted = 0;
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) CBM(Disk8).bits[i] = 0;
  drive1541DiskChanged(&CBM(Drive8));
}
/* The user's disk change (step 6f): the sensor sequence plays, then the disk uploaded before this call (`insert`)
   is in reach, or none is. `<prefix>DiskInsert`/`<prefix>DiskEject` change the disk at once, without the sequence */
void CBM(DiskChange)(uint32_t insert, uint32_t writeProtected) {
  if (!insert)
    for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) CBM(Disk8).bits[i] = 0;
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) CBM(Disk8).dirty[i] = 0;
  CBM(Disk8).writeProtected = (uint8_t)(writeProtected != 0);
  drive1541ChangeDisk(&CBM(Drive8), (uint8_t)(insert != 0));
}
/* Drive cycles left in the disk-change sequence (0: none playing) */
uint32_t CBM(DiskChangeCycles)(void) {
  const Drive1541 *d = &CBM(Drive8);
  if (!d->sensePhase) return 0;
  uint32_t left = d->senseCycles;
  if (d->sensePhase == DRIVE1541_SENSE_DETACH && d->senseInsert) left += DRIVE1541_BETWEEN_CYCLES + DRIVE1541_ATTACH_CYCLES;
  else if (d->sensePhase == DRIVE1541_SENSE_BETWEEN) left += DRIVE1541_ATTACH_CYCLES;
  return left;
}
/* The write-protect tab, changed with the disk in (the sensor follows at once) */
void CBM(DiskSetWriteProtected)(uint32_t value) { CBM(Disk8).writeProtected = (uint8_t)(value != 0); }

/* The drive panel (IDE_INTEGRATION.md step 7k): a field of drive 8's VIA `n` (0 = VIA1 on the serial bus, 1 = VIA2
   on the disk) or of the drive, read without side effects (a VIA read through the bus clears flags). The field
   numbers are `CBM_VIA_F` and `CBM_DRIVE_F` in `cbmDriveState.ts`; keep the lists in step. */
uint32_t CBM(GetViaField)(uint32_t n, uint32_t field) {
  const Via6522 *v = n ? &CBM(Drive8).via2 : &CBM(Drive8).via1;
  switch (field) {
    case 0: return v->ora;
    case 1: return v->orb;
    case 2: return v->ddra;
    case 3: return v->ddrb;
    case 4: return via6522PinsA(v);
    case 5: return via6522PinsB(v);
    case 6: return v->t1Counter;
    case 7: return v->t1Latch;
    case 8: return v->t2Counter;
    case 9: return v->t2LatchLow;
    case 10: return v->acr;
    case 11: return v->pcr;
    case 12: return via6522IfrRead(v);
    case 13: return v->ier;
    case 14: return v->sr;
    case 15: return v->srCount;
    case 16: return v->irq;
    case 17: return v->ca1In;
    case 18: return via6522Ca2(v);
    case 19: return v->cb1In;
    case 20: return via6522Cb2(v);
    case 21: return v->t1Armed;
    case 22: return v->t2Armed;
    default: return 0;
  }
}

/* A field of drive 8's head, disk and mechanics. The read logic runs lazily (`gcr-disk.c`): what it latched (the
   byte, BYTE READY, SYNC) is current to the drive's last cycle, while the angle and the bit cell are brought to that
   cycle here, in closed form, without moving the head's own state. */
uint32_t CBM(GetDriveField)(uint32_t field) {
  const Drive1541 *d = &CBM(Drive8);
  const GcrHead *h = &d->head;
  const uint64_t now = d->cycles * 16u;
  const uint32_t ahead = (h->motor && now > h->time) ? (uint32_t)(now - h->time) : 0;
  switch (field) {
    case 0: return CBM(Drive8Attached);
    case 1: return h->halfTrack;
    case 2: return h->motor;
    case 3: return (uint32_t)((via6522PinsB(&d->via2) >> 3) & 1u);   /* the LED: PB3 */
    case 4: return h->ds;
    case 5: return h->sync;
    case 6: return h->byte;
    case 7: return h->byteReady;
    case 8: return h->writeMode;
    case 9: return h->length;
    case 10: return (uint32_t)((h->rot + (uint64_t)ahead) % GCR_REV);
    case 11:
      if (!h->length) return 0;
      return (uint32_t)((h->cell + ((uint64_t)h->acc + (uint64_t)ahead * h->length) / GCR_REV) % h->length);
    case 12: return d->disk ? d->disk->inserted : 0;
    case 13: return d->disk ? d->disk->writeProtected : 0;
    case 14: {
      uint32_t dirty = 0;
      if (d->disk) for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) dirty += d->disk->dirty[i] ? 1u : 0;
      return dirty;
    }
    case 15: return d->sensePhase;
    case 16: return via6522Ca2(&d->via2);   /* SOE: BYTE READY reaches the CPU's SO pin */
    case 17: return d->device;
    case 18: return (uint32_t)(via6522PinsB(&d->via2) & 3u);   /* the stepper's energised phase */
    default: return 0;
  }
}
