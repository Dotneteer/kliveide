#include "zxnext-copper.h"
#include "zxnext-nextreg.h"

static uint8_t zxnextCopperMemory[0x800];
static uint8_t zxnextCopperStartMode;
static uint16_t zxnextCopperInstructionAddress;
static uint8_t zxnextCopperStoredByte;
static uint16_t zxnextCopperListAddress;
static uint16_t zxnextCopperListData;
static uint8_t zxnextCopperDout;
static uint8_t zxnextCopperVerticalLineOffset;
/* zxula_timing.vhd ~457-468: `cvc` is loaded with $64 only at the first active line (hc_ula 0 of
   `ula_min_vactive`), so a write takes effect at the next reload: the offset cvc carries up to this
   frame's reload, and the one loaded there. Mirrors CopperDevice.offsetBeforeReload/AfterReload. */
static uint8_t zxnextCopperOffsetBeforeReload;
static uint8_t zxnextCopperOffsetAfterReload;
/* cvc on the last line of the previous frame, and whether it is known (not before the first frame end) */
static uint16_t zxnextCopperPrevFrameLastCvc;
static uint8_t zxnextCopperPrevFrameLastCvcValid;
/* copper.vhd copper_data_o / last_state_s; zxnext.vhd copper_requester_d, copper_req + its data */
static uint16_t zxnextCopperData;
static uint8_t zxnextCopperLastMode;
static uint8_t zxnextCopperDoutDelayed;
static uint8_t zxnextCopperReq;
static uint16_t zxnextCopperReqData;

/* False when a tick would change nothing: stopped, the stop seen, no NextReg write in the pipeline. */
static inline uint32_t zxnextCopperIsActive(void) {
  return zxnextCopperStartMode != 0u || zxnextCopperLastMode != zxnextCopperStartMode ||
    zxnextCopperDout || zxnextCopperDoutDelayed || zxnextCopperReq;
}

// ---------------------------------------------------------------------------
// Beam tracking
//
// The WASM core has no per-tact raster of its own: `zxnextFrameExecute` only runs CPU
// instructions, and the picture is drawn lazily by the beam-racing raster in zxnext-ula.c
// (a copper MOVE catches the raster up to zxnextCopperFrameTact before it writes).
// A copper is a beam-position device, so it needs its own beam counters. These counters mirror
// `_copperCurrentLine` / `_copperCurrentColumn` in `ZxNextMachine.onTactIncremented`
// exactly — same ULA tact domain (`currentFrameTact`), same per-frame reset — so the two
// cores stay comparable.
//
// See dev/plans/CSPECT_DIFFERENTIAL_DEBUGGING_PLAN.md 15.5c / 15.10.
// ---------------------------------------------------------------------------

// 311 lines at 50Hz, which is the geometry this core is fixed to
// (ZXNEXT_RENDERING_TACTS_IN_FRAME is 456 * 311). Derived rather than restated so the two
// cannot disagree.
#define ZXNEXT_COPPER_TOTAL_VC (ZXNEXT_RENDERING_TACTS_IN_FRAME / ZXNEXT_SCREEN_TOTAL_HC)
// First active display line — the hardware's `ula_min_vactive`, where `cvc` is loaded.
#define ZXNEXT_COPPER_DISPLAY_Y_START zxnextTimingDisplayYStart
// Raw HC at which `hc_ula` wraps to 0: `c_min_hactive - 12`, twelve pixels before paper x 0 (raw 144).
#define ZXNEXT_COPPER_HC_ULA_ORIGIN (zxnextTimingDisplayXStart - 12u)
/* hc_ula 0 of the first active line: where cvc is loaded with $64 */
#define ZXNEXT_COPPER_RELOAD_TACT (ZXNEXT_COPPER_DISPLAY_Y_START * ZXNEXT_SCREEN_TOTAL_HC + ZXNEXT_COPPER_HC_ULA_ORIGIN)
// The copper runs on the 28 MHz clock: four ticks per horizontal position.
#define ZXNEXT_COPPER_TICKS_PER_HC 4u

