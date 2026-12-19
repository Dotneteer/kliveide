---
type: fix
---

IDE: Klive could reopen the same project at every start, whatever was open at the end of the last
session. When the saved settings named a machine without its model (seen with the Commodore 64), the
machine failed to start and the rest of the startup was skipped, so the session was never saved again.
The machine now starts on its own default model, a machine that cannot start falls back to the ZX
Spectrum 48K, and a closed folder is forgotten as soon as it closes, even if Klive does not quit
normally.
