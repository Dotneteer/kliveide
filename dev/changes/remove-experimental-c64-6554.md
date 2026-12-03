---
type: breaking
---

**A new, experimental Commodore 64 replaces the old one.** The PAL C64 is rebuilt on a cycle-accurate
core: the 6510, the VIC-II, both CIAs and the SID, and a 1541 drive that runs its own DOS on D64 and
G64 disks (P64 and NIB read only), under Machine › Disks. It is listed in Machine › Machine type and the
Select Machine dialog, marked "(experimental)": it has no projects, Run or Debug yet. Klive ships its
ROMs. The old C64's 6510 and VIC panels, the `.6510.asm` file type and its assembler are gone, and a
project made for the old machine no longer opens on a machine.