// ULA tact this core has already advanced the copper through, within the current frame.
static uint32_t zxnextCopperFrameTact;
static uint32_t zxnextCopperCurrentLine;
static uint32_t zxnextCopperCurrentColumn;
/*
 * While the copper waits for a beam position, a tick changes nothing: it rereads the same WAIT word
 * and compares it again. zxnextCopperAdvanceTo then skips the positions before this frame tact, which
 * is the first one where something can change: the WAIT's own position, or the next `hc_ula` wrap,
 * where `cvc` moves on and a loop-mode list restarts. 0 = no skip. Anything that can change the copper
 * clears it: every tick (zxnextCopperExecuteTick), every copper NextReg write, a reset, a frame end,
 * a resync and a timing change (zxnextTimingSelect).
 */
static uint32_t zxnextCopperIdleUntil;

static void zxnextCopperReset(void) {
  zxnextCopperIdleUntil = 0u;
  zxnextCopperStartMode = 0u;
  zxnextCopperInstructionAddress = 0u;
  zxnextCopperStoredByte = 0u;
  zxnextCopperListAddress = 0u;
  zxnextCopperListData = 0u;
  zxnextCopperDout = 0u;
  zxnextCopperVerticalLineOffset = 0u;
  zxnextCopperOffsetBeforeReload = 0u;
  zxnextCopperOffsetAfterReload = 0u;
  zxnextCopperPrevFrameLastCvc = 0u;
  zxnextCopperPrevFrameLastCvcValid = 0u;
  zxnextCopperData = 0u;
  zxnextCopperLastMode = 0u;
  zxnextCopperDoutDelayed = 0u;
  zxnextCopperReq = 0u;
  zxnextCopperReqData = 0u;
  zxnextCopperFrameTact = 0u;
  zxnextCopperCurrentLine = 0u;
  zxnextCopperCurrentColumn = 0u;
  // --- Copper list RAM (dpram2) is not cleared by a reset (copper.vhd / zxnext.vhd reset branches
  // --- clear only the pointer, mode, write address, stored byte and $64); see zxnextCopperHardReset.
}

// Power-on: the list RAM starts empty.
static void zxnextCopperHardReset(void) {
  zxnextCopperReset();
  for (uint32_t i = 0u; i < 0x800u; i++) zxnextCopperMemory[i] = 0u;
}

static void zxnextCopperSetNextReg(uint32_t reg, uint32_t value) {
  uint8_t byteValue = (uint8_t)value;
  zxnextCopperIdleUntil = 0u;
  switch (reg & 0xffu) {
    case 0x60u:
      // --- zxnext.vhd: a $60 write at an even address also stores the byte a $63 write commits as MSB
      if ((zxnextCopperInstructionAddress & 0x0001u) == 0u) zxnextCopperStoredByte = byteValue;
      zxnextCopperMemory[zxnextCopperInstructionAddress] = byteValue;
      zxnextCopperInstructionAddress = (zxnextCopperInstructionAddress + 1u) & 0x7ffu;
      break;
    case 0x61u:
      zxnextCopperInstructionAddress = (zxnextCopperInstructionAddress & 0x700u) | byteValue;
      break;
    case 0x62u: {
      /*
       * zxnext.vhd ~5406: the register stores the mode and address bits 10-8 only. The copper acts on a
       * mode change at its next tick (copper.vhd last_state_s, see zxnextCopperExecuteTick): rewriting
       * the same mode restarts nothing, and a MOVE to $62 from the copper lets the MOVE after it out.
       */
      uint32_t wasActive = zxnextCopperIsActive();
      zxnextCopperInstructionAddress = ((uint16_t)(byteValue & 0x07u) << 8u) |
        (zxnextCopperInstructionAddress & 0x0ffu);
      zxnextCopperStartMode = (byteValue >> 6u) & 0x03u;
      // While idle the beam counters are left to go stale (see zxnextCopperAdvanceTo), so they must be
      // brought back to the present the moment the copper has work again.
      if (!wasActive && zxnextCopperIsActive()) zxnextCopperResyncBeam();
      break;
    }
    case 0x63u:
      if (zxnextCopperInstructionAddress & 0x0001u) {
        zxnextCopperMemory[zxnextCopperInstructionAddress & 0x7feu] = zxnextCopperStoredByte;
        zxnextCopperMemory[zxnextCopperInstructionAddress] = byteValue;
      } else {
        // --- zxnext.vhd: the byte is stored only at an even address
        zxnextCopperStoredByte = byteValue;
      }
      zxnextCopperInstructionAddress = (zxnextCopperInstructionAddress + 1u) & 0x7ffu;
      break;
    case 0x64u:
      zxnextCopperVerticalLineOffset = byteValue;
      /* a write before this frame's reload is what the reload loads */
      if ((zxnextNextRegWriteTactOverride != 0xffffffffu ? zxnextNextRegWriteTactOverride : currentFrameTact) <
          ZXNEXT_COPPER_RELOAD_TACT) {
        zxnextCopperOffsetAfterReload = byteValue;
      }
      break;
    default:
      break;
  }
}

