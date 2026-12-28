/*
 * What is plugged into the backplane. One core has every module; at power-on the host names the model's
 * (`rc2014Profiles.ts`), and the memory's pages and the port table are built from it. A port access is one look into the
 * table, whatever the model (plan §3.1). In no kit do two modules answer one port (plan §2.2).
 *
 * The numbers of the configuration, shared with `rc2014Profiles.ts`:
 */
/* --- Memory. ROM at 0000h-1FFFh and 32K RAM (Classic II, RP §4); 8K or 16K of ROM and 32K RAM (Mini II, RP §4); ROM that
   pages out for 64K RAM on the Pro and on the Mini II's CP/M kit (RP §5); the Zed's 512K ROM and 512K RAM (RP §6) */
#define RC2014_MEMORY_CLASSIC 0u
#define RC2014_MEMORY_MINI2 1u
#define RC2014_MEMORY_PRO 2u
#define RC2014_MEMORY_MINI2_CPM 3u
#define RC2014_MEMORY_ZED 4u
#define RC2014_MEMORY_COUNT 5u
/* --- Serial: none, the 68B50 at 80h-BFh (RP §7.1), the SIO/2 at 80h-87h (RP §7.2), or 16C550s: one at 80h-87h, or two, the
   second at 88h-8Fh (RP §7.3) */
#define RC2014_SERIAL_NONE 0u
#define RC2014_SERIAL_ACIA 1u
#define RC2014_SERIAL_SIO 2u
#define RC2014_SERIAL_UART 3u
#define RC2014_SERIAL_UART2 4u
/* --- The Digital I/O module at port 0, or not (RP §10); the Compact Flash module at 10h-17h, or not (RP §8); the clock module
   at C0h, or not (RP §13) */
/* --- The sound module (RP §14): none; revision 5 at D8h and D0h; revision 6 at A0h (MSX) or 50h (ColecoVision) */
#define RC2014_SOUND_NONE 0u
#define RC2014_SOUND_REV5 1u
#define RC2014_SOUND_MSX 2u
#define RC2014_SOUND_COLECO 3u

static uint8_t rc2014MemoryModule = RC2014_MEMORY_CLASSIC;
static uint8_t rc2014SerialModule = RC2014_SERIAL_ACIA;
static uint8_t rc2014DigitalModule = 1u;
static uint8_t rc2014CfModule;
static uint8_t rc2014ClockModule;
static uint8_t rc2014SoundModule;

/*
 * What answers a port, and the I/O log's device numbers (`src/common/rc2014/portMap.ts`). The table holds the even ones;
 * a chip whose register is another one to a write has the next number for it
 */
#define RC2014_DEVICE_ACIA_STATUS 0u
#define RC2014_DEVICE_ACIA_CONTROL 1u
#define RC2014_DEVICE_ACIA_RX 2u
#define RC2014_DEVICE_ACIA_TX 3u
#define RC2014_DEVICE_DIGITAL_IN 4u
#define RC2014_DEVICE_DIGITAL_OUT 5u
/* The paging ports: reads and writes do the same (RP §5) */
#define RC2014_DEVICE_ROM_IN 6u
#define RC2014_DEVICE_PAGE_FLIP 7u
/* The Zed's page numbers, plus the window, and its enable latch: writes only (RP §6) */
#define RC2014_DEVICE_ZED_WINDOW 8u
#define RC2014_DEVICE_ZED_ENABLE 12u
/* The Compact Flash card's registers: plus the offset, and 8 more for a write */
#define RC2014_DEVICE_CF 0x10u
#define RC2014_DEVICE_CF_WRITE 0x08u
/*
 * The SIO's control ports: the log has the register, so a write is this plus the register's number, for channel B plus 8
 * more, and a read plus 16. The data ports: the odd number is a write
 */
#define RC2014_DEVICE_SIO_CONTROL 0x20u
#define RC2014_DEVICE_SIO_CHANNEL_B 0x08u
#define RC2014_DEVICE_SIO_READ 0x10u
#define RC2014_DEVICE_SIO_DATA_A 0x40u
#define RC2014_DEVICE_SIO_DATA_B 0x42u
/* The clock module, and the sound module: its register select, its data, and what a read gives. On revision 5 one port selects
   and reads: the table has RC2014_DEVICE_PSG_REGISTER for it, the log the one it was */
#define RC2014_DEVICE_RTC_IN 0x44u
#define RC2014_DEVICE_RTC_OUT 0x45u
#define RC2014_DEVICE_PSG_SELECT 0x46u
#define RC2014_DEVICE_PSG_DATA 0x47u
#define RC2014_DEVICE_PSG_READ 0x48u
#define RC2014_DEVICE_PSG_REGISTER 0x49u
/* The 16C550s: plus the register, 8 for a write, 16 for the second chip. While LCR has the divisor in registers 0 and 1, the log
   names that: plus the byte, 2 for a write, 4 for the second chip */
#define RC2014_DEVICE_UART 0x50u
#define RC2014_DEVICE_UART_WRITE 0x08u
#define RC2014_DEVICE_UART_B 0x10u
#define RC2014_DEVICE_UART_DIVISOR 0x70u
#define RC2014_DEVICE_NONE 0xffu

