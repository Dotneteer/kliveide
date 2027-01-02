---
type: feature
highlight: "**ZX Spectrum Next:** its system software is no longer part of Klive. The first time you select a Next, Klive downloads it from SpecNext's official repository."
---

**The ZX Spectrum Next's system software is now a download from SpecNext:** System/Next with NextZXOS belongs to SpecNext Ltd, so Klive no longer includes its ROMs or an SD card. The first time you select a Next model, a dialog offers to download the release that model needs (54 to 77 MB) from SpecNext's official GitLab repository, with the progress and a folder you can change; **Use a Copy...** takes a release you downloaded yourself. You need to be online for this step only, and every Next user has to do it once, also after updating from an earlier version; your SD cards stay as they are. If you decline, Klive keeps the machine you were using, or starts a ZX Spectrum 48K and says so. **Machine › SD Card › System/Next Downloads** lists and deletes the downloaded releases, `klive run` and `klive test` use them too (`--next-distro <folder>` names another folder), and the About dialog names the owners and the license. The annotations of the FPGA's anti-brick boot ROM are gone with that ROM.
