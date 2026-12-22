---
type: fix
---

ZX Spectrum +2A/+3/+2E/+3E: saving a program to tape did not work. A `SAVE` from +3 BASIC made no
tape file, and one from 48 BASIC made a file with the header only. Both now make a tape file that
has the header and the data.
