---
type: breaking
highlight: "**The Commodore 64**: nine models on a cycle-accurate core, with projects, Run, Debug and a 6502 assembler."
---

**The Commodore 64 replaces the old one.** Klive runs the C64 on a new cycle-accurate core: the 6510,
the VIC-II, both CIAs, the SID with its analog filter, and drive 8, a 1541 that runs its own DOS on D64
and G64 disks. Nine models: the PAL and NTSC C64, the 1982 PAL and NTSC machines, the C64C PAL and NTSC,
the SX-64, the C64 Games System and the Drean. Insert disks, `.tap` tapes and `.crt` cartridges, open
`.prg`, `.p00` and `.t64` programs, and plug joysticks, paddles or the 1351 mouse into the control
ports. Create a Commodore 64 project, write it for the new Klive 6502 assembler (`.k6502.asm`) or ca65,
then Run, Debug, or export it as a `.prg`, `.d64`, `.tap` or `.crt` file. The debugger steps the C64
and drive 8's own 6502, and the VIC-II, CIA, SID and 1541 Drive panels show the chips. Klive ships the
ROMs. The old C64's 6510 and VIC panels, the `.6510.asm` file type and its assembler are gone, and a
project made for the old machine no longer opens on a machine.
