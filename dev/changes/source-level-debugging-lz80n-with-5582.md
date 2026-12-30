---
type: feature
---

**Source-level debugging for LZ80N.** With LZ80N 2.2.0 or later, you can set breakpoints in `.lz80n` files and step through your program statement by statement, in included files, `asm` blocks, banked functions and interrupt handlers too. The Call Stack and Variables panels show functions, records, arrays (`far` ones included) and the values of every call of a recursive function, and watches take LZ80N expressions such as `balls[i].pos.x`. Errors in `asm` blocks now lead to your source line.
