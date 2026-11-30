/*
 * The shared 6502-family CPU: the tick, interrupts, the port and the ALU. The per-cycle decoder is
 * generated (`m6502-ops.gen.c`, from `dev/scripts/m6502-gen.cjs`). See `README.md`.
 *
 * A machine translation unit includes this file once; it holds as many `M6502` instances as it needs.
 */
#include "m6502.h"

/* --- Fade times of the floating port bits, in CPU cycles (CPU §1.4; README "Open questions" CQ2):
   --- the values most cited in the research, without VICE's random part, so runs are reproducible */
#define M6502_FADE_6510 350000u
#define M6502_FADE_8500 1500000u
#define M6502_FADE_8502 53000u

/* ------------------------------------------------------------------------------------------------
 * The ALU
 * ---------------------------------------------------------------------------------------------- */

static inline void m6502Nz(M6502 *c, uint8_t v) {
  c->p = (uint8_t)((c->p & ~(M6502_FN | M6502_FZ)) | (v & M6502_FN) | (v ? 0 : M6502_FZ));
}

static inline void m6502SetFlag(M6502 *c, uint8_t flag, int on) {
  c->p = (uint8_t)(on ? (c->p | flag) : (c->p & ~flag));
}

/* ADC. Decimal mode follows the NMOS chip (CPU §5, Bruce Clark's "Decimal Mode", Appendix A): A and
   C from the two-stage adjust, Z from the binary sum, N and V from the value after the low-nibble
   adjust. */
static void m6502Adc(M6502 *c, uint8_t v) {
  unsigned carry = c->p & M6502_FC;
  unsigned binary = (unsigned)c->a + v + carry;
  if (!(c->p & M6502_FD)) {
    m6502SetFlag(c, M6502_FV, (~(c->a ^ v) & (c->a ^ binary) & 0x80) != 0);
    m6502SetFlag(c, M6502_FC, binary > 0xFF);
    c->a = (uint8_t)binary;
    m6502Nz(c, c->a);
    return;
  }
  unsigned lo = (c->a & 0x0F) + (v & 0x0F) + carry;
  if (lo >= 0x0A) lo = ((lo + 0x06) & 0x0F) + 0x10;
  unsigned sum = (c->a & 0xF0) + (v & 0xF0) + lo;
  /* N and V from the intermediate sum, before the high-nibble adjust */
  int signedSum = (int)(int8_t)(c->a & 0xF0) + (int)(int8_t)(v & 0xF0) + (int)lo;
  m6502SetFlag(c, M6502_FN, (sum & 0x80) != 0);
  m6502SetFlag(c, M6502_FV, signedSum < -128 || signedSum > 127);
  m6502SetFlag(c, M6502_FZ, (binary & 0xFF) == 0);
  if (sum >= 0xA0) sum += 0x60;
  m6502SetFlag(c, M6502_FC, sum >= 0x100);
  c->a = (uint8_t)sum;
}

/* SBC. In decimal mode every flag is the binary result's; only A gets the nibble corrections (CPU §5). */
static void m6502Sbc(M6502 *c, uint8_t v) {
  unsigned borrow = (c->p & M6502_FC) ? 0 : 1;
  unsigned binary = (unsigned)c->a - v - borrow;
  uint8_t a = c->a;
  m6502SetFlag(c, M6502_FV, ((a ^ v) & (a ^ binary) & 0x80) != 0);
  m6502SetFlag(c, M6502_FC, binary < 0x100);
  m6502Nz(c, (uint8_t)binary);
  if (!(c->p & M6502_FD)) {
    c->a = (uint8_t)binary;
    return;
  }
  int lo = (int)(a & 0x0F) - (int)(v & 0x0F) - (int)borrow;
  if (lo < 0) lo = ((lo - 0x06) & 0x0F) - 0x10;
  int sum = (int)(a & 0xF0) - (int)(v & 0xF0) + lo;
  if (sum < 0) sum -= 0x60;
  c->a = (uint8_t)sum;
}

static inline void m6502Cmp(M6502 *c, uint8_t r, uint8_t v) {
  m6502SetFlag(c, M6502_FC, r >= v);
  m6502Nz(c, (uint8_t)(r - v));
}

static inline void m6502Bit(M6502 *c, uint8_t v) {
  c->p = (uint8_t)((c->p & ~(M6502_FN | M6502_FV | M6502_FZ)) | (v & (M6502_FN | M6502_FV)) |
                   ((c->a & v) ? 0 : M6502_FZ));
}