static uint32_t zxnextCopperGetNextReg(uint32_t reg) {
  switch (reg & 0xffu) {
    case 0x61u: return zxnextCopperInstructionAddress & 0xffu;
    case 0x62u: return ((uint32_t)zxnextCopperStartMode << 6u) | ((zxnextCopperInstructionAddress & 0x700u) >> 8u);
    case 0x64u: return zxnextCopperVerticalLineOffset;
    default: return 0u;
  }
}

// Convert a raw ULA vertical counter into the copper line (hardware `cvc`) under a $64 offset.
// Mirrors NextComposedScreenDevice.vcToCopperLine in the TypeScript core.
static inline uint32_t zxnextCopperVcToCopperLine(uint32_t vc, uint32_t offset) {
  return (vc + ZXNEXT_COPPER_TOTAL_VC - ZXNEXT_COPPER_DISPLAY_Y_START + offset) % ZXNEXT_COPPER_TOTAL_VC;
}

// The $64 offset `cvc` counts from at a raw beam position: the one loaded at the last reload.
static inline uint32_t zxnextCopperOffsetAt(uint32_t vc, uint32_t hc) {
  return vc * ZXNEXT_SCREEN_TOTAL_HC + hc >= ZXNEXT_COPPER_RELOAD_TACT ? zxnextCopperOffsetAfterReload
                                                                       : zxnextCopperOffsetBeforeReload;
}

// Bring the beam counters to `frameTact` without executing anything. Used when the copper
// starts, because a stopped copper does not advance them (see zxnextCopperAdvanceTo).
static void zxnextCopperResyncBeam(void) {
  zxnextCopperIdleUntil = 0u;
  zxnextCopperFrameTact = currentFrameTact;
  zxnextCopperCurrentLine = currentFrameTact / ZXNEXT_SCREEN_TOTAL_HC;
  zxnextCopperCurrentColumn = currentFrameTact % ZXNEXT_SCREEN_TOTAL_HC;
}

// Reset the beam for a new frame. Called when a frame completes, which is equivalent to
// ZxNextMachine.onInitNewFrame resetting the counters at frame start: nothing ticks in
// between.
static inline uint32_t zxnextCopperLineAt(uint32_t vc, uint32_t hc);
static void zxnextCopperOnFrameCompleted(void) {
  /* the frame's last cvc, under the timing that ran it (zxnextTimingSelect runs after this) */
  zxnextCopperPrevFrameLastCvc = (uint16_t)zxnextCopperLineAt(ZXNEXT_COPPER_TOTAL_VC - 1u, ZXNEXT_SCREEN_TOTAL_HC - 1u);
  zxnextCopperPrevFrameLastCvcValid = 1u;
  /* cvc carries the last loaded offset into the new frame until its reload loads $64 again */
  zxnextCopperOffsetBeforeReload = zxnextCopperOffsetAfterReload;
  zxnextCopperOffsetAfterReload = zxnextCopperVerticalLineOffset;
  zxnextCopperIdleUntil = 0u;
  zxnextCopperFrameTact = 0u;
  zxnextCopperCurrentLine = 0u;
  zxnextCopperCurrentColumn = 0u;
}

