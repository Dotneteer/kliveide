---
type: fix
---

ZX Spectrum Next: in some programs the NMI menu opened only once; after it was closed, the Multiface NMI button (`F9`) did nothing. The Multiface ROM's own code passes addresses that are DivMMC entry points in the 48K ROM, and Klive paged in the DivMMC there, which then refused every later NMI. As on the hardware, code running from the Multiface no longer triggers the DivMMC.