static inline uint8_t m6502Asl(M6502 *c, uint8_t v) {
  m6502SetFlag(c, M6502_FC, v & 0x80);
  v = (uint8_t)(v << 1);
  m6502Nz(c, v);
  return v;
}

static inline uint8_t m6502Lsr(M6502 *c, uint8_t v) {
  m6502SetFlag(c, M6502_FC, v & 0x01);
  v = (uint8_t)(v >> 1);
  m6502Nz(c, v);
  return v;
}

static inline uint8_t m6502Rol(M6502 *c, uint8_t v) {
  uint8_t carry = c->p & M6502_FC;
  m6502SetFlag(c, M6502_FC, v & 0x80);
  v = (uint8_t)((v << 1) | carry);
  m6502Nz(c, v);
  return v;
}

static inline uint8_t m6502Ror(M6502 *c, uint8_t v) {
  uint8_t carry = (uint8_t)((c->p & M6502_FC) << 7);
  m6502SetFlag(c, M6502_FC, v & 0x01);
  v = (uint8_t)((v >> 1) | carry);
  m6502Nz(c, v);
  return v;
}

/* ARR ($6B): AND #imm, then ROR A, with its own flags; decimal mode adds the nibble fix-ups
   (CPU §5, §6.1: "decimal mode differs"). */
static void m6502Arr(M6502 *c, uint8_t v) {
  uint8_t t = c->a & v;
  uint8_t r = (uint8_t)((t >> 1) | ((c->p & M6502_FC) << 7));
  if (!(c->p & M6502_FD)) {
    m6502Nz(c, r);
    m6502SetFlag(c, M6502_FC, r & 0x40);
    m6502SetFlag(c, M6502_FV, ((r >> 6) ^ (r >> 5)) & 1);
    c->a = r;
    return;
  }
  m6502Nz(c, r);
  m6502SetFlag(c, M6502_FV, (t ^ r) & 0x40);
  if ((t & 0x0F) + (t & 0x01) > 0x05) r = (uint8_t)((r & 0xF0) | ((r + 0x06) & 0x0F));
  if ((unsigned)(t & 0xF0) + (t & 0x10) > 0x50) {
    r = (uint8_t)(r + 0x60);
    c->p |= M6502_FC;
  } else {
    c->p &= (uint8_t)~M6502_FC;
  }
  c->a = r;
}

/* SBX ($CB): X = (A & X) - imm, flags as CMP (no borrow in) */
static inline void m6502Sbx(M6502 *c, uint8_t v) {
  uint8_t ax = c->a & c->x;
  m6502SetFlag(c, M6502_FC, ax >= v);
  c->x = (uint8_t)(ax - v);
  m6502Nz(c, c->x);
}

/* ------------------------------------------------------------------------------------------------
 * The shadow call stack (CPU_6502_CORE.md §2.3; CPU §9)
 * ---------------------------------------------------------------------------------------------- */

static void m6502CallPush(M6502 *c, uint8_t kind, uint16_t returnAddress, uint8_t sBefore) {
  if (c->callDepth == M6502_CALL_STACK_DEPTH) {
    /* Full (deep recursion, or frames left by stack tricks): the oldest frame goes */
    for (int i = 1; i < M6502_CALL_STACK_DEPTH; i++) c->callStack[i - 1] = c->callStack[i];
    c->callDepth--;
  }
  M6502Frame *frame = &c->callStack[c->callDepth++];
  frame->returnAddress = returnAddress;
  frame->sBefore = sBefore;
  frame->kind = kind;
}

/* At an instruction boundary: drop the frames S has left (RTS, RTI, a dropped return, TXS) */
static inline void m6502CallSync(M6502 *c) {
  while (c->callDepth && c->s >= c->callStack[c->callDepth - 1].sBefore) c->callDepth--;
}

uint32_t m6502StepOutAddress(const M6502 *c) {
  return c->callDepth ? c->callStack[c->callDepth - 1].returnAddress : 0xFFFFFFFFu;
}

uint32_t m6502InterruptDepth(const M6502 *c) {
  uint32_t depth = 0;
  for (uint32_t i = 0; i < c->callDepth; i++) {
    if (c->callStack[i].kind == M6502_FRAME_IRQ || c->callStack[i].kind == M6502_FRAME_NMI) depth++;
  }
  return depth;
}

/* ------------------------------------------------------------------------------------------------
 * The bus requests the decoder makes
 * ---------------------------------------------------------------------------------------------- */

