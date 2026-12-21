---
type: fix
---

Debugger: Step Over on a block instruction behind an ignored `$DD` or `$FD` prefix, such as
`$DD $ED $B0` (`ldir`), stopped inside the instruction. It now runs the whole block, as it does without the
prefix.
