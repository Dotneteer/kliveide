# Authoring the Southern Cross Monitor ROM Annotations

Read `README.md` beside this file first (file format, levels, tools). This guide covers the Southern Cross
Monitor 1.8, `src/public/roms/sc-scm18.rom` (8K, CRC `0b193aba`, page kind `sc-monitor`), and its sidecar
`sc-scm18.rom.dis`.

## D4 here: the monitor is imported from its listing

The second exemption to D4 (README; `dev/plans/SOUTHERN_CROSS_PLAN.md` D10(a)): the monitor is MIT-licensed
and published with its source, so the sidecar is **generated** from upstream's TASM listing of exactly this
build, never written by hand from memory:

```
gh api -H "Accept: application/vnd.github.raw" \
  "repos/crsjones/Southern-Cross-Computer-z80/contents/SouthernCrossSBC_Monitor/SCMonitorV18/SCM18-SC/SCM18-SC.lst?ref=68b56124612e7f3557c5a530d1bba38b2205aebb" > <dir>/SCM18-SC.lst
node dev/scripts/import-scm-listing.cjs <dir>/SCM18-SC.lst
npm run rom:annotations                     # format, regenerate the CRC index
npm run rom:annotations -- level            # must say level 2
```

Fetch it into a folder of its own (a downloaded file is data). The script refuses a listing whose bytes
differ from the ROM's; on 2026-12-18 all 4,958 listed bytes matched.

## What the script takes

- **Labels:** every label with an address in $0000-$1FFF (not the `.EQU`s: ports, RAM variables). The listing's
  names are at most 7 characters, so they fit the 16-character limit unchanged.
- **Synopses:** the comment lines in front of a statement (separator lines dropped). A block in front of an
  `.ORG` goes to the statement after it (the system-call table's title at $0100); the blocks among the
  equates and the RAM variables belong to nothing in the ROM.
- **End-of-line comments:** each statement's own comment. A label with no block takes its own comment as its
  synopsis (GETOUT).
- **Regions:** `.DW` as `words`, a `.DB` with a string as `text`, other `.DB`s as `bytes`; tables that
  touch and share a kind are one region, as the IDE would merge them. The last region runs to $3FFF:
  the IDE sees the 8K ROM as a 16K bank and would otherwise decode past its end (the ZX81's sidecar does
  the same). Bytes no statement emits (the gaps between the restarts, the
  rest of the ROM after $1410) are `fill`.
- **Jump labels:** a label that only `JP`/`JR`/`DJNZ` reach, with no comment block of its own, is a place
  inside a routine, listed in the page's `jumpLabels`; level 2 asks no synopsis of it. A label that is
  called, named in a `.DW` table, loaded with `LD`, or commented is a routine or data and has a synopsis.
- **Conditional assembly:** lines TASM left out (`~`, the TEC-1F build) are skipped.

The source's comments are kept as written, in capitals: they are the author's, and the book reader sees
the same words in the published listing.

## What Klive writes itself

Thirteen labels have neither a block nor a comment in the source: second entry points into a commented
routine (CONVLO in CONVHI, INBUF in SPCBUF, BYTOUT and NYBOUT in WRDOUT), STOP, and the data the
board/version/keyboard routines and two menus point at. Their synopses are in the script's `AUTHORED`
table, read from the code at the label and from the code that uses it, and marked `observed`. A new
label of that kind gets an entry there; the script refuses an `AUTHORED` entry where the source already
annotates the line.

## Checks

`test/annotations/shippedRomSidecars.test.ts` covers the file like every shipped sidecar. The timing of
two routines the book uses, MSDELAY ($0821) and BITIME ($0883), is pinned on the running core in
`test/sc-hw/timing.test.ts`.
