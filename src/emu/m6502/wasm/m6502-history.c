/*
 * The 6502 execution-history recorder: a ring of the most recent instructions and interrupt/reset
 * sequences, each with the CPU state *before* it ran (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md`
 * §2.1, step 7b; the Z80's is `src/emu/z80/wasm/z80-history.c`, whose design this follows).
 *
 * A core includes `m6502-history.h` before `m6502.c`, defines `M6502_HISTORY_HOOK(c)` to call
 * `m6502HistoryRecord` (with the CPU's index on a machine with several), and includes this file after
 * defining:
 *   - `M6502_HISTORY_CAPACITY`: the ring's size in records, a power of two;
 *   - `M6502_HISTORY_PEEK(address)`: a side-effect-free byte read through the CPU's current map;
 *   - optionally `M6502_HISTORY_CONTEXT(kind, out16)`: the machine's 16-byte context (zeros by default);
 *   - optionally `M6502_HISTORY_FRAME()` and `M6502_HISTORY_FRAME_TACT()`: the frame counter and the
 *     position in the frame (zero by default);
 *   - optionally `M6502_HISTORY_PHASE()`: 0 when the CPU stands at an instruction boundary (its next
 *     cycle is an opcode fetch), 1 inside an instruction (0 by default: a core whose runs all end on a
 *     boundary).
 *
 * The ring logic is a copy of the Z80 recorder's, not a shared file: sharing it would change every Z80
 * core's binary (the step-2 decision; recorded as technical debt in the plan). Reverse debugging's
 * positions, stop target, rewind and verification (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D3, D4, D9) are
 * the Z80's too, simpler: a 6502 record is never staged and dropped (no HALT or forced-NOP runs), so its
 * units are always 1, and a position's phase only says whether the CPU is inside the newest record's
 * instruction (C64 Phase 7f).
 */

#ifndef M6502_HISTORY_CAPACITY
#error "M6502_HISTORY_CAPACITY must be defined before including m6502-history.c"
#endif
#if (M6502_HISTORY_CAPACITY & (M6502_HISTORY_CAPACITY - 1)) != 0
#error "M6502_HISTORY_CAPACITY must be a power of two"
#endif
#ifndef M6502_HISTORY_PEEK
#error "M6502_HISTORY_PEEK(address) must be defined before including m6502-history.c"
#endif
#ifndef M6502_HISTORY_CONTEXT
#define M6502_HISTORY_CONTEXT(kind, out16) ((void)0)
#endif
#ifndef M6502_HISTORY_FRAME
#define M6502_HISTORY_FRAME() 0u
#endif
#ifndef M6502_HISTORY_FRAME_TACT
#define M6502_HISTORY_FRAME_TACT() 0u
#endif
#ifndef M6502_HISTORY_PHASE
#define M6502_HISTORY_PHASE() 0u
#endif

/* The stop target's and the verification's states (`z80-history.h`'s numbers: the reader is shared) */
#define M6502_HISTORY_STOP_ARMED 0x01u
#define M6502_HISTORY_STOP_REACHED 0x02u
#define M6502_HISTORY_VERIFY_ON 0x01u
#define M6502_HISTORY_VERIFY_MISMATCH 0x02u

#define M6502_HISTORY_MAGIC 0x3536484bu /* "KH65" */
#define M6502_HISTORY_VERSION 1u
#define M6502_HISTORY_MASK ((uint32_t)(M6502_HISTORY_CAPACITY) - 1u)

/* Record kinds: the Z80's numbers where they mean the same (`HistoryKind` in `historyRecord.ts`) */
#define M6502_HISTORY_KIND_INSTRUCTION 0u
#define M6502_HISTORY_KIND_IRQ 1u
#define M6502_HISTORY_KIND_NMI 2u
#define M6502_HISTORY_KIND_RESET 6u

/* Record flags (byte 13) */
#define M6502_HISTORY_FLAG_IRQ_LINE 0x10u
#define M6502_HISTORY_FLAG_NMI_LINE 0x40u

/*
 * One record, 64 bytes, little-endian. The fields every record shares sit where the Z80's do (sequence,
 * frame, kind, flags, repeat, PC, SP at 38, the bytes and the context), so the ring reader and the
 * interrupt-service scan treat both alike; the 6502's registers take the Z80's register-pair bytes.
 */
