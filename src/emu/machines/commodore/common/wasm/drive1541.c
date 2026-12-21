/*
 * The 1541 disk drive (`dev/plans/commodore/DRIVE_1541.md` §4.1, §5; research DRIVE §1.2-§1.5, §4.4). Klive's own
 * code. Step 6c: the drive's computer: a 6502 (NMOS) at 1 MHz, 2K of RAM, VIA1 on the serial bus, VIA2 on the disk,
 * the 16K DOS ROM. Step 6d: the disk and its read logic (`gcr-disk.c`).
 *
 * - Memory (DRIVE §1.3): RAM $0000-$07FF, mirrored to $0FFF; VIA1 $1800, VIA2 $1C00, each mirrored through its 1K;
 *   the ROM $C000-$FFFF; elsewhere open bus, the last byte on the drive's data bus (plan R5, DRIVE OQ5).
 * - VIA1 (DRIVE §1.4): PB0 DATA in, PB2 CLK in, PB7 ATN in, all inverted (1 = the line is low); PB1 DATA out, PB3
 *   CLK out (1 = pull low); PB4 ATNA; PB5-PB6 the device number's jumpers (device 8 + n); CA1 ATN in (inverted).
 *   The DATA line the drive pulls is PB1 OR (ATN-in XOR ATNA), the auto-acknowledge (DRIVE §4.4). Port pins
 *   configured as inputs float high, as the VIA's do: through the 7406s they pull the lines until the DOS sets
 *   its direction register, as on the board.
 * - VIA2 (DRIVE §1.5): PB0-PB1 the stepper's phases, PB2 the motor, PB3 the LED, PB4 the write-protect sensor (0 =
 *   protected; 1 without a disk, plan R9), PB5-PB6 the density, PB7 SYNC (0 while SYNC); port A the byte read; CA1
 *   BYTE READY (low while active); CA2 SOE, which puts BYTE READY on the 6502's SO pin; CB2 the mode (low = write:
 *   the read latch leaves port A, whose pins are then the byte the write logic takes, step 6e). Each drive cycle first runs the read logic to the cycle's end (16 reference cycles a drive cycle), so
 *   the CPU's access, VIA2's CA1 edge and the SO pin all see the disk as it is at that cycle (plan R1, R2).
 * - Scheduling (§5): the host calls `drive1541Tick` after each of its own cycles with its accumulator step; the
 *   drive runs the whole cycles that step yields, so it is never ahead of the host.
 */

#define DRIVE1541_ROM_SIZE 0x4000u

typedef struct Drive1541 {
  M6502 cpu;
  Via6522 via1, via2;
  uint8_t ram[0x800];
  const uint8_t *rom;      /* 16K, owned by the machine */
  uint8_t device;          /* 8-11: the jumpers */
  uint8_t bus;             /* the last byte on the drive's data bus (open bus) */
  uint8_t ca1;             /* ATN in as VIA1's CA1 last saw it */
  GcrHead head;            /* the head and the read logic */
  uint8_t headPb;          /* VIA2's port B pins the head last took (stepper, motor, density) */
  GcrDisk *disk;           /* the surface, owned by the machine */
  /* --- The scheduler: drive time units per host cycle and per drive cycle (exact integers per host model) */
  uint64_t accumulator;    /* 64 bits: a lazy drive owes a whole frame (C64.md §11, 8e) */
  uint32_t perHostCycle, perDriveCycle;
  uint64_t cycles;         /* drive cycles since power-on */
  /* --- The disk-change sequence on the write-protect sensor (step 6f): the phase and the drive cycles left in it */
  uint32_t senseCycles;
  uint8_t sensePhase;      /* DRIVE1541_SENSE_* */
  uint8_t senseInsert;     /* a disk goes in when the sequence ends */
  Iec hostSeen;            /* the host's pulls as the drive's inputs see them: one drive cycle late (below) */
} Drive1541;

/*
 * A disk going in or out passes the write-protect light barrier (research DRIVE §1.8): the DOS sees a disk change
 * on PB4, not by the image changing. The sequence, in drive cycles (the research pack's figures): taking a disk out
 * covers the sensor for 0.6 s; with another going in, the sensor is open for 1.2 s, then covered for 1.8 s while
 * the new disk slides in. The old disk's flux leaves when the sequence starts, the new disk's appears when it ends
 * (the clamp closes last).
 */
