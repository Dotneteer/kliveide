# SID stage B: the 6581's non-linear filter (C64.md §6.2)

Part of the Commodore plan (`COMMODORE_PLAN.md` Phase 5; decision D9: Klive's own SID, digital exact, analog
staged). Stage A is complete (`SID_STAGE_A.md`): the DACs, the voices' DC, a linear state-variable filter with
Klive's own cutoff curves, the board's output stage, band-limiting, and `dev/scripts/sid/sid-oracle.ts` against
x64sc with pinned tolerances. Stage B makes the **6581's** filter behave like the chip's: its active stages are
self-biased NMOS inverters, linear only for small signals, and its cutoff is set by FETs used as voltage-controlled
resistors (SID §4.1), so the cutoff moves with the signal, loud signals distort, and the gain differs from a
linear filter's. The 8580's filter has real op-amps and stays stage A's (SID §4.2). Facts are from
`dev/research/commodore/SID.md` (cited as SID §n). **Status: complete, 2026-12-01: B1-B5 done (below).**

## 1. Goal and exit criteria

- The gap stage A left: the 6581's low-passed levels run 19-38% above x64sc's (relative to the chip's open
  sawtooth; the 8580's within 4%). Stage B brings them within the level tolerance (10%). *Amended at B5 (the
  author, 2026-12-01):* nine of the thirteen 6581 cases are within 10%; four reach this model's limit and are
  pinned at their measured error plus 10 points (B5).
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
*As built (2026-12-01, x64sc only, D-B1 revised):* `sid-oracle.ts B` (13 cases per chip; `results-<chip>.json` in
`.local/sid-oracle/`). Levels relative to the chip's open sawtooth, H2/H3 in dB against the fundamental:

| 6581 case | Klive level | x64sc level | Klive H2 | x64sc H2 | Klive Hz | x64sc Hz |
|---|---|---|---|---|---|---|
| triangle 440 Hz, 1 voice, LP FC hi 48 | 1.01 | 0.65 | none | -17.5 | 673 | 827 |
| the same, 2 voices | 2.03 | 1.30 | none | -16.4 | 663 | 763 |
| the same, 3 voices | 3.04 | 1.83 | none | -9.1 | 652 | 813 |
| 1 voice, LP FC hi 16 | 0.97 | 0.37 | none | -20.1 | 505 | 897 |
| 3 voices, LP FC hi 160 | 3.04 | 1.90 | none | -13.5 | 800 | 947 |
| 3 voices, LP 48, RES 8 / 15 | 3.11 / 3.15 | 2.11 / 2.43 | none | -7.6 / -6.7 | | |
| 3 voices, BP 48 / HP 48 | 0.52 / 0.15 | 1.42 / 0.46 | none | -15.6 / -5.8 | 1265 / 2920 | 937 / 1548 |
| pulse 220 Hz, LP 48, sustain 3 / 7 / 11 | 0.39 / 0.88 / 1.33 | 0.31 / 0.67 / 1.00 | none | -26 | 1279 (all) | 860 / 978 / 1167 |

