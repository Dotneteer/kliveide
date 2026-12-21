---
type: internal
---

The next-sd publish test runs `next-sd-publish.cjs` in a throwaway git repository (`KLIVE_NEXT_SD_REPO`), so a unit-test run no longer adds fixture commits to the developer's `.git/shallow`, and concurrent runs in two worktrees no longer collide on its lock.