#define DRIVE1541_SENSE_NONE 0u
#define DRIVE1541_SENSE_DETACH 1u    /* covered: the old disk going out */
#define DRIVE1541_SENSE_BETWEEN 2u   /* open: no disk */
#define DRIVE1541_SENSE_ATTACH 3u    /* covered: the new disk going in */
#define DRIVE1541_DETACH_CYCLES 600000u
#define DRIVE1541_BETWEEN_CYCLES 1200000u
#define DRIVE1541_ATTACH_CYCLES 1800000u

/* --- The serial bus side of VIA1 */

/* What the drive pulls on the bus: bit 0 DATA, bit 1 CLK (with the auto-acknowledge on DATA from ATN's level) */
static inline uint8_t drive1541BusPulls(const Drive1541 *d, uint8_t atnLevel) {
  const uint8_t pb = via6522PinsB(&d->via1);
  const uint8_t atnIn = (uint8_t)!atnLevel;            /* inverted: 1 = ATN asserted */
  const uint8_t atna = (uint8_t)((pb >> 4) & 1u);
  const uint8_t data = (uint8_t)(((pb >> 1) & 1u) | (atnIn ^ atna));
  const uint8_t clk = (uint8_t)((pb >> 3) & 1u);
  return (uint8_t)(data | (clk << 1));
}

/* The bus lines' levels (1 = high) as everyone sees them */
static inline uint8_t iecClkLine(const Iec *bus, const Drive1541 *d) {
  return (uint8_t)!(bus->hostClk || (d && ((drive1541BusPulls(d, iecAtn(bus)) >> 1) & 1u)));
}
static inline uint8_t iecDataLine(const Iec *bus, const Drive1541 *d) {
  return (uint8_t)!(bus->hostData || (d && (drive1541BusPulls(d, iecAtn(bus)) & 1u)));
}

/* VIA1's inputs from the bus and the jumpers */
static inline void drive1541UpdateVia1Inputs(Drive1541 *d, const Iec *bus) {
  const uint8_t atn = iecAtn(bus);
  uint8_t pb = 0xFFu;
  if (iecDataLine(bus, d)) pb &= (uint8_t)~0x01u;   /* PB0 = 1 when DATA is low */
  if (iecClkLine(bus, d)) pb &= (uint8_t)~0x04u;    /* PB2 = 1 when CLK is low */
  if (atn) pb &= (uint8_t)~0x80u;                   /* PB7 = 1 when ATN is low */
  const uint8_t jumpers = (uint8_t)((d->device - 8u) & 3u);
  pb = (uint8_t)((pb & 0x9Fu) | (jumpers << 5));
  via6522SetPortB(&d->via1, pb);
  via6522SetCa1(&d->via1, (uint8_t)!atn);
}

/* VIA2's inputs from the read logic: write protect (PB4), SYNC (PB7), the byte (port A), BYTE READY (CA1) */
static inline void drive1541UpdateVia2Inputs(Drive1541 *d) {
  const GcrHead *h = &d->head;
  uint8_t pb = 0xFFu;
  if (d->sensePhase) {
    if (d->sensePhase != DRIVE1541_SENSE_BETWEEN) pb &= (uint8_t)~0x10u;
  } else if (d->disk && d->disk->inserted && d->disk->writeProtected) {
    pb &= (uint8_t)~0x10u;
  }
  if (h->sync) pb &= (uint8_t)~0x80u;
  via6522SetPortB(&d->via2, pb);
  via6522SetPortA(&d->via2, h->writeMode ? 0xFFu : h->byte);
  via6522SetCa1(&d->via2, (uint8_t)!h->byteReady);
}

/* VIA2's outputs to the head: the stepper, the motor, the density, the mode; applied (the head synced to the cycle's
   end) only when they change */
