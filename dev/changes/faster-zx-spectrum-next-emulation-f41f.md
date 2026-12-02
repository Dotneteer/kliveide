---
type: feature
---

**Faster ZX Spectrum Next emulation:** a Next frame takes about a third less time at 28 MHz (the
NextZXOS menu went from 7.8 ms to 5.2 ms), and much less when a program runs the copper on every
line or uses Layer 2, the tilemap or sprites. The picture, the sound and the timing are unchanged.
On every machine, the scanline effect no longer rebuilds its overlay on every frame, which cost up
to 11 ms a frame in a large window.