// Run the copper up to (but not including) ULA tact `frameTact`.
//
// A stopped copper returns immediately rather than maintaining counters, because this sits
// on the hot path — `zxnextCpuTactPlusN` runs for every memory and port access — and the
// overwhelmingly common case is software that never touches the copper at all. The counters
// are resynced by zxnextCopperResyncBeam when the copper is started.
// The copper beam, hardware (`cvc`, `hc_ula`), at a raw position. Mirrors
// NextComposedScreenDevice.copperLineAt / copperHcAt: `cvc` advances when `hc_ula` wraps.
static inline uint32_t zxnextCopperLineAt(uint32_t vc, uint32_t hc) {
  if (zxnextCopperPrevFrameLastCvcValid && vc * ZXNEXT_SCREEN_TOTAL_HC + hc < ZXNEXT_COPPER_RELOAD_TACT) {
    /* Before this frame's reload cvc is still the counter that ran through the previous frame
       (zxula_timing.vhd ~456-470): +1 at every hc_ula wrap, back to 0 only when it equals c_max_vc. After a
       timing change that is not the new timing's formula: the counter carries the old frame's count on, and
       one above the new c_max_vc runs on to the 9-bit wrap (F3, VT-002). Without a change it is the formula. */
    const uint32_t steps = hc >= ZXNEXT_COPPER_HC_ULA_ORIGIN ? vc + 1u : vc;
    const uint32_t last = zxnextCopperPrevFrameLastCvc;
    const uint32_t maxVc = ZXNEXT_COPPER_TOTAL_VC - 1u;
    return last <= maxVc ? (last + steps) % (maxVc + 1u) : (last + steps) & 0x1ffu;
  }
  return zxnextCopperVcToCopperLine(hc >= ZXNEXT_COPPER_HC_ULA_ORIGIN ? vc : vc + ZXNEXT_COPPER_TOTAL_VC - 1u,
                                    zxnextCopperOffsetAt(vc, hc));
}

static inline uint32_t zxnextCopperHcAt(uint32_t hc) {
  return (hc + ZXNEXT_SCREEN_TOTAL_HC - ZXNEXT_COPPER_HC_ULA_ORIGIN) % ZXNEXT_SCREEN_TOTAL_HC;
}

// The line interrupt pulse ($22/$23). Mirrors NextComposedScreenDevice.lineInterruptStartTact: it
// starts at hc_ula 255 of copper line L-1 (the last line for L = 0), $64 offset included, and lasts as
// long as the ULA interrupt pulse. Kept here because it is expressed in the copper's beam coordinates.
static inline uint32_t zxnextVideoLineIntStartFor(uint32_t targetCvc, uint32_t offset) {
  uint32_t rawVc = (targetCvc + ZXNEXT_COPPER_DISPLAY_Y_START + ZXNEXT_COPPER_TOTAL_VC - offset) % ZXNEXT_COPPER_TOTAL_VC;
  return rawVc * ZXNEXT_SCREEN_TOTAL_HC + ZXNEXT_COPPER_HC_ULA_ORIGIN + 255u;
}

