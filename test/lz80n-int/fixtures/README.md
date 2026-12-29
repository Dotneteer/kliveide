# LZ80N fixtures

Klive's own test programs (`*.lz80n`) and what `lz80nc` 2.1.0 made of them. CI never runs `lz80nc`: the tests
replay these files (`lz80ncReplay.ts`). `hello.nex.gz` holds the compiler's runtime (MIT, see
`THIRD_PARTY_NOTICES.md`). In the `.stderr` files `@SRC@` is the program's folder and `@OUT@` the build folder.

To renew them after a compiler update, run `lz80nc <file> -o <folder>/<name>.nex` for each program.
