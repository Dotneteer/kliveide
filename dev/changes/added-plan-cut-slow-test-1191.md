---
type: internal
---

The slow test tier is now an 8-minute smoke set: `npm run test:slow` takes about 3 minutes instead of 38. The full VICE testprogs and Harte's full 6502 set moved to a new archive run by `npm run test:archive` (and the "Slow tests" workflow's `archive` choice); a 106-entry VICE sample stays in the slow tier, and `npm run test:timings -- --slow` fails when the tier goes over its budget (dev/plans/SLOW_TESTS_SMOKE_SET_PLAN.md).