static inline uint8_t rc2014HasPageRegister(void) {
  return rc2014MemoryModule == RC2014_MEMORY_PRO || rc2014MemoryModule == RC2014_MEMORY_MINI2_CPM;
}

/* By the low byte of the address: the bus's upper half is not decoded by any module (RP §7.1) */
static uint8_t rc2014PortTable[256];

static void rc2014BuildPortTable(void) {
  for (uint32_t port = 0u; port < 256u; port++) {
    uint8_t device = RC2014_DEVICE_NONE;
    if (rc2014SerialModule == RC2014_SERIAL_ACIA && (port & 0xc0u) == 0x80u) {
      device = (port & 1u) ? RC2014_DEVICE_ACIA_RX : RC2014_DEVICE_ACIA_STATUS;
    }
    /* --- A1 picks the channel, A0 its data; A2 is not decoded (RP §7.2) */
    if (rc2014SerialModule == RC2014_SERIAL_SIO && (port & 0xf8u) == 0x80u) {
      static const uint8_t sio[4] = {RC2014_DEVICE_SIO_CONTROL, RC2014_DEVICE_SIO_DATA_A,
                                     RC2014_DEVICE_SIO_CONTROL + RC2014_DEVICE_SIO_CHANNEL_B, RC2014_DEVICE_SIO_DATA_B};
      device = sio[port & 3u];
    }
    /* --- A7 = 1 and A4 = 0; A6, A5 and A3 are the jumper's, A2-A0 the register (RP §7.3) */
    if (rc2014SerialModule >= RC2014_SERIAL_UART && (port & 0xf8u) == 0x80u) device = RC2014_DEVICE_UART + (port & 7u);
    if (rc2014SerialModule == RC2014_SERIAL_UART2 && (port & 0xf8u) == 0x88u) {
      device = RC2014_DEVICE_UART + RC2014_DEVICE_UART_B + (port & 7u);
    }
    if (rc2014ClockModule && port == 0xc0u) device = RC2014_DEVICE_RTC_IN;
    /* --- Revision 5: 110x xx0x with A4 = 1, A3 picks the register's port. Revision 6: three ports at the base (RP §14) */
    if (rc2014SoundModule == RC2014_SOUND_REV5 && (port & 0xf2u) == 0xd0u) {
      device = (port & 8u) ? RC2014_DEVICE_PSG_REGISTER : RC2014_DEVICE_PSG_DATA;
    }
    if ((rc2014SoundModule == RC2014_SOUND_MSX && port >= 0xa0u && port <= 0xa2u) ||
        (rc2014SoundModule == RC2014_SOUND_COLECO && port >= 0x50u && port <= 0x52u)) {
      device = RC2014_DEVICE_PSG_SELECT + (port & 3u);
    }
    /* --- 30h-37h and 38h-3Fh. The Pro's card does not look at A7, the Mini II's kit does (RP §5) */
    if (rc2014HasPageRegister() && ((rc2014MemoryModule == RC2014_MEMORY_PRO ? port & 0x7fu : port) & 0xf0u) == 0x30u) {
      device = (port & 8u) ? RC2014_DEVICE_PAGE_FLIP : RC2014_DEVICE_ROM_IN;
    }
    /* --- 70h-7Fh: A2 picks the latch, A1 and A0 the window; A3 is not decoded (RP §6) */
    if (rc2014MemoryModule == RC2014_MEMORY_ZED && (port & 0xf0u) == 0x70u) {
      device = (port & 4u) ? RC2014_DEVICE_ZED_ENABLE : RC2014_DEVICE_ZED_WINDOW + (port & 3u);
    }
    /* --- 10h-17h. The Pro's module does not look at A7 (RP §8) */
    if (rc2014CfModule && ((rc2014MemoryModule == RC2014_MEMORY_MINI2_CPM ? port : port & 0x7fu) & 0xf8u) == 0x10u) {
      device = RC2014_DEVICE_CF + (port & 7u);
    }
    /* --- The module decodes all of A2-A7, and its jumper is on 0 (RP §10) */
    if (rc2014DigitalModule && port == 0u) device = RC2014_DEVICE_DIGITAL_IN;
    rc2014PortTable[port] = device;
  }
}

/* The model's modules, before power-on */
void rc2014Configure(uint32_t memory, uint32_t serial, uint32_t digital, uint32_t compactFlash, uint32_t clock, uint32_t sound) {
  rc2014MemoryModule = memory < RC2014_MEMORY_COUNT ? (uint8_t)memory : RC2014_MEMORY_CLASSIC;
  rc2014SerialModule = serial <= RC2014_SERIAL_UART2 ? (uint8_t)serial : RC2014_SERIAL_NONE;
  rc2014DigitalModule = digital ? 1u : 0u;
  rc2014CfModule = compactFlash ? 1u : 0u;
  rc2014ClockModule = clock ? 1u : 0u;
  /* --- The 68B50 has A0h too: the sound card cannot be there beside it */
  const uint8_t collides = rc2014SerialModule == RC2014_SERIAL_ACIA && sound == RC2014_SOUND_MSX;
  rc2014SoundModule = sound <= RC2014_SOUND_COLECO && !collides ? (uint8_t)sound : RC2014_SOUND_NONE;
}

/* The device that answers an address, for the tests of the port map */
uint32_t rc2014DecodePort(uint32_t address) { return rc2014PortTable[address & 0xffu]; }
