#include "zxnext-nmi.h"

static uint8_t nmiSignalActive;
static uint8_t nmiCause;
static uint8_t stacklessNmiEnabled;
static uint8_t stacklessNmiProcessed;
static uint16_t nmiReturnAddress;

/*
 * The NMI state machine (zxnext.vhd ~2046-2130), mirroring ZxNextMachine (updateNmiSources,
 * stepNmiStateMachine). Causes - the M1/DRIVE buttons, NextReg $02 bits 3/2 and the $D8 I/O trap -
 * become pending; at an opcode fetch in IDLE or FETCH one is taken as the source (Multiface first,
 * gated by NextReg $06 bits 3/4), the state machine raises NMI, pages the Multiface in when the CPU
 * fetches $0066, holds while the device serves it, and returns to IDLE.
 */
#define ZXNEXT_NMI_IDLE 0u
#define ZXNEXT_NMI_FETCH 1u
#define ZXNEXT_NMI_HOLD 2u
#define ZXNEXT_NMI_END 3u
static uint8_t nmiState;
static uint8_t nmiSourceMf;
static uint8_t nmiSourceDivMmc;
static uint8_t nmiPendingMf;
static uint8_t nmiPendingDivMmc;
/* NextReg $02 bits 3/2: set when $02 generates the NMI, cleared by writing the bit as 0 (~3820-3840) */
static uint8_t nmiNextReg02Mf;
static uint8_t nmiNextReg02DivMmc;

static void zxnextNmiReset(void) {
  nmiSignalActive = 0;
  nmiCause = 0;
  stacklessNmiEnabled = 0;
  stacklessNmiProcessed = 0;
  nmiReturnAddress = 0;
  nmiState = ZXNEXT_NMI_IDLE;
  nmiSourceMf = 0;
  nmiSourceDivMmc = 0;
  nmiPendingMf = 0;
  nmiPendingDivMmc = 0;
  nmiNextReg02Mf = 0;
  nmiNextReg02DivMmc = 0;
}

/* The IDE's NMI snapshot (8 bytes, see zxnextInterruptsSnapshot), read without side effects */
static void zxnextNmiSnapshot(uint8_t *o) {
  o[0] = nmiState;
  o[1] = (uint8_t)((nmiSourceMf ? 0x01u : 0u) | (nmiSourceDivMmc ? 0x02u : 0u));
  o[2] = (uint8_t)((nmiPendingMf ? 0x01u : 0u) | (nmiPendingDivMmc ? 0x02u : 0u));
  o[3] = nmiSignalActive;
  o[4] = stacklessNmiEnabled;
  o[5] = stacklessNmiProcessed;
  o[6] = (uint8_t)nmiReturnAddress;
  o[7] = (uint8_t)(nmiReturnAddress >> 8);
}

/* The device an NMI being taken now belongs to, for the event ring */
static uint32_t zxnextNmiEventSource(void) {
  if (nmiSourceMf) return 0x20u;
  if (nmiSourceDivMmc) return 0x21u;
  return 0x22u;
}

static uint32_t zxnextNmiAcceptCause(void) {
  return nmiState == ZXNEXT_NMI_IDLE || nmiState == ZXNEXT_NMI_FETCH;
}

/*
 * ~2046-2047, ~2063-2066: an NMI cause (a button, a $02 write, the I/O trap) is a one-cycle pulse,
 * asserted only while its $06 enable is set and latched only while no source is active. A pulse that
 * misses either is gone - it does not wait for the enable.
 */
static void zxnextNmiUpdateSources(void);

/* The source latches on the next 28 MHz clock (~2051-2070), not at the next opcode fetch - which a DMA
   transfer holding the bus postpones (and $CC bit 7 lets the NMI stop it) */
static void zxnextNmiRequestMultiface(void) {
  if (zxnextNmiAcceptCause() && !nmiSourceMf && !nmiSourceDivMmc && zxDivMmcGetEnableMultifaceNmiByM1Button()) {
    nmiPendingMf = 1u;
    zxnextNmiUpdateSources();
  }
}

static void zxnextNmiRequestDivMmc(void) {
  if (zxnextNmiAcceptCause() && !nmiSourceMf && !nmiSourceDivMmc && zxDivMmcGetEnableNmiByDriveButton()) {
    nmiPendingDivMmc = 1u;
    zxnextNmiUpdateSources();
  }
}

