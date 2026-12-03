# SID stage A: the analog part, linear (C64.md §6.2)

Part of the Commodore plan (`COMMODORE_PLAN.md` Phase 5; decision D9: Klive's own SID, digital exact, analog
staged). The digital part is in (`src/emu/machines/commodore/common/wasm/sid.c`; SID/ testprogs 134 of 191,
x64sc 147); sound is the simple path of `c64-audio.c` (voices x envelope x volume, a box filter, a DC
high-pass). Stage A replaces that path with a model of the chip's analog side that is linear apart from the
combined waveforms and the DACs; stage B (the 6581's non-linear filter) comes after it, behind a quality
setting. Facts are from `dev/research/commodore/SID.md` (cited as SID §n). **Status: decided 2026-12-01 (§3);
A1-A7 done (2026-12-01, below): stage A is complete; stage B is planned next.**

## 1. Goal and exit criteria

- The 13 SID/ testprogs x64sc passes and Klive fails (all combined waveforms: wb_testsuite 8, osc_topbit 3,
  wf12nsr, detect-1-old) pass; nothing on the pass list is lost.
- The C64 sounds like a C64: the filter, the 6581's `$D418` digis, the board's output stage; compared with
  the oracle (§3, D-A3) on Klive-written register sequences within tolerances fixed after the first
  measurement (C64.md §6.4), and heard by ear on a few tunes the developer owns (HVSC is never committed).
- The core stays above the speed it has now (7.5x real time; M1 needs 10x: the speed work is separate, §6).
- The digital state stays exact in every mode: stage A only shapes the audio, except the combined waveforms,
  which the CPU reads through OSC3 and which feed the noise writeback.

## 2. The work, in commits

**A1. Combined waveforms (digital-visible; first).** Replace the AND with Klive's own model of the DAC input
lines (SID §2.1): each output bit is pulled down by its neighbours' zeros with a strength falling off with
distance, pulse interconnecting every bit, saw+tri as saw combined with itself shifted left, the 8580's upper
selector transistors at double resistance, pulse+tri's strong pull-down on the LSB. Parameters per chip,
fitted by a Klive tool to real-chip data (D-A1), kept as a short constant table in `sid.c` with the fit's
score recorded. Then the noise writeback from the combined output, and the 6581's sawtooth top-bit pull on the
accumulator MSB (SID §1.6, osc_topbit). Proof: the 13 testprogs; the fit's bit error against every dump.
*As built:* the model in `sid.c` with the fitted table (6581 1.0-1.8% of bits off, 8580 1.7-3.7%; the AND 19-47%),
`dev/scripts/sid/combined-fit.ts` and `combined-emit.ts`; SID/ 134 -> 137 (detect-1-old, osc_topbit pulse and
triangle). Noise combinations stay ANDed: making noise a driver lost 13 writeback tests, and the dumps have none;
the 10 gaps left (wb_testsuite 8, osc_topbit noise, wf12nsr) were closed later with reSID's noise rules (VICE parity,
2026-12-01; the C64 core README, "SID/").

**A2. The DACs.** The 12-bit waveform DAC and the 8-bit envelope DAC as R-2R ladders: the 6581's with a ratio
of about 2.2 and no termination, the 8580's at 2.0 and terminated (SID §3.1). Klive computes both tables at
init from those circuit facts; no table is copied.

**A3. Mixer and DC offsets.** Each voice's DAC output around its zero level (the 6581's waveform zero at about
$380 of $FFF, SID §4.3; the 8580's, X13, from D-A5), the volume DAC multiplying the sum, so writing `$D418`
plays a 6581 digi and the 8580's is near silent; EXT IN at 0 (OQ9; digi boost later, as an option); 3OFF and
the FILT routing.

**A4. The filter, linear.** A state-variable filter (two integrators) per chip: HP, BP, LP summed by the mode
bits; resonance from the RES bits; the cutoff from the 11-bit FC through a per-chip curve (D-A2): the 8580's
close to linear (22 nF), the 6581's strongly non-linear and different from chip to chip (470 pF). Run at a
rate the cost allows (D-A4), stable at every FC.

**A5. The board's output stage.** First-order low-pass at about 16 kHz and high-pass at about 16 Hz
(SID §4.4), replacing `c64-audio.c`'s DC filter.

*As built (A2-A5, 2026-12-01):* `common/wasm/sid-analog.c`, run every cycle, 5-8% of the core's speed (7.0x with
sound). The ladders solved per bit (8580 linear to 1e-4, the 6581 uneven); the 6581's voice DC 0.4 (0.34 since A7) and zero $380;
the cutoff curves tuned against x64sc's recordings (`.local/c64-wip/sidcmp/`: a low-passed 220 Hz pulse's
spectral centroid at FC hi 16-224): the 6581's S-curve midpoint at 36% of FC's range (within ~20%), the 8580 at
30 Hz + 10 Hz per step (within ~8%). The first tolerances (C64.md §6.4): brightness 20% (6581) / 10% (8580),
open waveforms and digis 10%, levels compared after a gain. Fast tests: the DACs' linearity, a low-pass damping
a 4 kHz triangle 20x, a 6581 digi audible and the 8580's 20x quieter.

