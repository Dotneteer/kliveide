---
type: fix
issues: [1146]
---

Linux: on Ubuntu 23.10 and later (and distributions built on them, such as Linux Mint 22) the
AppImage stopped at once with "The SUID sandbox helper binary was found, but is not configured
correctly" unless it was started with `--no-sandbox`. Klive now starts without the sandbox on
those systems by itself.
