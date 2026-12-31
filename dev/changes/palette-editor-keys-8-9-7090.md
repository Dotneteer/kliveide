---
type: fix
---

Palette editor: the keys `8` and `9` did nothing, although the editor's help lists them. `8` now limits the Blue scale to the four levels an 8-bit color can have, as NextReg `$41` stores them, and `9` returns to all eight.
