---
type: fix
---

IDE: a folder closed with Close Folder was reopened at the next start when Klive then exited without a
normal quit (a crash, a force quit, a development run stopped from its terminal); the closed folder is
now forgotten as soon as it closes.