#define D (c->data)
#define RD(at) do { c->addr = (uint16_t)(at); c->rw = 1; c->dummy = 0; c->code = 0; } while (0)
#define RDC(at) do { c->addr = (uint16_t)(at); c->rw = 1; c->dummy = 0; c->code = 1; } while (0)
#define RDD(at) do { c->addr = (uint16_t)(at); c->rw = 1; c->dummy = 1; c->code = 0; } while (0)
#define WR(at, v) do { c->addr = (uint16_t)(at); c->data = (uint8_t)(v); c->rw = 0; c->dummy = 0; c->code = 0; } while (0)
#define WRD(at, v) do { c->addr = (uint16_t)(at); c->data = (uint8_t)(v); c->rw = 0; c->dummy = 1; c->code = 0; } while (0)
/* The next opcode fetch ends an instruction: the shadow stack drops the frames S has left here, so a host
   reading it at the boundary sees it current */
#define FETCH() do { c->addr = c->pc; c->rw = 1; c->dummy = 0; c->code = 1; c->sync = 1; m6502CallSync(c); } while (0)
#define SKIP() (c->ir++)
#define NZ(v) m6502Nz(c, (uint8_t)(v))
/* Indexing: the base is D:ea-low; `tmp` keeps H+1 (the SHx opcodes store with it) */
#define INDEX(idx) do { \
    uint16_t base_ = (uint16_t)((D << 8) | (c->ea & 0xFF)); \
    c->ea = (uint16_t)(base_ + (idx)); \
    c->crossed = ((base_ ^ c->ea) & 0xFF00) != 0; \
    c->tmp = (uint8_t)((base_ >> 8) + 1); \
  } while (0)
/* The address the indexed mode reads before the high byte is fixed */
#define UNFIXED ((uint16_t)((((uint8_t)(c->tmp - 1)) << 8) | (c->ea & 0xFF)))
/* SHA/SHX/SHY/TAS (CPU §6.4): the value is V & (H+1), V alone when RDY held the cycle before the write;
   on a page cross the high address byte becomes (H+1) & V */
#define SH_STORE(v) do { \
    uint8_t v_ = (uint8_t)(v); \
    uint8_t value_ = c->haltedPrev ? v_ : (uint8_t)(v_ & c->tmp); \
    uint16_t at_ = c->crossed ? (uint16_t)(((c->tmp & v_) << 8) | (c->ea & 0xFF)) : c->ea; \
    WR(at_, value_); \
  } while (0)

/* ------------------------------------------------------------------------------------------------
 * Life cycle
 * ---------------------------------------------------------------------------------------------- */

void m6502Init(M6502 *c, uint8_t variant) {
  uint8_t *bytes = (uint8_t *)c;
  for (unsigned i = 0; i < sizeof(M6502); i++) bytes[i] = 0;
  c->variant = variant;
  c->hasNmi = variant != M6502_7501;
  /* Harte's tests' constants; a machine sets its own (CPU §6.3; C64 models use $EF/$EE) */
  c->aneMagic = 0xEE;
  c->lxaMagic = 0xEE;
  switch (variant) {
    case M6502_6510:
    case M6502_8500:
      c->hasPort = 1;
      c->portConnected = 0x3F;
      c->portFloating = 0xC0;
      c->portFadeCycles = variant == M6502_6510 ? M6502_FADE_6510 : M6502_FADE_8500;
      break;
    case M6502_8502:
      c->hasPort = 1;
      c->portConnected = 0x7F;
      c->portFloating = 0x80;
      c->portFadeCycles = M6502_FADE_8502;
      break;
    case M6502_7501:
      c->hasPort = 1;
      c->portConnected = 0xDF;
      c->portAbsent = 0x20;
      break;
    default:
      break;
  }
  c->portIn = 0xFF;
  c->p = M6502_FU | M6502_FI;
  c->rw = 1;
}

/* RESET: the next tick runs the reset sequence (CPU §3.2): three suppressed pushes, then $FFFC. A jammed
   CPU is released. */
void m6502Reset(M6502 *c) {
  c->brkFlags = M6502_BRK_RESET;
  c->jammed = 0;
  c->halted = 0;
  c->haltedPrev = 0;
  c->irqPip = 0;
  c->nmiPip = 0;
  c->noPoll = 0;
  c->portDdr = 0;
  c->portData = 0;
  c->portCharge = 0;
  c->callDepth = 0;
  FETCH();
}

