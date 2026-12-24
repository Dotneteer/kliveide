# ZX80 and ZX81 programs for the tests

Copied from the current Klive IDE's `dev/research/zx81-tapes/` and `test/zx8081-hw/fixtures/`, whose
README pins each file to its source commit. Each is its author's own work under the MIT licence or the
Unlicense; keep `licenses/` with the files.

| File | What the tests use it for | Source | Licence |
|---|---|---|---|
| `hrg.p` | WRX hi-res graphics | AdrianPilko/zx81-z88dk-experiments | MIT |
| `dezog-sample.p` | A machine-code program that runs itself | maziac/zx81-sample-program | MIT |
| `BASE.p` | BASIC, with bytes after the program's end | sebastienboisvert/ZX81QuickLook | MIT |
| `Characters.P` | Every character; ends with a SAVE | sebastienboisvert/ZX81QuickLook | MIT |
| `minimal.p` | The smallest program | vegagak/ZXList | Unlicense |
| `byteForever.p` | A 1K program with code in the system variables | AdrianPilko/zx81-byte-forever | MIT |
| `chess.p` | "1K" chess, whose file ends past the 1K machine's RAM | Cronan/zx81-chess | MIT |
| `hi.o` | The ZX80's `10 PRINT "HI"` | Klive's own | |
