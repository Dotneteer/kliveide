---
type: fix
---

NEX viewer: a program that starts at `$8000` with the default entry bank, as a plain `.model next`
program does, was reported as broken because the file did not contain bank 0. The viewer now reports
a missing entry bank only when the program starts in it.
