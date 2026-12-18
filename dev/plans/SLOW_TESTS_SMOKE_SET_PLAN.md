# Slow tests: an 8-minute smoke set and an archive

Status: **done** (2026-12-18). The as-built record is §6; D1-D4 were taken as proposed.

## 1. Goal

`npm run test:slow` must finish within **8 minutes of wall time**. Today it takes 38 minutes. The
tests that do not fit are **archived**, not deleted: they keep passing, can be run on request, and
any one of them can be put back into the active set by moving one line.

- The **smoke set** is what `npm run test:slow` (and the "Slow tests" workflow) runs from now on.
- The **archive** is run only by a new `npm run test:archive`.
- No test file changes in this plan. Archiving is a matter of list membership in `build/e2e-tests.ts`.

## 2. Measurements (2026-12-18, Apple M4 Pro, 14 cores, master at `09158aafbf`)

The full slow tier (`npm run test:slow`): **2,296 s (38 min 16 s) wall**, 37 files passed, 1 skipped,
3,290 tests. Almost all of it is one file running on one worker (checked during the run by pausing
the last worker in the inspector: it was in `drive/1541-testsuite`):

| File | Time | Note |
|---|---:|---|
| `test/c64-hw/vice-testprogs.test.ts` | **2,222 s** | 1,063 list entries (VIC-II 279, CIA 191, Lorenz 316, SID 152, drive 54, plus 71 known failures) run one after another in one worker. The 1541 test suite alone runs ~4.5 min per disk, twice. Runs only where `npm run cbm-tests:fetch -- vice` was run. |
| `test/m6502-hw/harte-full.test.ts` | 0 s (skipped) | Harte's 2.56 million 6502 cases; skipped without `npm run cbm-tests:fetch`, and far beyond any budget with it. |

The other 36 files, run on their own (`vitest run --project=e2e-slow <36 files>`): **201 s (3 min 21 s)
wall**, 36 files and 2,242 tests passed, 1,805 test-seconds. The wall time equals the slowest file,
so that file is the critical path:

| s | File | s | File |
|---:|---|---:|---|
| 199.3 | `test/wasm/reverse/journal-replay-determinism.test.ts` | 46.9 | `test/c64-hw/drive-lazy.test.ts` |
| 161.2 | `test/kbasic/compat/compat.test.ts` | 45.6 | `test/zxnext-hw/sd/nextzxos-save-layer.test.ts` |
| 149.3 | `test/zxSpectrum/sp128-wasm-v2-loader.test.ts` | 41.1 | `test/zxSpectrum/ZxSpectrumP3eWasmV2Machine.test.ts` |
| 98.4 | `test/emu/debug-recording-cores.test.ts` | 39.5 | `test/emu/reverse-step-back-controller.test.ts` |
| 94.5 | `test/emu/debug-recording-sp48.test.ts` | 38.2 | `test/kbasic/corpus/corpus-levels.test.ts` |
| 92.4 | `test/zxSpectrum/spp3e-wasm-v2-loader.test.ts` | 37.9 | `test/kbasic/corpus/corpus-next.test.ts` |
| 75.0 | `test/emu/reverse-cores-controller.test.ts` | 26.9 | `test/c64-hw/fast-paths.test.ts` |
| 71.6 | `test/kbasic/corpus/corpus-debugger.test.ts` | 25.2 | `test/drive-hw/published-loaders.test.ts` |
| 71.0 | `test/wasm/state/wasm-layout.test.ts` | 21.9 | `test/zxSpectrum/ZxSpectrum48WasmV2Machine.test.ts` |
| 70.2 | `test/machines/hardware-specs-cores.test.ts` | 21.5 | `test/emu/reverse-continue-controller.test.ts` |
| 64.4 | `test/kbasic/opt/opt-report.test.ts` | 18.4 | `test/drive-hw/drive1541-format.test.ts` |
| 63.5 | `test/spectrum-kit/visual.test.ts` | 12.8 | `test/drive-hw/drive1541-errors.test.ts` |
| 56.3 | `test/drive-hw/cbm-disks.test.ts` | 11.0 | `test/spectrum-kit/ula-pictures.test.ts` |
| 55.0 | `test/zxSpectrum/ZxSpectrum128WasmV2Machine.test.ts` | 10.2 | `test/spectrum-kit/timing-tests-48k.test.ts` |
| 48.1 | `test/wasm/reverse/export-contract.test.ts` | 9.4 | `test/spectrum-kit/halt2int.test.ts` |
| | | 8.8 | `test/spectrum-kit/timing-tests-128k.test.ts` |
| | | 6.8 | `test/wasm/state/machine-state-determinism.test.ts` |
| | | 6.0 | `test/spectrum-kit/floating-bus.test.ts` |
| | | 3.1 | `test/z88dk/z88dk-templates-run-models.core.test.ts` |
| | | 2.9 | `test/spectrum-kit/bobrowski.test.ts` |
| | | 1.4 | `test/spectrum-kit/timing-test.test.ts` |

