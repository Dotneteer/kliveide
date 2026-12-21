---
type: fix
---

Debugger: Step Over on a call, an `rst`, a `halt` or a block instruction behind an ignored `$DD` or `$FD`
prefix, such as `$DD $CD nn nn` (`call nn`) or `$DD $ED $B0` (`ldir`), went into the call or stopped inside
the instruction. It now runs all of it, as it does without the prefix.
