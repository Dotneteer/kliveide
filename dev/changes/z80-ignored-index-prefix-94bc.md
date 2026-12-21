---
type: fix
---

Z80 machines: a `$DD` or `$FD` prefix before an `$ED` instruction ran the `$ED` as a `nop` and the
byte after it as an instruction of its own, so `$DD $ED $44` ran `ld b,h` instead of `neg`. The prefix is
now ignored, as on a real Z80: the `$ED` instruction runs with HL, and the prefix only costs 4 T-states. The
disassembler follows: it listed `$DD $ED $44` as an empty line and `ld b,h`, and `$DD $FD $23` as an
empty line and `inc hl`; they now read `neg`, and `nop` and `inc iy`.