Times are from a full parallel run, so they include contention, as `npm run test:timings` does.

Two facts for whoever implements this:

- `vitest run --project=e2e-slow --exclude <file>` does **not** exclude anything: the project's own
  `include`/`exclude` win over the CLI's `--exclude`. Name the files instead, or change the lists.
- The "Slow tests" workflow does not run `cbm-tests:fetch`, so on GitHub the VICE file, Harte's full
  set and the published loaders are already skipped. Its 38-minute cost is local only.

## 3. The proposal

### 3.1 The smoke set: 36 files, plus a sample of the VICE programs

All 36 files above stay in the active slow tier: they fit with room to spare (201 s of 480 s), and
dropping any of them would lose coverage without saving wall time unless
`journal-replay-determinism` goes too.

The VICE programs are the C64's broadest check and should not vanish from the smoke run entirely. A
**new** file, `test/c64-hw/vice-testprogs-smoke.test.ts`, runs a short list of entries,
`src/emu/machines/commodore/c64/wasm/smoke-testprogs.txt`: a few from each of VICII/, CIA/, SID/,
Lorenz and drive/ (never `drive/1541-testsuite`), chosen from measured per-entry times so that the
file stays **under 150 s**. That keeps it off the critical path and the run near 3.5 minutes, with
headroom for a busier or slower machine. The existing VICE file and its pass and known-failure lists
are not touched; the smoke list only names entries that are already in a pass list (the new file
checks that).

### 3.2 The archive: 2 files

| Archived file | Why | Cost when run |
|---|---|---|
| `test/c64-hw/vice-testprogs.test.ts` | 37 minutes on one worker | 2,222 s |
| `test/m6502-hw/harte-full.test.ts` | 2.56 million cases; skipped without the fetched data | skipped here |

### 3.3 How archiving works

The files stay where they are. Moving them would break their relative imports, their `__dirname`
paths to the pass lists, and the folder globs in `E2E_CORE_TESTS` that decide the unit-tier guard and
the inputs.

- `build/e2e-tests.ts` gets a fourth list, `E2E_ARCHIVED_TESTS`, with the same rules as
  `E2E_SLOW_TESTS` (exact paths, each also matching a fast list, each with a comment saying why it is
  there and what it cost).
- `build/vitest.config.ts`: `e2e-cores` and `e2e-kbasic` exclude the slow **and** the archived lists;
  a new project `e2e-archive` includes the archived list.
- `dev/scripts/run-tests.cjs`: a new `--archive` mode (`npm run test:archive`) with its own pass stamp.
  `test:slow`, `test:slow-status` and `release:prepare`'s warning keep their meaning, now about the
  smoke set.
- `test/e2e-tiers.test.ts`: archived entries exist, are listed once, belong to a fast list and are
  not in the slow list.
- **Putting a test back**: move its line from `E2E_ARCHIVED_TESTS` to `E2E_SLOW_TESTS` and run
  `npm run test:timings -- --slow` (§3.4). If the run is still within budget, it stays.

### 3.4 Keeping the smoke set within budget

`dev/scripts/test-timings.cjs` gains `--slow`: it runs `e2e-slow` with the JSON reporter, prints the
wall time and the files slowest first, and **fails when the wall time is over 480 s**. It warns when
a single file is over 240 s, because that file alone sets most of the wall time. The rule, written
into `build/e2e-tests.ts`'s header next to the fast tier's rule: a slow file over the budget is made
cheaper or archived.

## 4. Steps

1. **Archive mechanism.** Add `E2E_ARCHIVED_TESTS`, the `e2e-archive` project, `test:archive` and the
   tier-test checks; move the two files of §3.2. Check: `npm run test:slow` is well under 8 minutes
   locally, and `npm run test:archive` runs both archived files (VICE material fetched).