/* The frame tact the line interrupt's pulse starts at this frame, or 0xffffffff when it does not fire */
static uint32_t zxnextVideoLineIntStart(void) {
  uint32_t line = lineInterrupt & 0x1ffu;
  /* int_line_num = line - 1 is compared with cvc (0 ... c_max_vc): lines past c_max_vc + 1 never fire */
  if (line > ZXNEXT_COPPER_TOTAL_VC) return 0xffffffffu;
  uint32_t targetCvc = line == 0u ? ZXNEXT_COPPER_TOTAL_VC - 1u : line - 1u;
  /* the match is where cvc reaches targetCvc under the offset in effect there: after this frame's
     reload, or before it */
  uint32_t start = zxnextVideoLineIntStartFor(targetCvc, zxnextCopperOffsetAfterReload);
  if (start < ZXNEXT_COPPER_RELOAD_TACT) {
    start = zxnextVideoLineIntStartFor(targetCvc, zxnextCopperOffsetBeforeReload);
    if (start >= ZXNEXT_COPPER_RELOAD_TACT) return 0xffffffffu;
  }
  return start;
}

static uint32_t zxnextVideoLineIntActive(uint32_t frameTact) {
  uint32_t start = zxnextVideoLineIntStart();
  if (start == 0xffffffffu) return 0;
  uint32_t elapsed = (frameTact + ZXNEXT_RENDERING_TACTS_IN_FRAME - start) % ZXNEXT_RENDERING_TACTS_IN_FRAME;
  return elapsed < zxnextTimingIntPulseLengthAt(start);
}

static void zxnextCopperExecuteTick(uint32_t cvc, uint32_t hc);

/*
 * After the ticks of the position (cvc, hcUla), with zxnextCopperFrameTact already on the next one: the
 * frame tact up to which the copper only waits (zxnextCopperIdleUntil), or 0 when the next position must
 * run. Idle means nothing is in flight - the mode was seen, no MOVE output, no NextReg write pending - and
 * the word at the list address is a WAIT; each such tick only loads that word into zxnextCopperListData
 * (done here, once). `cvc` stays the same up to the next `hc_ula` wrap (zxnextCopperLineAt: it changes,
 * and the reload and the loop restart happen, only at `hc_ula` 0), so the WAIT can only be met at its own
 * `hc_ula` on its own line, or after that wrap.
 */
static uint32_t zxnextCopperIdleEnd(uint32_t cvc, uint32_t hcUla) {
  uint8_t mode = zxnextCopperStartMode;
  if (mode == 0u || zxnextCopperLastMode != mode || zxnextCopperDout || zxnextCopperDoutDelayed || zxnextCopperReq) {
    return 0u;
  }
  uint32_t word = ((uint32_t)zxnextCopperMemory[zxnextCopperListAddress * 2u] << 8u) |
    zxnextCopperMemory[zxnextCopperListAddress * 2u + 1u];
  if ((word & 0x8000u) == 0u) return 0u;
  uint32_t next = hcUla + 1u;
  if (next >= ZXNEXT_SCREEN_TOTAL_HC) return 0u; /* the next position is the wrap */
  uint32_t skip = ZXNEXT_SCREEN_TOTAL_HC - next;
  if (cvc == (word & 0x1ffu)) {
    uint32_t waitHc = ((word >> 9u) & 0x3fu) * 8u + 12u;
    if (waitHc <= next) return 0u;
    if (waitHc - next < skip) skip = waitHc - next;
  }
  zxnextCopperListData = (uint16_t)word;
  return zxnextCopperFrameTact + skip;
}

