---
type: fix
issues: [1769]
---

Exporting with `expc` and no `-f` option always wrote a tape, so `expc invaders.mdr` saved a tape under a `.mdr` name that the Microdrive slot refused; the file name's extension now picks the format (`.mdr`, `.dsk` and `.trd` for compiled code, and also `.tzx` for a Sinclair BASIC listing).
