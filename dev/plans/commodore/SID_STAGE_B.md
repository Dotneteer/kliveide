# SID stage B: the 6581's non-linear filter (C64.md §6.2)

Part of the Commodore plan (`COMMODORE_PLAN.md` Phase 5; decision D9: Klive's own SID, digital exact, analog
staged). Stage A is complete (`SID_STAGE_A.md`): the DACs, the voices' DC, a linear state-variable filter with
Klive's own cutoff curves, the board's output stage, band-limiting, and `dev/scripts/sid/sid-oracle.ts` against
x64sc with pinned tolerances. Stage B makes the **6581's** filter behave like the chip's: its active stages are
self-biased NMOS inverters, linear only for small signals, and its cutoff is set by FETs used as voltage-controlled
resistors (SID §4.1), so the cutoff moves with the signal, loud signals distort, and the gain differs from a
linear filter's. The 8580's filter has real op-amps and stays stage A's (SID §4.2). Facts are from
`dev/research/commodore/SID.md` (cited as SID §n). **Status: decided 2026-12-01 (§3); B1 next.**

## 1. Goal and exit criteria

- The gap stage A left: the 6581's low-passed levels run 19-38% above x64sc's (relative to the chip's open
  sawtooth; the 8580's within 4%). Stage B brings them within the level tolerance (10%).
- The non-linear behaviour, measured on Klive's own programs against the oracle (D-B1): the distortion of a
  filtered tone grows with its level (1, 2 and 3 voices; the harmonic distortion compared), the cutoff shifts with
  the level, resonance at high levels limits in amplitude (SID §4.1, "known residual error"). Tolerances fixed after
  the first measurement (C64.md §6.4) and pinned in `sid-oracle.ts`.
- Heard by ear on a few tunes the developer owns (HVSC is never committed, SID OQ7).
- The digital state stays exact; the stage A tolerances still pass; the 8580 is unchanged.
- Cost measured (D-B5); the quality switch selects code, never state that enters keyframes (C64.md §6.2, T9a).

## 2. The work, in commits

**B1. Measure first (no core change).** Extend `sid-oracle.ts` with the cases stage B is judged by: a low-passed
pulse at 1, 2 and 3 voices (level and harmonic distortion), at RES 0, 8 and 15, at five cutoffs; a sweep of the
input level at a fixed cutoff (the cutoff's shift with level). Record the oracle's numbers (both oracles if
D-B1 (b)) and Klive's stage A numbers: that table is the target.

**B2. The 6581's integrators, non-linear.** Klive's own model of an integrator (D-B2): the FC DAC's voltage on a
VCR transistor's gate, its conductance depending on the signal's voltage on its source and drain (so the cutoff
moves with the level), into an inverting stage with a saturating transfer function. Run every cycle as a single
fixed-point step, as stage A's filter is (D-B5). Parameters fitted to the oracle with a Klive tool, the fit's
score recorded, the 6581 bias setting kept (it moves the VCR's operating point).

**B3. Resonance, the mixer and the filter's gain.** The resonance feedback through the same non-linear stages
(amplitude limiting at high RES and level), the mode bits' summing and the 6581's output mixer, tuned until the
B1 levels are within tolerance.

**B4. The quality setting.** Machine › SID: "Filter: Accurate / Linear" (stage B / stage A for the 6581), the
filter bias as a user setting (the core already takes `c64SetSidFilterBias`), both host settings that select code
and parameters, never machine state; the default per D-B3; cost measured with sound.

**B5. Proof and docs.** The B1 cases pinned in `sid-oracle.ts`; fast tests of the invariants (distortion grows
with level; the cutoff moves with level; Linear equals stage A exactly); the core README's SID section; the plan
rows; `dev/ai/` notes if a lesson needs one.

## 3. Decisions

Decided by the project author on 2026-12-01: **D-B1 (b), D-B2 (a), D-B3 (a), D-B4 (a)**, each as recommended;
the sidplayfp install (D-B1) is approved, to be done when B1 starts. D-B5 is a working rule.

- **D-B1 The oracle.** (a) x64sc only: its reSID already models the 6581's filter at circuit level (its
  `-residfilterbias` is reSID 1.0's DAC bias in millivolts); nothing to install. (b) Also install sidplayfp
  (`brew install sidplayfp`; reSIDfp, a different circuit model with separately measured op-amp data) as a second
  oracle: Klive's programs wrapped as PSID files Klive writes, recorded with its WAV output; where the two
  disagree, the tolerance spans them. *Recommendation: (b)*, since the two engines model the 6581 differently and
  one oracle cannot tell a model's error from a chip's variation; x64sc stays the primary.
- **D-B2 The model.** (a) Klive's own physically motivated model: square-law VCR conductance and a saturating
  inverter stage, few parameters, fitted to the oracle; written from SID §4.1 and textbook MOSFET equations.
  (b) A circuit-level model with measured op-amp transfer curves: the only published curves are data in reSID and
  reSIDfp (GPL); whether measured constants from them may be cited as facts is the research pack's OQ5, the same
  question D-A1 avoided. *Recommendation: (a)*; (b) only if (a) cannot reach the tolerances.
- **D-B3 The default.** (a) Accurate by default for the 6581, Linear selectable; (b) Linear by default, Accurate
  selectable. *Recommendation: (a)* if B2-B3 cost at most D-B5's budget, else (b) until the speed work.
- **D-B4 6581 variants.** (a) One 6581 with the filter bias as a user setting (real chips differ; SID §4.1, X10);
  (b) presets per revision (R2, R3, R4AR), each needing its own data, which Klive does not have (SID §8.2).
  *Recommendation: (a).*
- **D-B5 Cost (a working rule, as D-A4 was).** Measure B2-B3 at full rate first; if stage B costs more than 15%
  over stage A with sound, run the integrators every second cycle and measure the error against the full rate.

## 4. Order

B1 (the target table), then B2, B3, B4, B5, each its own commit with the suites (VIC-II, CIA, Lorenz, SID) and
stage A's oracle tolerances unchanged or better.

## 5. Risks

- A behavioural model may not reach both the levels and the distortion at once; then D-B2 (b) is reopened.
- The two oracles may disagree beyond a useful tolerance; then the tolerance records each and the default is
  chosen by ear.
- Cost: the core is at 6.8x real time with sound, below M1's 10x gate (the separate speed work).

## 6. Not in stage B

The 8580's filter (stays linear), EXT IN and digi boost, second SIDs (OQ10), the mute skip and the core's speed
(the speed work), the noise-combination gaps of A1 (they need data).
