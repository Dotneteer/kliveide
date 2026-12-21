---
type: fix
---

Debugger: on the ZX Spectrum 48K, 128K, +2A/+3 and the Timex machines, Step Into and Step Over stopped after each
prefix byte (`$CB`, `$DD`, `$ED`, `$FD`), so an instruction such as `ld (ix+5),a` took two presses and showed a
half-read instruction in between. A step now runs the whole instruction. A memory or port breakpoint also names
the instruction's first byte.
