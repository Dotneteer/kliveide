---
type: fix
---

ZX Spectrum 128K and +2A/+3/+2E/+3E: saving a program to tape did not work. A `SAVE` from the 128K,
or from 48 BASIC on the others, made a tape file with the header only, and one from +3 BASIC made no
file. All of them now make a tape file that has the header and the data.
