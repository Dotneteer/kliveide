---
type: fix
---

Palette editor: Undo and Redo changed the colors on the screen but did not write them to the `.pal` or
`.npl` file, so the file kept the undone change until the next edit. They now save the file as every
other change does. Redo could also bring back a change that was undone before a newer one was made; a
new change now drops the undone ones.
