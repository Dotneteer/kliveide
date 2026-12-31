---
type: fix
---

Some `.savenex` settings made `.nex` files that NextZXOS loaded wrongly: the picture was garbled and the program damaged. A "hires-color" loading screen now loads correctly. A palette goes into the file only with a "layer2" or "lores" screen, the only ones the loader reads a palette for, and `.savenex copper` is left out, as the loader does not read Copper code; the assembler now warns about both (Z0355, Z0354).
