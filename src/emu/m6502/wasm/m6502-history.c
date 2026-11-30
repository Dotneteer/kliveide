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
 *     position in the frame (zero by default).
 *
 * The ring logic is a copy of the Z80 recorder's, not a shared file: sharing it would change every Z80
 * core's binary (the step-2 decision; recorded as technical debt in the plan). Reverse debugging's
 * rewind, replay target and verification are not here yet: they need a 6502 machine that can save and
 * restore its state (Phase 7).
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
static void m6502HistoryRecord(const M6502 *c, uint32_t cpuIndex) {
  M6502HistoryRecord *r = &m6502HistoryRing[m6502HistoryHeader.writeIndex];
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

/* The replay stop target (reverse debugging) is not armed on a 6502 yet: never a stop */
uint32_t m6502HistoryCheckStop(void) {
  return 0u;
}
