---
type: fix
---

The assembler's error for an unknown `.model` name (Z0303) listed only some of the Z80 models, and the 6502 assembler showed the Z80's list instead of its own. It now names the model that was written and lists every model the assembler accepts.