static inline void drive1541UpdateHead(Drive1541 *d) {
  d->head.writeData = via6522PinsA(&d->via2);
  const uint8_t pb = (uint8_t)(via6522PinsB(&d->via2) & 0x67u);
  const uint8_t writeMode = (uint8_t)!via6522Cb2(&d->via2);
  if (pb == d->headPb && writeMode == d->head.writeMode) return;
  gcrSync(&d->head, (d->cycles + 1u) * 16u);
  if (pb != d->headPb) gcrSetPortB(&d->head, d->disk, pb);
  if (writeMode != d->head.writeMode) gcrSetWriteMode(&d->head, d->disk, writeMode);
  d->headPb = pb;
}

/* The written bits into the track now (before the machine reads the disk back; the write goes on) */
static void drive1541FlushWrite(Drive1541 *d) {
  gcrSync(&d->head, d->cycles * 16u);
  gcrFlushWrite(&d->head, d->disk);
  gcrReplan(&d->head);
}

/* A disk inserted, changed or taken out: the head reads the new surface from the current time on */
static void drive1541DiskChanged(Drive1541 *d) {
  gcrSync(&d->head, d->cycles * 16u);
  d->head.written = 0;                     /* a write in progress went to the disk that left */
  d->head.writeTicks = 0;
  d->head.writeStartRot = d->head.rot;
  gcrSelectTrack(&d->head, d->disk);
  gcrReplan(&d->head);
}

/* A disk change as the user makes it: the surface (already uploaded when one goes in) is out of reach at once and
   comes in when the sensor sequence ends */
static void drive1541ChangeDisk(Drive1541 *d, uint8_t insert) {
  const uint8_t hadDisk = (uint8_t)(d->disk->inserted || (d->sensePhase && d->senseInsert));
  d->disk->inserted = 0;
  drive1541DiskChanged(d);
  d->senseInsert = insert;
  if (hadDisk) {
    d->sensePhase = DRIVE1541_SENSE_DETACH;
    d->senseCycles = DRIVE1541_DETACH_CYCLES;
  } else if (insert) {
    d->sensePhase = DRIVE1541_SENSE_ATTACH;
    d->senseCycles = DRIVE1541_ATTACH_CYCLES;
  } else {
    d->sensePhase = DRIVE1541_SENSE_NONE;
    d->senseCycles = 0;
  }
}

/* The next phase of the sequence when one ends */
static void drive1541SenseNext(Drive1541 *d) {
  if (d->sensePhase == DRIVE1541_SENSE_DETACH && d->senseInsert) {
    d->sensePhase = DRIVE1541_SENSE_BETWEEN;
    d->senseCycles = DRIVE1541_BETWEEN_CYCLES;
  } else if (d->sensePhase == DRIVE1541_SENSE_BETWEEN) {
    d->sensePhase = DRIVE1541_SENSE_ATTACH;
    d->senseCycles = DRIVE1541_ATTACH_CYCLES;
  } else {
    if (d->sensePhase == DRIVE1541_SENSE_ATTACH) {
      d->disk->inserted = 1;
      drive1541DiskChanged(d);
    }
    d->sensePhase = DRIVE1541_SENSE_NONE;
  }
}

/* A disk put in or taken out with no sequence (power-on, a project's disk, tests) */
static void drive1541SenseCancel(Drive1541 *d) {
  d->sensePhase = DRIVE1541_SENSE_NONE;
  d->senseCycles = 0;
  d->senseInsert = 0;
}

/* --- Memory: 2K of RAM at $0000-$07FF (not mirrored: $0800-$17FF read the open bus, VICE's `drive/openbus` on real
   1541s, step 6g), VIA1 at $1800 and VIA2 at $1C00 each through its 1K, the DOS ROM at $C000-$FFFF, the open bus (the
   last byte on the data bus) elsewhere */

static inline uint8_t drive1541Read(Drive1541 *d, uint16_t address) {
  uint8_t value;
  if (address < 0x0800u) value = d->ram[address];
  else if (address >= 0xC000u) value = d->rom ? d->rom[address & 0x3FFFu] : 0xFFu;
  else if ((address & 0xFC00u) == 0x1800u) value = via6522Read(&d->via1, (uint8_t)address);
  else if ((address & 0xFC00u) == 0x1C00u) value = via6522Read(&d->via2, (uint8_t)address);
  else value = d->bus;
  d->bus = value;
  return value;
}

