/*
 * The 1541 disk drive (`dev/plans/commodore/DRIVE_1541.md` §4.1, §5; research DRIVE §1.2-§1.5, §4.4). Klive's own
 * code. Step 6c: the drive's computer without its disk: a 6502 (NMOS) at 1 MHz, 2K of RAM, VIA1 on the serial bus,
 * VIA2 on the (absent) disk, the 16K DOS ROM; the disk process comes with step 6d.
 *
 * - Memory (DRIVE §1.3): RAM $0000-$07FF, mirrored to $0FFF; VIA1 $1800, VIA2 $1C00, each mirrored through its 1K;
 *   the ROM $C000-$FFFF; elsewhere open bus, the last byte on the drive's data bus (plan R5, DRIVE OQ5).
 * - VIA1 (DRIVE §1.4): PB0 DATA in, PB2 CLK in, PB7 ATN in, all inverted (1 = the line is low); PB1 DATA out, PB3
 *   CLK out (1 = pull low); PB4 ATNA; PB5-PB6 the device number's jumpers (device 8 + n); CA1 ATN in (inverted).
 *   The DATA line the drive pulls is PB1 OR (ATN-in XOR ATNA), the auto-acknowledge (DRIVE §4.4). Port pins
 *   configured as inputs float high, as the VIA's do: through the 7406s they pull the lines until the DOS sets
 *   its direction register, as on the board.
 * - VIA2 (DRIVE §1.5): PB4 the write-protect sensor (1 = not protected), PB7 SYNC (1 = none), CA1 BYTE READY; the
 *   head, the motor and the LED are its outputs. Without a disk (6c) nothing is read.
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
  /* --- The scheduler: drive time units per host cycle and per drive cycle (exact integers per host model) */
  uint32_t accumulator, perHostCycle, perDriveCycle;
  uint64_t cycles;         /* drive cycles since power-on */
} Drive1541;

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

/* VIA2's inputs without a disk: not write-protected (PB4 = 1), no SYNC (PB7 = 1) */
static inline void drive1541UpdateVia2Inputs(Drive1541 *d) { via6522SetPortB(&d->via2, 0xFFu); }

/* --- Memory */

static inline uint8_t drive1541Read(Drive1541 *d, uint16_t address) {
  uint8_t value;
  if (address < 0x1000u) value = d->ram[address & 0x7FFu];
  else if (address >= 0xC000u) value = d->rom ? d->rom[address & 0x3FFFu] : 0xFFu;
  else if ((address & 0xFC00u) == 0x1800u) value = via6522Read(&d->via1, (uint8_t)address);
  else if ((address & 0xFC00u) == 0x1C00u) value = via6522Read(&d->via2, (uint8_t)address);
  else value = d->bus;
  d->bus = value;
  return value;
}

static inline void drive1541Write(Drive1541 *d, uint16_t address, uint8_t value) {
  d->bus = value;
  if (address < 0x1000u) d->ram[address & 0x7FFu] = value;
  else if ((address & 0xFC00u) == 0x1800u) via6522Write(&d->via1, (uint8_t)address, value);
  else if ((address & 0xFC00u) == 0x1C00u) via6522Write(&d->via2, (uint8_t)address, value);
}

/* A side-effect-free read (the debugger, the tests) */
static inline uint8_t drive1541Peek(const Drive1541 *d, uint16_t address) {
  if (address < 0x1000u) return d->ram[address & 0x7FFu];
  if (address >= 0xC000u) return d->rom ? d->rom[address & 0x3FFFu] : 0xFFu;
  return d->bus;
}

/* --- Lifecycle */

/* Power on: the CPU, both VIAs, RAM cleared; the scheduler for the host's crystal (`hostCrystal / hostDivider`
   host cycles per second against the drive's 16 MHz / 16) */
static void drive1541PowerOn(Drive1541 *d, const uint8_t *rom, uint8_t device, uint32_t hostCrystal, uint32_t hostDivider) {
  m6502Init(&d->cpu, M6502_NMOS);
  via6522PowerOn(&d->via1);
  via6522PowerOn(&d->via2);
  for (uint32_t i = 0; i < sizeof d->ram; i++) d->ram[i] = 0;
  d->rom = rom;
  d->device = device;
  d->bus = 0xFFu;
  d->ca1 = 1;
  d->accumulator = 0;
  /* --- Drive cycles per host cycle = 1 MHz / (crystal / divider) = (1 000 000 x divider) / crystal */
  d->perHostCycle = 1000000u * hostDivider;
  d->perDriveCycle = hostCrystal;
  d->cycles = 0;
}

/* The bus's RESET line: the CPU and both VIAs */
static void drive1541Reset(Drive1541 *d) {
  via6522Reset(&d->via1);
  via6522Reset(&d->via2);
  m6502Reset(&d->cpu);
}

/* One drive cycle: the CPU's pending access, the VIAs' cycle, the interrupt line, the CPU's next step */
static inline void drive1541Cycle(Drive1541 *d, const Iec *bus) {
  M6502 *c = &d->cpu;
  drive1541UpdateVia1Inputs(d, bus);
  drive1541UpdateVia2Inputs(d);
  if (c->rw) c->data = drive1541Read(d, c->addr);
  else drive1541Write(d, c->addr, c->data);
  via6522Tick(&d->via1);
  via6522Tick(&d->via2);
  c->irq = (uint8_t)(d->via1.irq || d->via2.irq);
  m6502Tick(c);
  d->cycles++;
}

/* After a host cycle: the drive cycles it yields (0, 1 or 2) */
static inline void drive1541Tick(Drive1541 *d, const Iec *bus) {
  d->accumulator += d->perHostCycle;
  while (d->accumulator >= d->perDriveCycle) {
    d->accumulator -= d->perDriveCycle;
    drive1541Cycle(d, bus);
  }
}
