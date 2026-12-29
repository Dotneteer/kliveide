---
type: internal
---

The parts the Commodore machines will share are out of the C64: drive 8's block of the core (`drive8-host.h` and its three companions, under the machine's export prefix), the machine host's base class (`CbmMachineBase`), and the drive panel, media cards and drive address space under neutral names. The C64 behaves as before, and its saved state files still load.