static inline void drive1541Write(Drive1541 *d, uint16_t address, uint8_t value) {
  d->bus = value;
  if (address < 0x0800u) d->ram[address] = value;
  else if ((address & 0xFC00u) == 0x1800u) via6522Write(&d->via1, (uint8_t)address, value);
  else if ((address & 0xFC00u) == 0x1C00u) via6522Write(&d->via2, (uint8_t)address, value);
}

/* A side-effect-free read (the debugger, the tests) */
static inline uint8_t drive1541Peek(const Drive1541 *d, uint16_t address) {
  if (address < 0x0800u) return d->ram[address];
  if (address >= 0xC000u) return d->rom ? d->rom[address & 0x3FFFu] : 0xFFu;
  return d->bus;
}

/* --- Lifecycle */

/* Power on: the CPU, both VIAs, RAM cleared; the scheduler for the host's crystal (`hostCrystal / hostDivider`
   host cycles per second against the drive's 16 MHz / 16) */
static void drive1541PowerOn(Drive1541 *d, const uint8_t *rom, GcrDisk *disk, uint8_t device, uint32_t hostCrystal,
                             uint32_t hostDivider) {
  m6502Init(&d->cpu, M6502_NMOS);
  via6522PowerOn(&d->via1);
  via6522PowerOn(&d->via2);
  for (uint32_t i = 0; i < sizeof d->ram; i++) d->ram[i] = 0;
  d->rom = rom;
  d->disk = disk;
  gcrHeadPowerOn(&d->head, disk);
  d->headPb = 0xFFu;       /* none yet: the first cycle applies VIA2's pins */
  d->device = device;
  d->bus = 0xFFu;
  d->ca1 = 1;
  d->accumulator = 0;
  iecReset(&d->hostSeen);
  /* --- Drive cycles per host cycle = 1 MHz / (crystal / divider) = (1 000 000 x divider) / crystal */
  d->perHostCycle = 1000000u * hostDivider;
  d->perDriveCycle = hostCrystal;
  d->cycles = 0;
  drive1541SenseCancel(d);
}

/* The bus's RESET line: the CPU and both VIAs */
static void drive1541Reset(Drive1541 *d) {
  via6522Reset(&d->via1);
  via6522Reset(&d->via2);
  m6502Reset(&d->cpu);
}

/*
 * One drive cycle: the disk to the cycle's end, the CPU's pending access, the VIAs' cycle, the head's controls, the
 * interrupt and SO lines, the CPU's next step.
 *
 * The drive's inputs see the host's ATN, CLK and DATA one drive cycle late (`hostSeen`, taken at each cycle's end;
 * the author's decision in step 6g): a line the host changes in a cycle reaches VIA1 a whole drive cycle after the
 * drive cycle that ran with it. The 6526 may take up to 1 us after its write cycle to change an output pin, and the
 * bus's round trip measured by VICE's `drive/iecdelay` (C64 -> drive -> C64) is 2.72-3.01 us on real drives and
 * 2.95 us on x64sc; without the delay Klive's was 1.94 us, and the testprogs' two-bit transfer (8-cycle slots read
 * 14 cycles after ATN) lost a slot in about one byte in twenty. The drive's own pulls and the ATN acknowledge on the
 * host's side are not delayed.
 */
/*
 * A machine's debugger hooks (the C64's drive-8 debugger, IDE_INTEGRATION.md step 7g), both nothing by default:
 *   - `DRIVE1541_AFTER_SERVE(d)`: after the CPU's access is served (the debugger's access log);
 *   - `DRIVE1541_STOP_AFTER_CYCLE(d, wasSync)`: after a drive cycle, nonzero to stop the drain there (the drive
 *     reached a breakpoint or the end of a step). The cycles the host cycle still owes the drive stay in the
 *     accumulator, and `drive1541Drain` runs them first when the machine goes on: the drive's cycles keep their
 *     place against the host's.
 */
#ifndef DRIVE1541_AFTER_SERVE
#define DRIVE1541_AFTER_SERVE(d) ((void)0)
#endif
#ifndef DRIVE1541_STOP_AFTER_CYCLE
#define DRIVE1541_STOP_AFTER_CYCLE(d, wasSync) 0u
#endif

