/*
 * The light model of a front-panel machine (`dev/plans/SOUTHERN_CROSS_PLAN.md` §3.2, §4.1): any set of
 * on/off lights - LED segments, single LEDs - whose brightness the eye integrates over time. The
 * Southern Cross is the first user; the next trainer with digits or LEDs includes this file too
 * (`dev/ai/front-panel-machines.md`).
 *
 * Three steps, all deterministic:
 *
 * 1. **Exact lit time.** The machine calls `indSetLit(bitmap, frameTact)` whenever the set of lit
 *    lights changes. The time since the last change is added to the accumulator of every light that
 *    was lit, then the new set takes over. Nothing runs per instruction.
 * 2. **Perceived brightness per frame.** At frame end, `duty = lit / frameTacts` and
 *    `B = min(1, sqrt(duty / IND_DUTY_REF))`: a power law with gamma 0.5, so a faint ghost stays visible
 *    where a linear curve would hide it. B under IND_FLOOR is 0.
 * 3. **Persistence.** `shown += (B - shown) * IND_PERSIST_K`, a first-order lag of one frame's step,
 *    so a slowly scanned digit pulses and a fast one looks steady.
 *
 * The output is one byte per light (0-255), the **indicator buffer**. The **latch view** is what the
 * lit set shows right now at full brightness (255 or 0), for a paused machine.
 *
 * All of it is machine state: state files and reverse debugging capture and replay it.
 *
 * The machine defines, before including this file:
 *   IND_EXPORT_PREFIX   its export prefix (`sc`): the exports are `<prefix>IndicatorBufferPtr` ...
 *   IND_LIGHT_COUNT     the number of lights, at most 256
 *   IND_DUTY_REF        the duty that reads as full brightness (a double, e.g. 0.034)
 *   IND_FLOOR           the brightness under which a light is off (a double, e.g. 0.04)
 *   IND_PERSIST_K       the persistence step per frame, 1 - exp(-frame / tau) (a double)
 *
 * The gamma is fixed at 0.5, `sqrt`, which WebAssembly computes exactly (`f64.sqrt`); the core has no
 * `pow`. Another gamma needs a curve table here.
 */

#ifndef IND_EXPORT_PREFIX
#error "Define IND_EXPORT_PREFIX before including indicators.c"
#endif
#ifndef IND_LIGHT_COUNT
#error "Define IND_LIGHT_COUNT before including indicators.c"
#endif
#ifndef IND_DUTY_REF
#error "Define IND_DUTY_REF before including indicators.c"
#endif
#ifndef IND_FLOOR
#error "Define IND_FLOOR before including indicators.c"
#endif
#ifndef IND_PERSIST_K
#error "Define IND_PERSIST_K before including indicators.c"
#endif

_Static_assert(IND_LIGHT_COUNT > 0 && IND_LIGHT_COUNT <= 256, "1 to 256 lights");

#define IND_PASTE2(a, b) a##b
#define IND_PASTE(a, b) IND_PASTE2(a, b)
#define IND_EXPORT(name) IND_PASTE(IND_EXPORT_PREFIX, name)

/* The lit set as a bitmap, one bit per light */
#define IND_WORDS ((IND_LIGHT_COUNT + 31u) / 32u)

/* The lights lit now */
static uint32_t indLitSet[IND_WORDS];
/* The frame tact of the last change of the lit set */
static uint32_t indLastTact;
/* T-states each light was lit in the current frame */
static uint32_t indLitTacts[IND_LIGHT_COUNT];
/* The persisted brightness, 0..1 */
static double indShown[IND_LIGHT_COUNT];
/* The output: the persisted brightness of each light, 0-255, updated at frame end */
static uint8_t indBuffer[IND_LIGHT_COUNT];
/* The latch view: 255 for each light lit now, 0 otherwise, updated on request */
static uint8_t indLatchView[IND_LIGHT_COUNT];

/* Power on: every light dark, nothing accumulated, nothing persisted */
static void indReset(void) {
  for (uint32_t w = 0; w < IND_WORDS; w++) indLitSet[w] = 0u;
  for (uint32_t i = 0; i < IND_LIGHT_COUNT; i++) {
    indLitTacts[i] = 0u;
    indShown[i] = 0.0;
    indBuffer[i] = 0u;
    indLatchView[i] = 0u;
  }
  indLastTact = 0u;
}

/* Adds the time since the last change, up to `frameTact`, to every lit light */
static void indAccumulate(uint32_t frameTact) {
  const uint32_t elapsed = frameTact > indLastTact ? frameTact - indLastTact : 0u;
  if (elapsed != 0u) {
    for (uint32_t w = 0; w < IND_WORDS; w++) {
      uint32_t bits = indLitSet[w];
      while (bits != 0u) {
        const uint32_t bit = (uint32_t)__builtin_ctz(bits);
        indLitTacts[w * 32u + bit] += elapsed;
        bits &= bits - 1u;
      }
    }
  }
  indLastTact = frameTact;
}

/*
 * The lit set changed at `frameTact` (T-states since the frame began): the old set is credited up to
 * then, and `bitmap` (IND_WORDS words, bit i = light i) takes over.
 */
static void indSetLit(const uint32_t *bitmap, uint32_t frameTact) {
  indAccumulate(frameTact);
  for (uint32_t w = 0; w < IND_WORDS; w++) indLitSet[w] = bitmap[w];
}

/*
 * The frame of `frameTacts` T-states ended: each light's duty becomes its brightness, the brightness
 * moves the persisted value, and the buffer takes it. The next frame starts at tact 0 with the same
 * lit set.
 */
static void indEndFrame(uint32_t frameTacts) {
  indAccumulate(frameTacts);
  const double frame = frameTacts > 0u ? (double)frameTacts : 1.0;
  for (uint32_t i = 0; i < IND_LIGHT_COUNT; i++) {
    double b = __builtin_sqrt(((double)indLitTacts[i] / frame) / IND_DUTY_REF);
    if (b > 1.0) b = 1.0;
    if (b < IND_FLOOR) b = 0.0;
    double shown = indShown[i] + (b - indShown[i]) * IND_PERSIST_K;
    /* --- Settle at the ends: an exponential lag never quite reaches 0 or 1 */
    if (shown < 1.0 / 512.0) shown = 0.0;
    if (shown > 1.0 - 1.0 / 512.0) shown = 1.0;
    indShown[i] = shown;
    indBuffer[i] = (uint8_t)(shown * 255.0 + 0.5);
    indLitTacts[i] = 0u;
  }
  indLastTact = 0u;
}

/* The exports: the buffers, their size, and the latch view's refresh */
uint32_t IND_EXPORT(IndicatorBufferPtr)(void) { return (uint32_t)(uintptr_t)indBuffer; }
uint32_t IND_EXPORT(IndicatorLatchPtr)(void) { return (uint32_t)(uintptr_t)indLatchView; }
uint32_t IND_EXPORT(GetIndicatorCount)(void) { return IND_LIGHT_COUNT; }
void IND_EXPORT(RefreshIndicatorLatchView)(void) {
  for (uint32_t i = 0; i < IND_LIGHT_COUNT; i++) {
    indLatchView[i] = (indLitSet[i / 32u] >> (i % 32u)) & 1u ? 255u : 0u;
  }
}

#undef IND_EXPORT
#undef IND_PASTE
#undef IND_PASTE2