typedef struct M6502HistoryRecord {
  uint32_t sequence;  /* 0: low 32 bits */
  uint32_t frame;     /* 4 */
  uint32_t frameTact; /* 8 */
  uint8_t kind;       /* 12 */
  uint8_t flags;      /* 13 */
  uint16_t repeat;    /* 14: always 1 (nothing coalesces yet) */
  uint16_t pc;        /* 16 */
  uint8_t a;          /* 18 */
  uint8_t x;          /* 19 */
  uint8_t y;          /* 20 */
  uint8_t s;          /* 21 */
  uint8_t p;          /* 22 */
  uint8_t cpuIndex;   /* 23: which CPU of the machine (0: the main one) */
  uint32_t cyclesLo;  /* 24: the CPU's cycle count before the record's event */
  uint32_t cyclesHi;  /* 28 */
  uint8_t reserved[6]; /* 32 */
  uint16_t sp;        /* 38: $0100 + S, where the Z80's SP is */
  uint8_t reserved2[4]; /* 40 */
  uint8_t bytes[4];   /* 44: the opcode and the bytes after it */
  uint8_t context[16]; /* 48 */
} M6502HistoryRecord;

_Static_assert(sizeof(M6502HistoryRecord) == 64, "a 6502 history record is 64 bytes");
_Static_assert(sizeof(M6502HistoryHeader) == 80, "the history header is 80 bytes");

static M6502HistoryRecord m6502HistoryRing[M6502_HISTORY_CAPACITY] __attribute__((aligned(64)));

static void m6502HistoryEnsureHeader(void) {
  if (m6502HistoryHeader.magic == M6502_HISTORY_MAGIC) return;
  m6502HistoryHeader.magic = M6502_HISTORY_MAGIC;
  m6502HistoryHeader.version = M6502_HISTORY_VERSION;
  m6502HistoryHeader.recordSize = (uint16_t)sizeof(M6502HistoryRecord);
  m6502HistoryHeader.capacity = (uint32_t)(M6502_HISTORY_CAPACITY);
  m6502HistoryHeader.ringOffset = (uint32_t)(uintptr_t)m6502HistoryRing;
}

/*
 * Called at the opcode fetch, after the CPU decided whether an interrupt or a reset replaces the opcode
 * (`m6502.c`, `M6502_HISTORY_HOOK`): the registers still hold their values from before the record's event.
 */
/*
 * Replay's self-check (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D9): the slot about to be written may still hold
 * the record the recorded run wrote for the same sequence (a rewound ring keeps them). If the CPU disagrees
 * with it, the replay has diverged: the mismatch is marked and the stop target reached, so the run stops.
 */
static void m6502HistoryVerifySlot(const M6502HistoryRecord *old, const M6502 *c) {
  if (old->sequence != m6502HistoryHeader.newestSequenceLo + 1u) return;
  if (old->pc == c->pc && old->s == c->s && old->a == c->a && old->p == c->p) return;
  m6502HistoryHeader.verifyState |= M6502_HISTORY_VERIFY_MISMATCH;
  m6502HistoryHeader.stopState = M6502_HISTORY_STOP_ARMED | M6502_HISTORY_STOP_REACHED;
}