/*
 * What changed since the last cycle of the same drain, so the next one skips the updates that would repeat (a fast
 * path: `DRIVE1541_FAST` 0 builds the reference). VIA1's inputs come from the host's lines, constant after a drain's
 * first cycle, and VIA1's own port B; VIA2's inputs from the read logic's outputs and the disk; the head's controls
 * from VIA2's outputs. So they are settled unless this is the drain's first cycle or its second (the host's lines one
 * cycle late), the read logic's outputs changed, the CPU touched the VIAs, a sensor phase ended, the head was moved,
 * or VIA2 drives its outputs by itself (the shift register, a pulse, PB7 under T1).
 */
#ifndef DRIVE1541_FAST
#define DRIVE1541_FAST 1
#endif

/* `*unsettled`: the cycles the updates must still run in, from the caller: 2 at the start of a drain */
static inline void drive1541Cycle(Drive1541 *d, const Iec *bus, uint32_t *unsettled) {
  M6502 *c = &d->cpu;
  const uint64_t target = (d->cycles + 1u) * 16u;
  if (d->head.eventAt <= target) {
    /* --- Most events only move the read register: the VIA sees the byte, BYTE READY and SYNC */
    const GcrHead *h = &d->head;
    const uint32_t seen = (uint32_t)(h->byte | (h->byteReady << 8) | (h->sync << 16));
    gcrRunEvents(&d->head, target);
    if (seen != (uint32_t)(h->byte | (h->byteReady << 8) | (h->sync << 16))) *unsettled = 2u;
  }
  if (!DRIVE1541_FAST) *unsettled = 2u;
  /* --- An access to $1800-$1FFF: a VIA */
  if ((c->addr & 0xF800u) == 0x1800u) *unsettled = 2u;
  const uint32_t update = *unsettled;
  if (update) {
    drive1541UpdateVia1Inputs(d, &d->hostSeen);
    drive1541UpdateVia2Inputs(d);
  }
  if (c->rw) c->data = drive1541Read(d, c->addr);
  else drive1541Write(d, c->addr, c->data);
  DRIVE1541_AFTER_SERVE(d);
  via6522Tick(&d->via1);
  via6522Tick(&d->via2);
  if (update || via6522DrivesItself(&d->via2)) {
    const uint8_t pins = d->headPb, mode = d->head.writeMode;
    drive1541UpdateHead(d);
    *unsettled = update ? update - 1u : 0u;
    if (pins != d->headPb || mode != d->head.writeMode) *unsettled = 2u;
  }
  c->irq = (uint8_t)(d->via1.irq || d->via2.irq);
  c->so = (uint8_t)(d->head.byteReady && via6522Ca2(&d->via2));
  m6502Tick(c);
  d->hostSeen = *bus;
  d->cycles++;
  if (d->senseCycles && !--d->senseCycles) {
    drive1541SenseNext(d);
    *unsettled = 2u;
  }
}

/* The drive cycles the host has yielded and the drive has not run yet; nonzero when a stop hook ended it early */
static inline uint32_t drive1541Drain(Drive1541 *d, const Iec *bus) {
  uint32_t unsettled = 2u;
  while (d->accumulator >= d->perDriveCycle) {
    d->accumulator -= d->perDriveCycle;
    const uint8_t wasSync = d->cpu.sync;
    drive1541Cycle(d, bus, &unsettled);
    if (DRIVE1541_STOP_AFTER_CYCLE(d, wasSync)) return 1u;
  }
  return 0u;
}

/* Whether the drive owes cycles a stop left (`drive1541Drain` runs them before the host's next cycle) */
static inline uint32_t drive1541Owes(const Drive1541 *d) { return d->accumulator >= d->perDriveCycle; }

/* After a host cycle: the drive cycles it yields (0, 1 or 2); nonzero when a stop hook ended them early */
static inline uint32_t drive1541Tick(Drive1541 *d, const Iec *bus) {
  d->accumulator += d->perHostCycle;
  return drive1541Drain(d, bus);
}
