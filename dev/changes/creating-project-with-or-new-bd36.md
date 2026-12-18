---
type: fix
issues: [1744]
---

Creating a project with `newp` (or the New Project dialog) for a machine or template that has no project template failed with a raw "ENOENT ... lstat" error and left an empty project folder behind; it now says which machines or templates exist and writes nothing.
