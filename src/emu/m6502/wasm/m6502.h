/*
 * The shared 6502-family CPU (`dev/plans/commodore/CPU_6502_CORE.md`, decision D5).
 *
 * Klive's own code, written from the research pack `dev/research/commodore/CPU_6502_FAMILY.md`
 * (cited as CPU §n). Read `README.md` beside this file first.
 *
 * Cycle-stepped and instance-based: one `m6502Tick` per CPU cycle, and no file-scope state, so a
 * translation unit can hold several CPUs (a C64 and its 1541; the C128's 8502 beside the Z80, whose
 * global is `cpu`: this core never uses that name).
 *
 * The bus contract. Before each tick the machine serves the request the previous tick left on the
 * pins: for a read (`rw == 1`) it puts the byte at `addr` into `data`; for a write it stores `data` at
 * `addr`. Then it calls `m6502Tick`, which finishes that cycle's work and leaves the next request.
 */
#ifndef KLIVE_M6502_H
#define KLIVE_M6502_H

#include <stdint.h>

/* --- The family members (CPU §1.1) */
#define M6502_NMOS 0 /* VIC-20, 1540/1541/1571 drives: SO and SYNC pins, no port */
#define M6502_6510 1 /* C64 breadbin: 6-bit port, bits 6/7 floating */
#define M6502_8500 2 /* C64C: as the 6510, a slower fade */
#define M6502_8502 3 /* C128: 7-bit port (bit 6 = CAPS LOCK sense), bit 7 floating */
#define M6502_7501 4 /* C16, C116, Plus/4: 7-bit port without P5, no NMI pin */

/* --- The status register's bits */
#define M6502_FC 0x01
#define M6502_FZ 0x02
#define M6502_FI 0x04
#define M6502_FD 0x08
#define M6502_FB 0x10 /* exists only in the byte BRK/PHP push */
#define M6502_FU 0x20 /* always 1 */
#define M6502_FV 0x40
#define M6502_FN 0x80

/* --- Why the next instruction is the BRK sequence instead of a fetched opcode */
#define M6502_BRK_IRQ 0x01
#define M6502_BRK_NMI 0x02
#define M6502_BRK_RESET 0x04

/* --- The shadow call stack (CPU_6502_CORE.md §2.3): what a frame was entered by */
#define M6502_FRAME_JSR 1
#define M6502_FRAME_BRK 2
#define M6502_FRAME_IRQ 3
#define M6502_FRAME_NMI 4
#define M6502_CALL_STACK_DEPTH 64

typedef struct M6502Frame {
  uint16_t returnAddress; /* where the frame's RTS/RTI lands */
  uint8_t sBefore;        /* S before the call pushed anything: the frame ends when S is back there */
  uint8_t kind;           /* M6502_FRAME_* */
} M6502Frame;

