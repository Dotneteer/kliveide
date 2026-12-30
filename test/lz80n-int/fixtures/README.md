# LZ80N fixtures

Klive's own test programs (`*.lz80n`, `lib/`) and what `lz80nc` 2.2.0 made of them. CI never runs `lz80nc`: the
tests replay these files (`lz80ncReplay.ts`). The `.nex.gz` files hold the compiler's runtime (MIT, see
`THIRD_PARTY_NOTICES.md`). In the recorded files `@SRC@` is the program's folder and `@OUT@` the build folder.

- `debug.lz80n` is recorded three times: `debug` (`-O0`, as Klive builds for debugging), `banked` (`-O0 --bank-all`)
  and `optimized`.
- `asm-2.1.0.stderr` is what 2.1.0 said about `asm.lz80n`: that version reports a line of the generated assembly.

To renew them after a compiler update: `LZ80NC=<path of lz80nc> node test/lz80n-int/fixtures/renew.cjs`. The debug
tests name lines of `debug.lz80n`, so add to its end rather than in the middle.