/* Starts executing at `pc` with the next tick: the opcode fetch at `pc` is the pending request */
void m6502SetPc(M6502 *c, uint16_t pc) {
  c->pc = pc;
  c->brkFlags = 0;
  c->jammed = 0;
  c->noPoll = 0;
  FETCH();
}

/* ------------------------------------------------------------------------------------------------
 * The processor port (CPU §1.3-§1.7)
 * ---------------------------------------------------------------------------------------------- */

uint8_t m6502PortRead(M6502 *c, uint16_t address) {
  if ((address & 1) == 0) return (uint8_t)(c->portDdr & ~c->portAbsent);
  uint8_t out = c->portData & c->portDdr;
  uint8_t in = c->portIn & c->portConnected & (uint8_t)~c->portDdr;
  uint8_t floating = c->portFloating & (uint8_t)~c->portDdr;
  uint8_t charge = 0;
  for (int bit = 0; bit < 8; bit++) {
    uint8_t mask = (uint8_t)(1u << bit);
    if ((floating & mask) && c->cycles < c->portFadeAt[bit]) charge |= c->portCharge & mask;
  }
  return (uint8_t)((out | in | charge) & ~c->portAbsent);
}

void m6502PortWrite(M6502 *c, uint16_t address, uint8_t value) {
  if ((address & 1) == 0) {
    /* A floating bit switched from output to input keeps the charge it was driven with, then fades */
    uint8_t released = c->portDdr & (uint8_t)~value & c->portFloating;
    for (int bit = 0; bit < 8; bit++) {
      uint8_t mask = (uint8_t)(1u << bit);
      if (released & mask) {
        c->portCharge = (uint8_t)((c->portCharge & ~mask) | (c->portData & mask));
        c->portFadeAt[bit] = c->cycles + c->portFadeCycles;
      }
    }
    c->portDdr = value;
  } else {
    c->portData = value;
  }
}

/* ------------------------------------------------------------------------------------------------
 * The tick
 * ---------------------------------------------------------------------------------------------- */

void m6502Tick(M6502 *c) {
  /* --- Sample the interrupt and SO inputs of this cycle (CPU §3.1, §4.4) */
  uint32_t irqSample = (c->irq && !(c->p & M6502_FI)) ? 1u : 0u;
  uint32_t nmiEdge = (c->hasNmi && c->nmi && !c->nmiLast) ? 1u : 0u;
  c->nmiLast = c->nmi;
  int soEdge = c->so && !c->soLast;
  c->soLast = c->so;
  c->cycles++;

  /* --- RDY holds a read cycle: the read repeats, interrupts are still detected (CPU §4.1); the held
     --- cycle's samples replace each other in place (README, "Open questions" CQ5) */
  if (c->rdy && c->rw) {
    c->irqPip = (c->irqPip & ~1u) | irqSample;
    c->nmiPip |= nmiEdge;
    c->halted = 1;
    if (soEdge) c->p |= M6502_FV;
    return;
  }
  c->haltedPrev = c->halted;
  c->halted = 0;
  c->irqPip = (c->irqPip << 1) | irqSample;
  c->nmiPip = (c->nmiPip << 1) | nmiEdge;
  if (c->nmiPip & ~3u) c->nmiPip = (c->nmiPip & 3u) | 4u;

  /* --- The opcode fetch: an interrupt detected by the end of the previous instruction's
     --- second-to-last cycle (pipeline bit 2) turns the opcode into the BRK sequence (CPU §3.3) */
  if (c->sync) {
    c->sync = 0;
    c->opStart = c->pc;
    if (!c->noPoll) {
      if (c->nmiPip & 4u) {
        c->brkFlags |= M6502_BRK_NMI;
        c->nmiPip = 0;
      } else if (c->irqPip & 4u) {
        c->brkFlags |= M6502_BRK_IRQ;
      }
    }
    c->noPoll = 0;
#ifdef M6502_HISTORY_HOOK
    /* The execution history (`m6502-history.c`): the registers are still those before the event */
    M6502_HISTORY_HOOK(c);
#endif
    if (c->brkFlags) {
      c->ir = 0;
    } else {
      c->ir = (uint16_t)(c->data << 3);
      c->pc++;
    }
  }

  switch (c->ir++) {
#include "m6502-ops.gen.c"
    default:
      break;
  }

  if (soEdge) c->p |= M6502_FV;
}

#undef D
#undef RD
#undef RDC
#undef RDD
#undef WR
#undef WRD
#undef FETCH
#undef SKIP
#undef NZ
#undef INDEX
#undef UNFIXED
#undef SH_STORE
