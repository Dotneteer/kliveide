---
type: feature
issues: [1769]
---

**Sinclair BASIC listings**: write ZX Spectrum BASIC as a numbered text file (`.sbas`, the zmakebas format plus `#!` directives) and the Spectrum ROM itself checks every line as you type. Run puts the program into the 48K, 128K/+2 or +2A/+3 and types RUN; Inject leaves it at the editor; Export writes a tape (`.tap`, `.tzx`) or a disk that boots it (`.dsk`, `.trd`, `.mdr`). The BASIC Listing view's new **Save as Sinclair BASIC listing** button (and the `expbas` command) saves the program in the machine's memory as a listing that builds back into the same bytes. New `sinclair-basic` project templates, and `klive build` / `klive run` on the command line.
