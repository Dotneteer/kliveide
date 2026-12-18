/*
 * The MM74C923 20-key encoder, shared by the trainer boards (the Southern Cross, the TEC-1;
 * `dev/plans/TEC1_PLAN.md` §4, D8; `dev/plans/SOUTHERN_CROSS_PLAN.md` §3.3, D7).
 *
 * - Key down: after the debounce delay the encoder latches the key's 5-bit code and raises DA.
 * - Key up: DA falls after the debounce delay; the code keeps the last key.
 * - Two keys: the first held key owns the encoder until it is released; then a key still held is taken.
 * - A key released before its debounce ends is never seen.
 *
 * What the CPU sees of it (which bits, a buffer or the encoder's own outputs, DA polled or wired to NMI) is
 * the board's: the board reads `kpdCode` and `kpdDa`, and may hear every change of DA through
 * `KPD_ON_DA_CHANGED`. The debounce is a board constant (each board's KBM capacitor), counted in CPU
 * T-states, so it scales with the clock.
 *
 * The including core defines, before including this file:
 *   KPD_EXPORT_PREFIX       its export prefix: the exports are `<prefix>SetKeyStatus`, `<prefix>GetKeyDebounceTacts`
 *   KPD_DEBOUNCE_TACTS      the debounce delay in T-states
 *   KPD_ON_DA_CHANGED(da)   optional: called after DA changed, with its new level (0 or 1)
 *
 * Every name here is `kpd*`: one core includes one encoder.
 */

#ifndef KPD_EXPORT_PREFIX
#error "Define KPD_EXPORT_PREFIX before including mm74c923.c"
#endif
#ifndef KPD_DEBOUNCE_TACTS
#error "Define KPD_DEBOUNCE_TACTS before including mm74c923.c"
#endif
#ifndef KPD_ON_DA_CHANGED
#define KPD_ON_DA_CHANGED(da) ((void)0)
#endif

#define KPD_PASTE2(a, b) a##b
#define KPD_PASTE(a, b) KPD_PASTE2(a, b)
#define KPD_EXPORT(name) KPD_PASTE(KPD_EXPORT_PREFIX, name)

#define KPD_KEY_COUNT 20u

#define KPD_IDLE 0u
#define KPD_RISING 1u
#define KPD_FALLING 2u

static uint8_t kpdCode;
static uint8_t kpdDa;
/* The keys the user holds, one bit per code */
static uint32_t kpdKeysDown;
/* The key the encoder follows (its code), or 0xFF for none */
static uint8_t kpdOwner;
/* A change of DA under way, and the T-states left until it shows */
static uint8_t kpdPhase;
static uint32_t kpdTimer;

static void kpdReset(uint8_t powerOn) {
  /* --- /RESET does not reach the encoder; only power-on clears it */
  if (!powerOn) return;
  kpdCode = 0u;
  kpdDa = 0u;
  kpdKeysDown = 0u;
  kpdOwner = 0xffu;
  kpdPhase = KPD_IDLE;
  kpdTimer = 0u;
}

/* Whether a change of DA is under way (the clock calls `kpdAdvance` only then) */
static inline uint8_t kpdBusy(void) { return kpdPhase != KPD_IDLE; }

/* The encoder takes the lowest held key, if any, and starts its debounce */
static void kpdTakeHeld(void) {
  kpdOwner = 0xffu;
  kpdPhase = KPD_IDLE;
  for (uint8_t code = 0u; code < KPD_KEY_COUNT; code++) {
    if (kpdKeysDown & (1u << code)) {
      kpdOwner = code;
      kpdPhase = KPD_RISING;
      kpdTimer = KPD_DEBOUNCE_TACTS;
      return;
    }
  }
}

/* Called from the clock while a DA change is under way */
static void kpdAdvance(uint32_t tacts) {
  if (kpdTimer > tacts) {
    kpdTimer -= tacts;
    return;
  }
  kpdTimer = 0u;
  if (kpdPhase == KPD_RISING) {
    kpdCode = kpdOwner;
    kpdDa = 1u;
    kpdPhase = KPD_IDLE;
    KPD_ON_DA_CHANGED(1u);
  } else if (kpdPhase == KPD_FALLING) {
    kpdDa = 0u;
    KPD_ON_DA_CHANGED(0u);
    kpdTakeHeld();
  }
}

/* A key of the encoder (00h-13h) goes down or up */
void KPD_EXPORT(SetKeyStatus)(uint32_t code, uint32_t down) {
  if (code >= KPD_KEY_COUNT) return;
  uint32_t bit = 1u << code;
  if (down) {
    if (kpdKeysDown & bit) return;
    kpdKeysDown |= bit;
    if (kpdOwner == 0xffu) kpdTakeHeld();
    return;
  }
  if (!(kpdKeysDown & bit)) return;
  kpdKeysDown &= ~bit;
  if (code != kpdOwner) return;
  if (kpdPhase == KPD_RISING) {
    /* --- Released inside the debounce: never seen; another held key may take over */
    kpdTakeHeld();
  } else {
    kpdPhase = KPD_FALLING;
    kpdTimer = KPD_DEBOUNCE_TACTS;
  }
}

uint32_t KPD_EXPORT(GetKeyDebounceTacts)(void) { return KPD_DEBOUNCE_TACTS; }
