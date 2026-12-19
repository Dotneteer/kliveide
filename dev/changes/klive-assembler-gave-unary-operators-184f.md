---
type: fix
---

The Klive assembler gave the unary operators the lowest precedence instead of the highest, so `-X-1` assembled as `-(X-1)` and `~Mask&$FF` as `~(Mask&$FF)`; unary `+`, `-`, `~` and `!` now bind tighter than every binary operator, as the Expressions reference says. The 6502 byte selectors `<` and `>` still take the whole expression that follows.