/*
 * S_NMI_IDLE with a source latched: the core drives /NMI low at once (zxnext.vhd ~2049 "must be
 * applied to z80 /nmi immediately", ~2124 nmi_generate_n) and pulses the Multiface / DivMMC button
 * (~2125-2126), then moves to S_NMI_FETCH on the next CPU clock. So an NMI raised by an instruction
 * (a $02 write) is taken at the end of that instruction, not one instruction later; F3's NMI programs
 * (NMI-004/005, DIV-032: return address $8015 on the core, $8016 before this) found it.
 */
static void zxnextNmiActivateIfIdle(void) {
  if (nmiState != ZXNEXT_NMI_IDLE || !(nmiSourceMf || nmiSourceDivMmc)) return;
  nmiState = ZXNEXT_NMI_FETCH;
  nmiSignalActive = 1u;
  if (nmiSourceMf) zxnextMultifacePressNmiButton();
  if (nmiSourceDivMmc) zxDivMmcArmNmiButton();
}

static void zxnextNmiUpdateSources(void) {
  if (nmiSourceMf || nmiSourceDivMmc) return;
  uint32_t assertMf = nmiPendingMf && zxDivMmcGetEnableMultifaceNmiByM1Button();
  uint32_t assertDivMmc = nmiPendingDivMmc && zxDivMmcGetEnableNmiByDriveButton();
  uint32_t conmem = (zxDivMmcGetPortE3() & 0x80u) != 0u;
  if (assertMf && !conmem && !zxDivMmcGetNmiHold()) {
    nmiSourceMf = 1u;
  } else if (assertDivMmc && !zxnextMultifaceIsActive()) {
    nmiSourceDivMmc = 1u;
  }
  /* The causes are pulses: one that lost the arbitration is gone */
  nmiPendingMf = 0u;
  nmiPendingDivMmc = 0u;
  zxnextNmiActivateIfIdle();
}

/* S_NMI_HOLD ends as soon as the source's hold drops (zxnext.vhd ~2091-2096): a RETN releases the DivMMC
   and Multiface holds, so the state passes through S_NMI_END and nmi_activated falls with the RETN, not at
   the next opcode fetch - a DMA delayed by the NMI ($CC bit 7) resumes before the next instruction (F3,
   INT-026 on the simulated core) */
static void zxnextNmiAfterHoldRelease(void) {
  if (nmiState != ZXNEXT_NMI_HOLD) return;
  uint32_t hold = nmiSourceMf ? zxnextMultifaceNmiHold() : nmiSourceDivMmc ? zxDivMmcGetNmiHold() : 0u;
  if (hold) return;
  nmiSourceMf = 0u;
  nmiSourceDivMmc = 0u;
  nmiState = ZXNEXT_NMI_IDLE;
}

static void zxnextNmiBeforeOpcodeFetchSlow(uint32_t pc);

/*
 * Runs at every opcode fetch. Idle with nothing latched or pending - nearly always - the source update
 * finds nothing to assert and nothing to activate, and the IDLE step has no source to raise: no change.
 */
static inline void zxnextNmiBeforeOpcodeFetch(uint32_t pc) {
  if (nmiState == ZXNEXT_NMI_IDLE && !(nmiSourceMf | nmiSourceDivMmc | nmiPendingMf | nmiPendingDivMmc)) return;
  zxnextNmiBeforeOpcodeFetchSlow(pc);
}

__attribute__((noinline)) static void zxnextNmiBeforeOpcodeFetchSlow(uint32_t pc) {
  if (zxnextNmiAcceptCause()) zxnextNmiUpdateSources();
  switch (nmiState) {
    case ZXNEXT_NMI_IDLE:
      zxnextNmiActivateIfIdle();
      break;
    case ZXNEXT_NMI_FETCH:
      if ((pc & 0xffffu) == 0x0066u) {
        if (nmiSourceMf) zxnextMultifaceOnFetch0066();
        nmiState = ZXNEXT_NMI_HOLD;
        nmiSignalActive = 0u;
      }
      break;
    case ZXNEXT_NMI_HOLD: {
      uint32_t hold = nmiSourceMf ? zxnextMultifaceNmiHold() : nmiSourceDivMmc ? zxDivMmcGetNmiHold() : 0u;
      /* S_NMI_END lasts one CPU clock (no I/O write is in progress at an opcode fetch): pass through it
         at once, so a cause raised by the next instruction is accepted, as on the FPGA */
      if (!hold) {
        nmiSourceMf = 0u;
        nmiSourceDivMmc = 0u;
        nmiState = ZXNEXT_NMI_IDLE;
      }
      break;
    }
    default:
      nmiSourceMf = 0u;
      nmiSourceDivMmc = 0u;
      nmiState = ZXNEXT_NMI_IDLE;
      break;
  }
}