**A6. Band-limiting to the host rate.** Replace the box filter with a proper decimator (a polyphase FIR, or a
biquad cascade then decimation; SID §6.1), cost measured. The analog path may run at a reduced rate and may be
skipped while audio is muted (turbo, headless tests) without touching the digital state (OQ11); host settings
never reach state that enters keyframes.
*As built (2026-12-01; the author chose CIC + FIR and deferred the mute skip):* `common/wasm/sid-decimator.c`, a
third-order CIC decimating by 4 in wrapping integers, then a Kaiser-windowed sinc FIR (80 dB; pass band to 0.40,
stop band from 0.60 of the host rate; about 140 taps at 44.1 kHz) evaluated per host sample at its sub-cycle time
(the per-sample average had up to 1 cycle of timing jitter). A 3.7 kHz triangle's aliases: -88 dB (the average:
-48); a fast test pins below -75. Cost: 6.8x real time with sound against 7.2x (CIC about 2.5%, FIR about 4%);
the analog path with A6 is 10.5% below the simple mix's 7.6x, just over D-A4's line, left to the speed work.
Headless runs already skip the path (no host rate); the skip while muted needs a host signal that keeps
recordings (the renderer mutes after the core, and the recorder still takes the samples): deferred to the speed
work. A sawtooth's floor near -40 dB is the chip's own (its harmonics fold at the clock), not the decimator's.

**A7. Proof and docs.** The oracle comparisons (D-A3) as local tools with pinned tolerances; fast tests for
each stage's invariants (a filter's -3 dB point, a digi's step size, DC levels); the core README's SID section;
the plan rows.
*As built (2026-12-01):* `dev/scripts/sid/sid-oracle.ts` runs Klive's programs (an open sawtooth and triangle, a
low-passed pulse at FC hi 16-224, a `$D418` digi) on Klive and on x64sc, levels relative to each chip's sawtooth,
and fails outside the pinned tolerances: brightness 25% on the 6581 (the author's decision: FC hi 16 measured
-21%, chips differ) and 10% on the 8580, levels 10%. The 6581's voice DC was an estimate (0.4) and is now 0.34,
tuned to x64sc's digi level (the author's decision; -0.4% after it). Open, for stage B: the 6581's low-passed
levels are 19-38% above x64sc's (the 8580's within 4%). Fast tests: the 8580's -3 dB point (-2.98 dB measured)
and -12 dB an octave above, a digi's step size (a fifteenth of 0 <-> 15) and each voice's DC (3OFF: two thirds).

## 3. Decisions

Decided by the project author on 2026-12-01: **D-A1 (a), D-A2 (a), D-A3 (a), D-A5 none**, each as recommended.
D-A4 is a working rule, not a choice: measure at full rate first.

- **D-A1 Combined-waveform data.** (a) Fit Klive's model to the real-chip OSC3 dumps in the fetched VICE
  testprogs (resid-test `oscsample0/1-{6581,8580}wf{30,50,60,70}.dat`: complete 4096-entry tables of all four
  combinations on a real 6581 and 8580, plus the waveforms refs, wf12nsr's data and wb_testsuite's
  expectations). They carry no licence and stay local: only fitted parameters and their score enter Klive.
  (b) Use reSIDfp's published fitted parameters (numbers from a GPL file; the research pack treats measured
  constants as citable facts, OQ5). (c) Measure Klive's own on real machines (none available here).
  **Decided: (a).**
- **D-A2 The 6581 filter's cutoff curve.** No permissively licensed measured curve exists (SID §8.2). (a) A
  parametric curve of Klive's own shape (the data sheet's range bent as the published descriptions say),
  tuned by ear and against the oracle, with a user "filter bias" setting as reSID offers; (b) fit to the
  oracle's output (that reproduces reSID's model). **Decided: (a)**, the 8580 near-linear.
- **D-A3 The analog oracle.** (a) x64sc's own audio output (`-soundrecdev wav -soundrecarg <file>`), nothing to install, reSID's
  model; (b) install sidplayfp (reSIDfp), the plan's original choice, needs the author's permission.
  **Decided: (a)**; sidplayfp only for stage B, with the author's permission then.
- **D-A4 Cost.** The analog path at the full 985 kHz or at a reduced rate (e.g. every second cycle, with the
  waveform outputs averaged), and the default quality. *Recommendation: measure A2-A6 at full rate first,
  reduce only if the core loses more than 10% of its speed.*
- **D-A5 The 8580's DC offset** (X13): reSIDfp's value with its caveat, or none (no schematic evidence), so
  8580 digis are near silent. **Decided: none**, as the hardware descriptions say. *Revised by the author on
  2026-12-01 for VICE parity:* a DC of 0.07 of a voice, tuned so the 8580's digi matches x64sc's level against an
  open sawtooth (-0.6%); 8580 digis are faint, as in x64sc.

## 4. Order

A1 (closes the testprog gaps, digital-visible), then A2-A5 together (audible), then A6, each its own commit
with the suites (VIC-II, CIA, Lorenz, SID) unchanged or better. Stage B (the 6581's non-linear filter, the
EKV model) is planned after A, with its own decisions.

## 5. Risks

- The combined-waveform fit may not reach the dumps exactly (the chips themselves are not stable: SID §2.1);
  the target is the testprogs, which only test the stable bits.
- The filter's cost on top of the core's current 7.5x.
- Tuning by ear is subjective: every constant records its evidence in the core README.

## 6. Not in stage A

The core's speed (a separate profiling task: M1's 10x gate), stage B, second SIDs (OQ10), digi boost (an
option after A3).