2. **Budget guard.** `test:timings -- --slow` (§3.4).
3. **VICE sample.** Measure every VICE entry once (one full run of the archived file with the JSON
   reporter, ~37 min), pick the smoke list, add `vice-testprogs-smoke.test.ts` and list it in
   `E2E_SLOW_TESTS` (otherwise the `test/c64-hw/**` glob puts it in the fast tier). Check its time.
4. **Workflow.** `slow-tests.yml` runs the smoke set; add a `tier` input (`slow` / `archive`) to run
   the archive by hand. Decide whether the archive job fetches the VICE material
   (`cbm-tests:fetch -- vice`) so it really runs there. Re-check the shard count against the new size.
5. **Records.** Update every place that names the slow tier's contents or commands: `AGENTS.md`
   ("Current Useful Commands"), `build/e2e-tests.ts`'s header, `dev/ai/release-guide.md`,
   `.github/workflows/test.yml`'s comment, and the Commodore notes that say the VICE testprogs run in
   the slow tier (`dev/ai/commodore.md`, `dev/plans/commodore/`). Add an `internal` changeset.

Steps 1, 2 and 5 can land together; step 3 needs the measurement run first.

## 5. Decisions to confirm

- **D1 Where the 8 minutes are measured.** Proposed: locally on the author's machine
  (`npm run test:slow`). On GitHub the run is sharded and the VICE material is not fetched, so it is
  shorter there anyway.
- **D2 `npm run test:all`.** Proposed: unit, fast and smoke, **not** the archive, so it stays usable
  before a release. `test:archive` is the only way to run the archive.
- **D3 The VICE sample's size.** Proposed: at most 150 s. Larger buys more C64 coverage but takes the
  critical path from `journal-replay-determinism` (199 s).
- **D4 Headroom.** The proposal lands near 3.5 of 8 minutes. If a smaller target is wanted (say 5
  minutes on a slower laptop), the next candidates for the archive are the three files over 140 s
  in §2.

## 6. As built (2026-12-18)

- **The archive** (`E2E_ARCHIVED_TESTS`, project `e2e-archive`, `npm run test:archive`) holds
  `vice-testprogs.test.ts` and `harte-full.test.ts`. `test:all` does not run it (D2). A focused
  `npm test -- <paths>` leaves it out like the slow tier; name it with `--project e2e-archive`.
- **The budget check**: `npm run test:timings -- --slow` runs `e2e-slow` with a JSON report
  (`node_modules/.cache/klive-tests/timings-slow.json`), lists every file, flags any over 240 s
  (`--budget`) and exits 1 over 480 s of wall time (`--wall`). Checked both ways on the real report.
- **The VICE sample**: every VICE entry was timed once (1,048 tests, 2,188 s, all passing): VICII 163 s,
  CIA 486 s, SID 135 s, Lorenz 562 s, drive 822 s, of which the 1541 test suite's two disks were 260 s each.
  `smoke-testprogs.txt` takes the fastest passing entry of every testbench folder but
  `drive/1541-testsuite` and `VICII/spritegap` (81 entries), plus 25 Lorenz CPU and CIA tests across its
  instruction groups (ADC/SBC, undocumented opcodes, IRQ/NMI, BRK, the CPU port): **106 entries, 101 s
  alone, 130 s in the full tier's run** (D3: under 150 s). `vice-testprogs-smoke.test.ts` also checks
  that every entry is listed once and is in its folder's pass list.
- **The result**: `npm run test:slow` takes **3 min 8 s** (37 files, 2,349 tests passed, 3 skipped),
  from 38 min 16 s. Its slowest file is still `journal-replay-determinism.test.ts` (183 s). `test:fast`
  is unchanged (1,552 files).
- **The workflow**: "Slow tests" has a `tier` choice. `slow` runs the smoke set in 3 shards as before;
  `archive` is one job (3-hour limit) that fetches VICE's testprogs, so their full lists really run on
  GitHub. Harte's full set (~1 GB) is not fetched there and stays skipped. Not yet run on GitHub.
- **Records**: `AGENTS.md`, `build/e2e-tests.ts`, `dev/scripts/run-tests.cjs`, `test.yml`'s comment,
  `dev/ai/commodore.md`, the C64 core README and `harte-sample.test.ts`'s comment name the archive.
  Closed plans' history rows that say the VICE lists ran in the slow tier are left as they were.