static void zxnextCopperAdvanceTo(uint32_t frameTact) {
  if (!zxnextCopperIsActive()) return;
  while (zxnextCopperFrameTact < frameTact) {
    if (zxnextCopperFrameTact < zxnextCopperIdleUntil) {
      // --- Waiting: move the beam counters over the positions whose ticks would change nothing
      uint32_t stop = zxnextCopperIdleUntil < frameTact ? zxnextCopperIdleUntil : frameTact;
      uint32_t column = zxnextCopperCurrentColumn + (stop - zxnextCopperFrameTact);
      while (column >= ZXNEXT_SCREEN_TOTAL_HC) {
        column -= ZXNEXT_SCREEN_TOTAL_HC;
        zxnextCopperCurrentLine++;
      }
      zxnextCopperCurrentColumn = column;
      zxnextCopperFrameTact = stop;
      continue;
    }
    uint32_t cvc = zxnextCopperLineAt(zxnextCopperCurrentLine, zxnextCopperCurrentColumn);
    uint32_t hcUla = zxnextCopperHcAt(zxnextCopperCurrentColumn);
    for (uint32_t tick = 0u; tick < ZXNEXT_COPPER_TICKS_PER_HC; tick++) zxnextCopperExecuteTick(cvc, hcUla);
    zxnextCopperCurrentColumn++;
    if (zxnextCopperCurrentColumn >= ZXNEXT_SCREEN_TOTAL_HC) {
      zxnextCopperCurrentColumn = 0u;
      zxnextCopperCurrentLine++;
    }
    zxnextCopperFrameTact++;
    zxnextCopperIdleUntil = zxnextCopperIdleEnd(cvc, hcUla);
  }
}

/*
 * A Copper instruction completes (a WAIT is satisfied, a MOVE or NOP is issued) at the current list
 * address: latch it if it is watched and no earlier hit is waiting to be taken (trap T2). Called only
 * when the watch is armed (trap T3). `kind`: 1 WAIT, 2 MOVE, 3 NOP.
 */
static void zxnextCopperCheckWatch(uint32_t kind, uint32_t cvc, uint32_t hc) {
  if (zxnextCopperHit) return;
  uint32_t index = zxnextCopperListAddress & 0x3ffu;
  if (!zxnextCopperWatchAny && !(zxnextCopperWatch[index >> 3] & (1u << (index & 7u)))) return;
  zxnextCopperHit = 0x80000000u | (kind << 28) | ((hc & 0x1ffu) << 19) | ((cvc & 0x1ffu) << 10) | index;
}

// The copper compares against `cvc`, the copper-offset vertical counter built in
// `zxula_timing.vhd`, not the raw ULA vertical counter: `zxnext.vhd` wires
// `vcount_i => cvc`, and `copper.vhd` has no offset input of its own. The caller supplies
// the already-rebased line (see NextComposedScreenDevice.vcToCopperLine).
// See dev/plans/CSPECT_DIFFERENTIAL_DEBUGGING_PLAN.md 15.5.
static void zxnextCopperExecuteTick(uint32_t cvc, uint32_t hc) {
  zxnextCopperIdleUntil = 0u;
  /* zxnext.vhd ~4689-4714, on this edge, from the values before it: copper_req (latched on the previous
   * edge) makes the NextReg write; a rising copper_dout latches the next request. */
  uint32_t write = zxnextCopperReq;
  uint32_t writeData = zxnextCopperReqData;
  zxnextCopperReq = zxnextCopperDout && !zxnextCopperDoutDelayed;
  if (zxnextCopperReq) zxnextCopperReqData = zxnextCopperData;
  zxnextCopperDoutDelayed = zxnextCopperDout;

  /* copper.vhd, on the same edge, with the mode before the write above */
  uint8_t mode = zxnextCopperStartMode;
  if (zxnextCopperLastMode != mode) {
    zxnextCopperLastMode = mode;
    if (mode == 1u || mode == 3u) zxnextCopperListAddress = 0u;
    zxnextCopperDout = 0u;
  } else if (mode == 3u && cvc == 0u && hc == 0u) {
    zxnextCopperListAddress = 0u;
    zxnextCopperDout = 0u;
  } else if (mode != 0u) {
    if (zxnextCopperDout) {
      zxnextCopperDout = 0u; /* the tick after a MOVE only clears the output */
    } else {
      /* the list RAM is read on the falling edge: the word at the current address is here */
      zxnextCopperListData =
        ((uint16_t)zxnextCopperMemory[zxnextCopperListAddress * 2u] << 8u) |
        zxnextCopperMemory[zxnextCopperListAddress * 2u + 1u];
      if (zxnextCopperListData & 0x8000u) {
        uint32_t waitLine = zxnextCopperListData & 0x1ffu;
        uint32_t waitHc = ((zxnextCopperListData >> 9u) & 0x3fu) * 8u + 12u;
        if (cvc == waitLine && hc >= waitHc) {
          if (zxnextCopperWatchArmed) zxnextCopperCheckWatch(1u, cvc, hc);
          zxnextCopperListAddress = (zxnextCopperListAddress + 1u) & 0x3ffu;
        }
      } else {
        /* MOVE; register 0 is a NOP: no output pulse */
        zxnextCopperData = zxnextCopperListData & 0x7fffu;
        if (zxnextCopperData & 0x7f00u) zxnextCopperDout = 1u;
        if (zxnextCopperWatchArmed) zxnextCopperCheckWatch((zxnextCopperData & 0x7f00u) ? 2u : 3u, cvc, hc);
        zxnextCopperListAddress = (zxnextCopperListAddress + 1u) & 0x3ffu;
      }
    }
  } else {
    zxnextCopperDout = 0u;
  }

  /* the NextReg process writes on this edge; the copper lags the CPU, so it writes at its own tact */
  if (write) {
    zxnextNextRegWriteTactOverride = zxnextCopperFrameTact;
    /* Labelled so a NextReg write breakpoint can choose to watch copper writes: off by default,
       because a copper list runs every frame and a user debugging their own code means the CPU. */
    zxnextNextRegWriteOrigin = ZXNEXT_NEXTREG_ORIGIN_COPPER;
    zxnextNextRegSetDirect((writeData >> 8u) & 0x7fu, writeData & 0xffu);
    zxnextNextRegWriteOrigin = ZXNEXT_NEXTREG_ORIGIN_NONE;
    zxnextNextRegWriteTactOverride = 0xffffffffu;
  }
}


