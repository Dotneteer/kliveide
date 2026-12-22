---
type: fix
---

Assembler: a `.defm`, `.defn` or `.defc` whose expression could not be evaluated (an undefined symbol, an
unknown function) stopped the whole compilation with "Unexpected expression value" instead of reporting the
error on its line.
