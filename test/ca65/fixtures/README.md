# ca65/ld65 fixtures

cc65 2.19's own output for Klive's ca65 integration (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18).
Each folder has a `main.s` (and `raw.cfg` when it links with its own configuration; a `vic20-` folder is built for the VIC-20 with
`vic20.cfg`, the configuration Klive writes for that RAM, which `VIC20_CFG_UPDATE=1 npm test -- test/ca65/ca65-target.test.ts` updates); `npm run ca65:fixtures`
(`dev/scripts/ca65-fixtures.cjs`) assembles and links it as Klive's build does and writes beside it:

- `main.bin`, `main.dbg`, `main.lbl`: a build that links (the binary, ld65's `--dbgfile`, its `-Ln` VICE labels);
- `messages.txt`: what the failing step printed, after a `step: ca65|ld65` line.

Never edit the generated files: change `main.s` and regenerate (it needs an installed cc65; `CC65_BIN` names its
folder). The script sets the `.dbg` file's `mtime` values to 0 and its library path to the file name, so a rerun
changes only what cc65 changed.