What stage B has to make: (1) distortion growing with level (x64sc's H2 from -17.5 dB at one voice to -9 at
three; Klive none); (2) the cutoff rising with level (+36% from sustain 3 to 11; Klive constant); (3) the
filter's gain (Klive's low-passed levels 48-167% above x64sc's, band-pass and high-pass 63-67% below); (4)
resonance raising the level (+33% from RES 0 to 15 in x64sc, +4% in Klive). The triangle cases' centroids are
a weak measure (both sides' noise floors weigh in: the 8580's H3 agrees to 0.2 dB where its centroids differ up to
29%), so B5 judges them by level and harmonics, brightness on the pulse cases. **The 8580** (not stage B's):
low-pass levels within 5%, its H2 -34 to -41 dB in x64sc (Klive none), band-pass -13% and high-pass -20%: a stage
A residual, recorded for a later look.

**B2. The 6581's integrators, non-linear.** Klive's own model of an integrator (D-B2): the FC DAC's voltage on a
VCR transistor's gate, its conductance depending on the signal's voltage on its source and drain (so the cutoff
moves with the level), into an inverting stage with a saturating transfer function. Run every cycle as a single
fixed-point step, as stage A's filter is (D-B5). Parameters fitted to the oracle with a Klive tool, the fit's
score recorded, the 6581 bias setting kept (it moves the VCR's operating point).
*As built (2026-12-01):* `sid-analog.c`'s 6581 path while `sidFilterAccurate` (`c64SetSidFilterQuality`, default
1): the filtered voices with their DC around an operating point V0, `hp = sat(in - lp - d bp)`,
`bp = sat(bp + c hp (1 + A hp))`, `lp = sat(lp + c bp (1 + A bp))`, `sat(x) = S tanh(x / S)`, its own cutoff curve
(220 Hz to TOP), damping and output gain, nine parameters fitted by `dev/scripts/sid/filter6581-fit.ts` (the model
in TypeScript on the chip's own DACs, random search then Nelder-Mead; error 484 -> 82.7). The fit showed stage A's
6581 curve far too high (about 2.8 kHz at FC hi 48 where x64sc's band-pass and high-pass ratios put about 0.6-0.9
kHz): stage A had matched x64sc's brightness only because x64sc's distortion adds harmonics. Against x64sc: the
low-passed triangle at one voice +4% (stage A +57%), high-pass -3% (-67%), H2 -18.8 / -11.0 dB at one / three
voices (x64sc -17.5 / -9.1; stage A none), the pulse's brightness rising 947 -> 1135 Hz from sustain 3 to 11
(x64sc 854 -> 1167), the stage A pulse cases' brightness -17% to +3% and levels within 17%. Left for B3: RES 15
-21%, band-pass -32%, FC hi 16 at one voice +57%. Cost: 5.9x real time with sound against 6.7x Linear (12%, inside
D-B5's 15%: full rate). Fast tests: H2 grows with level, the cutoff rises with level, Linear and the 8580 unchanged.

**B3. Resonance, the mixer and the filter's gain.** The resonance feedback through the same non-linear stages
(amplitude limiting at high RES and level), the mode bits' summing and the 6581's output mixer, tuned until the
B1 levels are within tolerance.
*As built (2026-12-01):* three changes to B2's model, refitted from its parameters (error 82.7 -> 63.9): the
resonance network's Q grows with RES (damping D0 / (1 + D1 RES / 15), where B2's linear fall hit its floor by RES
8); the mixer takes BP and HP with their own gains (1.74, 1.40); the VCR's square-law term scales with the cutoff
(A (1 kHz / fc)^P, P fitted to -1.0). Against x64sc: band-pass 0% (B2 -32%), high-pass -2%, RES 8 / 15 -8% /
-19% (B2 -10% / -21%; the level rises 35% from RES 0 to 15, x64sc 33%), FC hi 16 +43% at one voice and -27% at
three (x64sc's level grows 4.3x from one voice to three there, Klive's 2.2x), three voices at FC hi 48 -20%; the
other cases within 10%. Those four are this model's limit; B5 sets their tolerances. Cost: 5.8x real time with
sound against 6.6x Linear (12.6%). Fast test: resonance raises the level 20-50%.

**B4. The quality setting.** Machine › SID: "Filter: Accurate / Linear" (stage B / stage A for the 6581), the
filter bias as a user setting (the core already takes `c64SetSidFilterBias`), both host settings that select code
and parameters, never machine state; the default per D-B3; cost measured with sound.
*As built (2026-12-01):* Machine › SID Filter: "Accurate (6581's Non-Linear Filter)" (the default: B3's cost, 12.6%,
is inside D-B5's 15%) / "Linear (Faster)", and "Filter Bias (6581)" in five steps, Darkest (+1000) to Brightest
(-1000), Normal 0 (`C64_SID_FILTER_BIASES`, `c64SidSettings.ts`). Saved in the machine's configuration
(`MC_C64_SID_FILTER`, `MC_C64_SID_FILTER_BIAS`), applied live by custom commands (`sidFilter:`,
`sidFilterBias:`) and at setup; a power-on keeps them (the audio reset used to set the bias back to 0). Tests:
`test/main/c64-menus.test.ts` (the menu), `test/c64-hw/sid-settings.test.ts` (configuration, commands, power-on).
Not checked in the running app: the menu is native (CDP cannot drive it). **For later (T9a):** the C64 keeps no
keyframes yet; when reverse debugging comes to it (Phase 7), `sidFilterAccurate`, `sidFilterBias`, the SID's
analog state and the decimators must be on its build script's volatile list.

**B5. Proof and docs.** The B1 cases pinned in `sid-oracle.ts`; fast tests of the invariants (distortion grows
with level; the cutoff moves with level; Linear equals stage A exactly); the core README's SID section; the plan
rows; `dev/ai/` notes if a lesson needs one.
*As built (2026-12-01; the author's decisions on the tolerances):* `sid-oracle.ts` checks every stage B case on
both chips (`TOLERANCE` in the tool): levels within 10%, except the four at the model's limit, pinned at their
measured error plus 10 points (6581: FC hi 16 one voice 50% (+43%), three voices 35% (-27%), three voices at FC hi
48 30% (-20%), RES 15 30% (-19%)) and the 8580's band-pass and high-pass, a stage A residual, at 25% (-13%, -20%);
the 6581's H2 within 8 dB of x64sc's (worst -6.9 dB, two voices at FC hi 48; the 8580's filter is linear by
decision, so its H2 is not compared); the pulses' brightness within 25% (worst +11.6%). The run on 2026-12-01: 44
of 44 within, stage A's 16 too. Fast tests (`test/c64-hw/sid.test.ts`, `sid-settings.test.ts`): distortion grows
with level, the cutoff rises with level, resonance raises the level, Linear and the 8580 unchanged by the switch,
the settings from configuration, live and kept by a power-on. The lesson, in the core README and here (B2): a
brightness measure tuned against an oracle that distorts mistakes its harmonics for cutoff; compare the filter
by its mode outputs' levels (BP/LP, HP/LP) as well. **Not done:** listening by ear on tunes the author owns (§1),
which is the author's; the in-app check of the menu (B4).

**After stage B: the listening refit (2026-12-01).** The author compared Klive with x64sc by ear on the A/B page
(`sid-oracle.ts --wav`): the low-passed triangles at FC hi 48 sounded lower in Klive, resonance 8 and 15 quieter,
the pulse at FC hi 16 more metallic, the other stage A cases slightly different. Measured: x64sc's octave (H2) is
stronger on those triangles, Klive's pulse at FC hi 16 has a stronger 3rd harmonic, and at FC hi 96-224 Klive's
pulses carried a 2nd harmonic (-23 to -30 dB) that x64sc's lack (-50 to -66). The oracle now measures the pulses'
harmonics too, and the fit weights them more (H2 / 1.6 dB, H3 / 2.5 dB, the resonance levels twice; the tool's
defaults). Of three versions put on the page (current, middle, a stronger weighting that dulled the low-cutoff
pulses), the author chose the middle one by ear: the extra pulse distortion gone (-50 to -61 dB), the octave closer
(two voices -20.9 against -16.4 dB, was -23.3), the cutoff still rising with level; the VCR's square-law term
fitted to about zero (the stages' saturation carries the distortion). The metallic edge at FC hi 16 stays (H3 -6.4
against -12.5 dB). Four levels moved past 10% and are pinned at measured + 10 points (tri1-lp160 23%, the pulse at
sustain 7 and 11 23% and 27%, tri3-lp16 45%); the 6581's pulses' H2 is checked within 8 dB.

**The input loading (2026-12-01).** reSID's filter (read for facts only, D1, with the author's permission) models the
summer and the mixer as finite-gain NMOS stages whose gain depends on how many inputs are connected (2-6 at the
summer: the routed voices and the two feedbacks; 0-7 at the mixer, silent unrouted voices included). Klive's model
got one parameter for each (AS 1.54, AM 3.04; the mixer normalised to three inputs, the level reference), refitted
with the middle weights (error 127 -> 93.7). Against x64sc: resonance 15 -19% -> -3%, three triangles at FC hi 48
-22% -> -8%, the lowest cutoff +41% / -35% -> +28% / -27%, the pulse at sustain 7 and 11 within 4%; worse: three
triangles at FC hi 160 +21% (was +1%), resonance 8 +11% (was -7%). 3OFF leaves 0.78 of a digi (x64sc 0.745; a new
oracle case, digi-3off): voice 3 takes its mixer input along. The 8580's mixer shows no loading in x64sc (two thirds).
The 8580's linear filter then got its own constants (not stage B's model): reSID's resonance mapping, a fitted
cutoff line and fitted output paths (`filter8580-fit.ts`); every 8580 case within 10% of x64sc.

## 3. Decisions

Decided by the project author on 2026-12-01: **D-B1 (b), D-B2 (a), D-B3 (a), D-B4 (a)**, each as recommended;
the sidplayfp install (D-B1) is approved, to be done when B1 starts. D-B5 is a working rule.
**D-B1 revised to (a), x64sc only (the author, 2026-12-01, at B1):** Homebrew has no sidplayfp player, and its
libsidplayfp 3.1.2 bottle is built without reSIDfp (3.x moved it to a separate libresidfp, not packaged; the bottle
has only the lightweight SIDLite engine). The author chose x64sc alone over building libresidfp from source; the
bottle was installed, found unusable and uninstalled. Where x64sc's one model cannot separate a model error from
chip variation, the tolerance is set by ear.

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
  *Applied in the speed work (the author, 2026-12-01), for the whole analog path:* `SID_ANALOG_STEP` 2; the 6581's
  parameters refitted at half rate (error 63.8, full rate 63.9), every oracle check passing; about 2-4% faster.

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
(the speed work), the noise-combination gaps of A1 (closed afterwards for VICE parity: the C64 core README, "SID/").
