---
type: feature
---

**Extra data in `.nex` files:** `.savenex append "data/day.bin"` puts a file's bytes after the last
bank of the `.nex` file, for levels, music or packed pictures. With `.savenex filehandle "open"`, the
program reads them from the handle it gets in C; the assembler warns (Z0353) when the handle is closed.
The export summary names the size of the data. The NEX viewer shows the offset and size of the extra
data in any `.nex` file, and opens it as a memory dump.