typedef struct M6502 {
  /* --- Output pins: the request the machine serves before the next tick */
  uint16_t addr;
  uint8_t data;
  uint8_t rw;    /* 1 = read, 0 = write */
  uint8_t sync;  /* 1 = this read is an opcode fetch */
  uint8_t dummy; /* 1 = a dummy access of the addressing mode, or an RMW's first (old-value) write */
  uint8_t code;  /* 1 = this read fetches an instruction byte (the opcode, an operand, BRK's padding) */

  /* --- Input pins, 1 = asserted (the line is low); the machine sets them before a tick */
  uint8_t rdy; /* the halt request (BA): stops the CPU on read cycles only (CPU §4.1) */
  uint8_t irq; /* level */
  uint8_t nmi; /* edge: high-to-low (CPU §3.1) */
  uint8_t so;  /* edge: a falling edge sets V (CPU §4.4); NMOS only */

  /* --- Registers */
  uint16_t pc;
  uint8_t a, x, y, s, p;

  /* --- The decoder: (opcode << 3) | the cycle step; the effective address; scratch */
  uint16_t ir;
  uint16_t ea;
  uint8_t tmp;
  uint8_t crossed; /* the indexed address crossed a page */

  /* --- Interrupts (CPU §3) */
  uint8_t brkFlags;  /* M6502_BRK_*: the pending BRK sequence is an interrupt or a reset */
  uint8_t noPoll;    /* the fetch right after a BRK/interrupt sequence polls nothing */
  uint32_t irqPip;   /* one bit per cycle: the IRQ line was asserted with I clear */
  uint32_t nmiPip;   /* one bit per cycle: an NMI edge; saturates at bit 2 (latched) */
  uint8_t nmiLast, soLast;

  /* --- RDY and JAM */
  uint8_t halted;     /* this cycle's read is held by RDY */
  uint8_t haltedPrev; /* the cycle before the current one was held (the SHx opcodes read it) */
  uint8_t jammed;     /* a JAM opcode stopped the CPU; only a reset releases it (CPU §6.5) */

  /* --- Configuration */
  uint8_t variant;
  uint8_t hasNmi;
  uint8_t aneMagic; /* ANE ($8B): A = (A | aneMagic) & X & imm (CPU §6.3) */
  uint8_t lxaMagic; /* LXA ($AB): A = X = (A | lxaMagic) & imm */

  /* --- The processor port at $00/$01 (CPU §1.3-§1.7); unused on the NMOS 6502 */
  uint8_t hasPort;
  uint8_t portDdr;       /* $00: 1 = output */
  uint8_t portData;      /* $01: the output latch */
  uint8_t portIn;        /* the levels the machine puts on the connected pins (inputs) */
  uint8_t portConnected; /* bits with a pin */
  uint8_t portFloating;  /* bits with a latch but no pin: they hold a charge, then fade */
  uint8_t portAbsent;    /* bits with no latch at all: read as 0 (the 7501's P5) */
  uint8_t portCharge;    /* the last value driven onto the floating bits */
  uint32_t portFadeCycles;
  uint64_t portFadeAt[8];

  /* --- Debugging and time */
  uint16_t opStart; /* the address of the instruction being executed (the last SYNC's PC) */
  uint64_t cycles;  /* ticks since init, halted ones included */

  /* --- The shadow call stack: pushed by JSR, BRK, IRQ and NMI, popped at an instruction boundary once
     --- S is back at or above a frame's `sBefore` (RTS, RTI, PLA/PLA, TXS). Machine state: saved with
     --- the CPU (trap T2) */
  M6502Frame callStack[M6502_CALL_STACK_DEPTH];
  uint8_t callDepth;
} M6502;

/* --- The per-instruction data-access log of a debug run (CPU_NEUTRAL_DEBUGGING.md §2.1): the machine's
   --- bus function records each non-dummy access while capturing (README, CQ3). Debugging state, so a
   --- machine keeps it outside the CPU and lists it volatile (trap T9). An entry has the Z80 log's format,
   --- so the hosts read both alike: the address, the value << 16, and M6502_ACCESS_WRITE for a write. */
#define M6502_ACCESS_LOG_CAPACITY 16u
#define M6502_ACCESS_WRITE 0x01000000u

typedef struct M6502AccessLog {
  uint32_t entries[M6502_ACCESS_LOG_CAPACITY];
  uint32_t count;
  uint32_t overflows;
} M6502AccessLog;

static inline void m6502AccessLogRecord(M6502AccessLog *log, uint16_t address, uint8_t value, uint8_t isWrite) {
  if (log->count < M6502_ACCESS_LOG_CAPACITY) {
    log->entries[log->count++] = (uint32_t)address | ((uint32_t)value << 16) | (isWrite ? M6502_ACCESS_WRITE : 0u);
  } else {
    log->overflows++;
  }
}

/* The frame a step-out returns from: its return address, 0xFFFFFFFF when nothing was called */
uint32_t m6502StepOutAddress(const M6502 *c);
/* Interrupt handlers (IRQ, NMI) running now */
uint32_t m6502InterruptDepth(const M6502 *c);

void m6502Init(M6502 *c, uint8_t variant);
void m6502Reset(M6502 *c);
void m6502SetPc(M6502 *c, uint16_t pc);
void m6502Tick(M6502 *c);

/* --- The processor port: the machine routes CPU accesses of $00/$01 here (the bus write still
   --- reaches the RAM underneath, with the machine's value; CPU §1.3) */
uint8_t m6502PortRead(M6502 *c, uint16_t address);
void m6502PortWrite(M6502 *c, uint16_t address, uint8_t value);

#endif
