/*
 * The IEC serial bus (`dev/plans/commodore/DRIVE_1541.md` §2; research DRIVE §4.1, §4.4). Klive's own code.
 *
 * ATN, CLK and DATA are open-collector, wired-AND: any device pulls a line low, a released line floats high. Each
 * side records what it pulls (1 = pulling low); a line's level is resolved when it is read, so a change by one side
 * is seen at once by the other's next read. The host owns ATN; the drive's DATA includes its auto-acknowledge (the
 * XOR of ATN-in and VIA1 PB4), which `drive1541.c` computes from the current ATN whenever DATA is resolved, so it
 * follows the host's ATN without the drive's CPU running (DRIVE §4.4). The drive's inputs see the host's pulls one
 * drive cycle late (`drive1541Cycle`).
 */

typedef struct Iec {
  /* --- What the host pulls low (C64: CIA2 PA3-PA5 through the 7406 inverters) */
  uint8_t hostAtn, hostClk, hostData;
} Iec;

static inline void iecReset(Iec *bus) { bus->hostAtn = bus->hostClk = bus->hostData = 0; }

/* ATN's level: 1 = high (released) */
static inline uint8_t iecAtn(const Iec *bus) { return (uint8_t)!bus->hostAtn; }
