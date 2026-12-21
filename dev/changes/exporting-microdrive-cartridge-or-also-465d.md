---
type: fix
issues: [1769]
---

Exporting to a Microdrive cartridge (`expc game.mdr` or `-f mdr`) also worked on machines that cannot have an Interface 1, such as the +2A/+3, which wrote a cartridge the machine could not use; Klive now refuses it there and names the machine, `klive build --out` does the same for a Sinclair BASIC listing, and the Export dialog no longer offers the format on the Pentagon.
