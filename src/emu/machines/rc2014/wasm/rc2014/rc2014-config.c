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
/* --- Serial: none, the 68B50 at 80h-BFh (RP §7.1), or the SIO/2 at 80h-87h (RP §7.2) */
#define RC2014_SERIAL_NONE 0u
#define RC2014_SERIAL_ACIA 1u
#define RC2014_SERIAL_SIO 2u
/* --- The Digital I/O module at port 0, or not (RP §10); the Compact Flash module at 10h-17h, or not (RP §8) */

static uint8_t rc2014MemoryModule = RC2014_MEMORY_CLASSIC;
static uint8_t rc2014SerialModule = RC2014_SERIAL_ACIA;
static uint8_t rc2014DigitalModule = 1u;
static uint8_t rc2014CfModule;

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
void rc2014Configure(uint32_t memory, uint32_t serial, uint32_t digital, uint32_t compactFlash) {
  rc2014MemoryModule = memory < RC2014_MEMORY_COUNT ? (uint8_t)memory : RC2014_MEMORY_CLASSIC;
  rc2014SerialModule = serial <= RC2014_SERIAL_SIO ? (uint8_t)serial : RC2014_SERIAL_NONE;
  rc2014DigitalModule = digital ? 1u : 0u;
  rc2014CfModule = compactFlash ? 1u : 0u;
}

/* The device that answers an address, for the tests of the port map */
uint32_t rc2014DecodePort(uint32_t address) { return rc2014PortTable[address & 0xffu]; }