static void m6502HistoryRecord(const M6502 *c, uint32_t cpuIndex) {
  M6502HistoryRecord *r = &m6502HistoryRing[m6502HistoryHeader.writeIndex];
  if (m6502HistoryHeader.verifyState != 0u) m6502HistoryVerifySlot(r, c);
  r->sequence = m6502HistoryHeader.newestSequenceLo + 1u;
  r->frame = (uint32_t)(M6502_HISTORY_FRAME());
  r->frameTact = (uint32_t)(M6502_HISTORY_FRAME_TACT());
  uint32_t kind = M6502_HISTORY_KIND_INSTRUCTION;
  if (c->brkFlags & M6502_BRK_RESET) kind = M6502_HISTORY_KIND_RESET;
  else if (c->brkFlags & M6502_BRK_NMI) kind = M6502_HISTORY_KIND_NMI;
  else if (c->brkFlags & M6502_BRK_IRQ) kind = M6502_HISTORY_KIND_IRQ;
  r->kind = (uint8_t)kind;
  r->flags = (uint8_t)((c->irq ? M6502_HISTORY_FLAG_IRQ_LINE : 0u) | (c->nmi ? M6502_HISTORY_FLAG_NMI_LINE : 0u));
  r->repeat = 1u;
  r->pc = c->pc;
  r->a = c->a;
  r->x = c->x;
  r->y = c->y;
  r->s = c->s;
  r->p = c->p;
  r->cpuIndex = (uint8_t)cpuIndex;
  /* The hook runs in the opcode fetch's own cycle, which `cycles` already counts */
  const uint64_t before = c->cycles - 1u;
  r->cyclesLo = (uint32_t)before;
  r->cyclesHi = (uint32_t)(before >> 32);
  /* The reserved bytes (32-37, 40-43) in a few wide stores: this runs at every instruction */
  __builtin_memset(r->reserved, 0, sizeof r->reserved);
  r->sp = (uint16_t)(0x0100u | c->s);
  __builtin_memset(r->reserved2, 0, sizeof r->reserved2);
  if (kind == M6502_HISTORY_KIND_INSTRUCTION) {
    /* The opcode is what the fetch read (`data`); the operands are peeked without side effects */
    r->bytes[0] = c->data;
    r->bytes[1] = (uint8_t)(M6502_HISTORY_PEEK((uint16_t)(c->pc + 1u)));
    r->bytes[2] = (uint8_t)(M6502_HISTORY_PEEK((uint16_t)(c->pc + 2u)));
    r->bytes[3] = (uint8_t)(M6502_HISTORY_PEEK((uint16_t)(c->pc + 3u)));
  } else {
    __builtin_memset(r->bytes, 0, sizeof r->bytes);
  }
  __builtin_memset(r->context, 0, sizeof r->context);
  M6502_HISTORY_CONTEXT(kind, r->context);

  /* Publish */
  m6502HistoryHeader.newestSequenceLo++;
  if (m6502HistoryHeader.newestSequenceLo == 0u) m6502HistoryHeader.newestSequenceHi++;
  m6502HistoryHeader.writeIndex = (m6502HistoryHeader.writeIndex + 1u) & M6502_HISTORY_MASK;
  if (m6502HistoryHeader.count < (uint32_t)(M6502_HISTORY_CAPACITY)) m6502HistoryHeader.count++;
}

// -----------------------------------------------------------------------------
// Exports (`dev/scripts/m6502-history-exports.cjs`)
// -----------------------------------------------------------------------------

/* Where the header is; the header says where the ring is (`WasmHistoryReader.ts`) */
uint32_t m6502HistoryGetHeaderOffset(void) {
  m6502HistoryEnsureHeader();
  return (uint32_t)(uintptr_t)&m6502HistoryHeader;
}

void m6502HistorySetEnabled(uint32_t enabled) {
  m6502HistoryEnsureHeader();
  m6502HistoryHeader.enabled = enabled ? 1u : 0u;
}

/* Empties the ring. Sequence numbers keep counting, so a sequence never names two records. */
void m6502HistoryClear(void) {
  m6502HistoryEnsureHeader();
  m6502HistoryHeader.count = 0u;
  m6502HistoryHeader.writeIndex = 0u;
  m6502HistoryHeader.generation++;
}

// -----------------------------------------------------------------------------
// Positions and the stop target (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D3, D4, T6; `z80-history.c`)
//
// A position is `(sequence, sub, phase)`: the newest record's sequence, its units (1, or 0 with no record)
// and the phase (`M6502_HISTORY_PHASE`). Within a record the CPU is first inside its instruction (phase 1),
// then at the boundary after it (phase 0), as the Z80's prefix phases come before its 0.
// -----------------------------------------------------------------------------

static inline uint32_t m6502HistoryCurrentSub(void) {
  return m6502HistoryHeader.count != 0u ? 1u : 0u;
}

/*
 * Marks the target reached once the position is at it, or past it, at an instruction boundary; a core
 * asks at its boundaries. A target inside an instruction (phase 1) stops at the first cycle that has it.
 */
