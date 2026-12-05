/*
 * The 6502 execution-history recorder's declarations (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §2.1,
 * step 7b). A core that records history includes this file BEFORE `m6502.c` (which then calls
 * `M6502_HISTORY_HOOK` at every opcode fetch) and `m6502-history.c` after everything its
 * `M6502_HISTORY_*` macros use. While recording is off, a fetch pays a load and a compare.
 *
 * The header has the Z80 recorder's layout (`z80-history.h`), so the TypeScript reader parses both; its
 * magic, "KH65", says the records are 6502 records. Reverse debugging's fields (the stop target, verify)
 * are the Z80's too (C64 Phase 7f).
 */
#ifndef KLIVE_M6502_HISTORY_H
#define KLIVE_M6502_HISTORY_H

#include <stdint.h>

typedef struct M6502HistoryHeader {
  uint32_t magic;      /* 0: "KH65" */
  uint16_t version;    /* 4 */
  uint16_t recordSize; /* 6 */
  uint32_t capacity;   /* 8: records, a power of two */
  uint32_t enabled;    /* 12 */
  uint32_t count;      /* 16: records held, saturates at the capacity */
  uint32_t writeIndex; /* 20: the slot the next record goes to */
  uint32_t newestSequenceLo; /* 24 */
  uint32_t newestSequenceHi; /* 28 */
  uint32_t generation; /* 32: bumped by every clear */
  uint32_t ringOffset; /* 36: where the records start in linear memory */
  uint32_t targetSequenceLo; /* 40: reverse debugging's stop target */
  uint32_t targetSequenceHi; /* 44 */
  uint32_t targetSub;  /* 48 */
  uint32_t stopState;  /* 52 */
  uint32_t targetPhase; /* 56 */
  uint32_t verifyState; /* 60 */
  uint32_t verifyStagedLo; /* 64 */
  uint32_t verifyHeldLo; /* 68 */
  uint32_t verifyPcSp; /* 72 */
  uint32_t verifyAf;   /* 76 */
} M6502HistoryHeader;

static M6502HistoryHeader m6502HistoryHeader;

/* Records the instruction (or the interrupt/reset sequence) the CPU is about to start; see the .c */
static void m6502HistoryRecord(const M6502 *c, uint32_t cpuIndex);

/* Whether an armed replay target is reached (see the .c): a core asks at its instruction boundaries */
static uint32_t m6502HistoryStopNow(void);

#endif