static uint32_t zxnextCopperReadMemory(uint32_t address) { return zxnextCopperMemory[address & 0x7ffu]; }
static uint32_t zxnextCopperGetStartMode(void) { return zxnextCopperStartMode; }
static uint32_t zxnextCopperGetInstructionAddress(void) { return zxnextCopperInstructionAddress; }
static uint32_t zxnextCopperGetListAddress(void) { return zxnextCopperListAddress; }
static uint32_t zxnextCopperGetListData(void) { return zxnextCopperListData; }
static uint32_t zxnextCopperGetDout(void) { return zxnextCopperDout; }
static uint32_t zxnextCopperGetVerticalLineOffset(void) { return zxnextCopperVerticalLineOffset; }
static uint32_t zxnextCopperGetFrameTact(void) { return zxnextCopperFrameTact; }
static uint32_t zxnextCopperGetMemoryPtr(void) { return (uint32_t)(uintptr_t)zxnextCopperMemory; }

/* The beam at the CPU's current tact, in the Copper's own coordinates (`cvc`, `hc_ula`; trap T4) */
static uint32_t zxnextCopperGetBeam(void) {
  uint32_t vc = currentFrameTact / ZXNEXT_SCREEN_TOTAL_HC;
  uint32_t rawHc = currentFrameTact % ZXNEXT_SCREEN_TOTAL_HC;
  uint32_t cvc = zxnextCopperLineAt(vc, rawHc) & 0x1ffu;
  uint32_t hcUla = zxnextCopperHcAt(rawHc) & 0x1ffu;
  uint32_t at = (uint32_t)zxnextCopperListAddress * 2u;
  uint32_t waiting = zxnextCopperStartMode != 0u && (zxnextCopperMemory[at] & 0x80u) != 0u;
  return cvc | (hcUla << 9) | (waiting << 18);
}

static uint32_t zxnextCopperGetTiming(void) {
  return (uint32_t)ZXNEXT_COPPER_TOTAL_VC | ((uint32_t)ZXNEXT_SCREEN_TOTAL_HC << 16);
}
