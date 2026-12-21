---
type: feature
issues: [1805]
---

**Files changed by other programs reload by themselves:** when another editor or tool changes a file
of the open folder, Klive shows the new contents in every tab and floating window, and reopening a
closed file no longer brings back its old text. Breakpoints below the change move with their lines,
and Undo returns to the previous text. **Refresh** on the Explorer's root folder does the same on
demand.
