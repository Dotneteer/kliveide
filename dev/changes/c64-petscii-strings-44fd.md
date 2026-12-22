---
type: feature
---

**PETSCII text in the Klive 6502 assembler:** `petscii("...")` and `scrcode("...")` turn a string or a
character into the Commodore 64's PETSCII or screen codes, wherever an expression does:
`.defn petscii("hello\r")`, `cmp #petscii('q')`, `.defm scrcode("score")`. Letters convert as in ca65, and
plain strings stay ASCII.