static void zxnextNmiNextReg02Write(uint32_t value) {
  uint32_t accept = zxnextNmiAcceptCause();
  if ((value & 0x08u) != 0u) {
    if (accept) nmiNextReg02Mf = 1u;
    zxnextNmiRequestMultiface();
  } else {
    nmiNextReg02Mf = 0u;
  }
  if ((value & 0x04u) != 0u) {
    if (accept) nmiNextReg02DivMmc = 1u;
    zxnextNmiRequestDivMmc();
  } else {
    nmiNextReg02DivMmc = 0u;
  }
  if ((value & 0x10u) == 0u) zxnextNextRegs[0xdau] = 0u; /* clears the I/O trap cause */
}

/* $02 bits 4-2: I/O trap (cause in $DA), Multiface and DivMMC NMI generated by $02 */
static uint32_t zxnextNmiNextReg02Flags(void) {
  return (zxnextNextRegs[0xdau] != 0u ? 0x10u : 0x00u) |
    (nmiNextReg02Mf ? 0x08u : 0x00u) | (nmiNextReg02DivMmc ? 0x04u : 0x00u);
}

/* +3 FDC I/O trap (~3815, ~3846-3875): cause 1 $2FFD read, 2 $3FFD read, 3 $3FFD write. */
/* zxnext.vhd ~3846-3877: $DA and $D9 take the cause and the written byte only while a cause is accepted */
static void zxnextNmiIoTrap(uint32_t cause, uint32_t value, uint32_t isWrite) {
  if (zxnextNmiAcceptCause()) {
    zxnextNextRegs[0xdau] = (uint8_t)(cause & 0x03u);
    if (isWrite) zxnextNextRegs[0xd9u] = (uint8_t)value;
  }
  zxnextNmiRequestMultiface();
}

static void zxnextNmiSetSignal(uint32_t active) {
  nmiSignalActive = active != 0;
  if (nmiSignalActive && nmiCause == 0) nmiCause = 1;
}

/* nmi_activated (zxnext.vhd ~2046-2060): an NMI source is latched and not yet served */
static uint32_t zxnextNmiIsActivated(void) {
  return nmiSourceMf || nmiSourceDivMmc;
}

static uint32_t zxnextNmiGetSignal(void) {
  return nmiSignalActive;
}

static void zxnextNmiSetCause(uint32_t cause) {
  nmiCause = (uint8_t)cause;
  nmiSignalActive = cause != 0;
}

static uint32_t zxnextNmiGetCause(void) {
  return nmiCause;
}

static void zxnextNmiSetStacklessEnabled(uint32_t enabled) {
  stacklessNmiEnabled = enabled != 0;
  /* ~2031: clearing $C0 bit 3 cancels the pending stackless RETN */
  if (!stacklessNmiEnabled) stacklessNmiProcessed = 0;
}

static uint32_t zxnextNmiGetStacklessEnabled(void) {
  return stacklessNmiEnabled;
}

static void zxnextNmiSetReturnAddress(uint32_t address) {
  nmiReturnAddress = (uint16_t)address;
}

static uint32_t zxnextNmiGetReturnAddress(void) {
  return nmiReturnAddress;
}

static uint32_t zxnextNmiGetStacklessProcessed(void) {
  return stacklessNmiProcessed;
}

/* ~2031-2037: `z80_stackless_retn_en` - set by a stackless acknowledge whatever the NMI source (the
   Multiface ROM restores SP to its NMI-time value before its RETN, so it works either way). */
static void zxnextNmiMarkAccepted(void) {
  nmiSignalActive = 0;
  if (stacklessNmiEnabled) stacklessNmiProcessed = 1;
}

static void zxnextNmiAfterRetn(void) {
  nmiCause = 0;
  if (stacklessNmiProcessed) {
    stacklessNmiProcessed = 0;
    cpuPc = nmiReturnAddress;
  }
}