static uint32_t m6502HistoryStopNow(void) {
  const uint32_t state = m6502HistoryHeader.stopState;
  if (state == 0u) return 0u;
  if ((state & M6502_HISTORY_STOP_REACHED) != 0u) return 1u;
  const uint32_t hi = m6502HistoryHeader.newestSequenceHi;
  const uint32_t lo = m6502HistoryHeader.newestSequenceLo;
  const uint32_t thi = m6502HistoryHeader.targetSequenceHi;
  const uint32_t tlo = m6502HistoryHeader.targetSequenceLo;
  if (hi < thi || (hi == thi && lo < tlo)) return 0u;
  const uint32_t phase = (uint32_t)(M6502_HISTORY_PHASE());
  if (hi == thi && lo == tlo && m6502HistoryHeader.targetPhase != 0u && phase == m6502HistoryHeader.targetPhase) {
    m6502HistoryHeader.stopState = state | M6502_HISTORY_STOP_REACHED;
    return 1u;
  }
  if (phase != 0u) return 0u;
  m6502HistoryHeader.stopState = state | M6502_HISTORY_STOP_REACHED;
  return 1u;
}

/* Arms the stop target; the core's runs return once the position reaches it (D4) */
void m6502HistorySetTarget(uint32_t sequenceLo, uint32_t sequenceHi, uint32_t sub, uint32_t phase) {
  m6502HistoryEnsureHeader();
  m6502HistoryHeader.targetSequenceLo = sequenceLo;
  m6502HistoryHeader.targetSequenceHi = sequenceHi;
  m6502HistoryHeader.targetSub = sub;
  m6502HistoryHeader.targetPhase = phase;
  m6502HistoryHeader.stopState = M6502_HISTORY_STOP_ARMED;
}

void m6502HistoryClearTarget(void) {
  m6502HistoryEnsureHeader();
  m6502HistoryHeader.stopState = 0u;
}

uint32_t m6502HistoryGetSub(void) {
  return m6502HistoryCurrentSub();
}

uint32_t m6502HistoryGetPhase(void) {
  return (uint32_t)(M6502_HISTORY_PHASE());
}

/*
 * Rewinds the ring to an earlier sequence it still holds (D9, D17); the later records stay in their slots,
 * where a verifying replay compares with them. Returns 0 when the ring does not hold the sequence.
 */
uint32_t m6502HistoryRewind(uint32_t sequenceLo, uint32_t sequenceHi) {
  m6502HistoryEnsureHeader();
  const uint64_t newest = ((uint64_t)m6502HistoryHeader.newestSequenceHi << 32) | m6502HistoryHeader.newestSequenceLo;
  const uint64_t target = ((uint64_t)sequenceHi << 32) | sequenceLo;
  if (target > newest) return 0u;
  const uint64_t delta = newest - target;
  if (delta >= (uint64_t)m6502HistoryHeader.count) return 0u;
  m6502HistoryHeader.writeIndex = (m6502HistoryHeader.writeIndex - (uint32_t)delta) & M6502_HISTORY_MASK;
  m6502HistoryHeader.count -= (uint32_t)delta;
  m6502HistoryHeader.newestSequenceLo = sequenceLo;
  m6502HistoryHeader.newestSequenceHi = sequenceHi;
  m6502HistoryHeader.generation++;
  return 1u;
}

/* Turns replay verification on or off, and clears a reported mismatch (D9) */
void m6502HistorySetVerify(uint32_t on) {
  m6502HistoryEnsureHeader();
  m6502HistoryHeader.verifyState = on ? M6502_HISTORY_VERIFY_ON : 0u;
}

/*
 * Restarts the ring at a keyframe's position (T6): the host writes the keyframe's newest record into slot 0
 * first when `hasRecord` is set
 */
void m6502HistorySetPosition(uint32_t sequenceLo, uint32_t sequenceHi, uint32_t hasRecord) {
  m6502HistoryEnsureHeader();
  m6502HistoryHeader.newestSequenceLo = sequenceLo;
  m6502HistoryHeader.newestSequenceHi = sequenceHi;
  m6502HistoryHeader.count = hasRecord ? 1u : 0u;
  m6502HistoryHeader.writeIndex = hasRecord ? 1u : 0u;
  m6502HistoryHeader.generation++;
}

/* The host's per-instruction loops ask this while a replay run is armed (D11): nonzero once reached */
uint32_t m6502HistoryCheckStop(void) {
  return m6502HistoryStopNow();
}
