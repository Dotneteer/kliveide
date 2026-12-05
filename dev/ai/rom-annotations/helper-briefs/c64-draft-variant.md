<!-- Template: the brief given to the helper agent completing one C64 KERNAL variant that inherits
     901227-03's sidecar (plan dev/plans/commodore/ROM_ANNOTATIONS.md, Phase 4; first used for 901227-01, -02,
     the SX-64's 251104-04 and the C64GS's 390852-01). Replace <WORKDIR> (.local/rom-annotations/p4/<file>) and
     <ROM> (commodore/<file>.rom). The helper writes one draft; the lead merges and reviews it. -->
# Brief: complete the annotations of a C64 KERNAL variant

`src/public/roms/<ROM>` is a C64 KERNAL (8K, run at $E000) that differs from 901227-03 in a few places. Its
sidecar `inherits` 901227-03's (`src/public/roms/commodore/c64-kernal-901227-03.rom.dis`, level 2): each base
label, with its synopsis and the comments of its span, applies wherever every byte of the span is unchanged, and
is dropped where one byte differs. Your job is to give back what was dropped, correctly for this ROM's bytes,
and to describe what is new. You only WRITE ONE DRAFT FILE (given in your task) and its trial files, plus any
script, in <WORKDIR>. You do not edit the repository or any sidecar.

## The hard rule (D4 / D-CR1): read `dev/ai/rom-annotations/c64-authoring-guide.md` "Sources" first
Annotations come from the bytes and from runs only; remembered commented disassemblies of any C64 KERNAL
(and remembered lists of what changed between KERNAL versions) are forbidden. A sentence or name that arrives
before you have read the code is a remembered one. Never open anything under
`/Users/dotneteer/source/kliveide/dev/research/`; do not search the web. Allowed: the KERNAL jump-table names,
the documented variables (`src/emu/machines/commodore/c64/C64SysVars.ts`), the chips' registers.

## What you have in <WORKDIR>
- `review.md`: every dropped base span, with the base synopsis, the base and variant rows side by side (`!`
  marks a changed row), and the base comments not carried because their row changed.
- `carry.json`: a starting draft: every dropped label with its base name and synopsis, and the base comments of
  the unchanged rows. It is a start, not a result: a synopsis that is wrong for this ROM must be rewritten.
- `variant.lst`: this ROM listed with the regions its sidecar has now (copied from 901227-03), no labels, bare
  addresses. `s0.dis`: the variant sidecar as it is (regions only, plus `inherits`).
- The base, with names: `node dev/ai/rom-annotations/tools/c64-dis.cjs <from> <to>
  src/public/roms/commodore/c64-kernal-901227-03.rom.dis`; the base's synopses are in that file.

## What to produce (a draft that brings the variant to level 2)
1. For every dropped span: the label (keep the base name when the routine still does the same job, a new name
   from the code when it does something else), a synopsis true for THIS ROM's bytes (the base's when nothing
   it says changed; otherwise rewritten, saying what differs from 901227-03 when that helps the reader), and
   comments on the changed rows (house style: first line of a step, at most 70 characters, no full stop, values
   as values, tests as questions).
2. New targets: any jump or branch target of the changed code that has no label gets one, with a synopsis.
3. Regions: where the variant's bytes in a code region are data or filler (a run of `$AA`, `.defb` rows,
   bytes nothing reaches), add a region (`"type":"bytes"`, `"decode":"fill"` for a fill byte repeated); where a
   base data region holds code in this ROM, say so in "remove_regions" with its start offset; the lead removes it.
4. "derived": keep the list from carry.json (entries copied unchanged from the base); drop a key from it when
   you change that entry.
5. "facts": what changed from 901227-03 and what it does, each with its offsets.

Draft format (JSON; keys are PAGE OFFSETS $0000-$1FFF):
{ "labels": {"$xxxx":"NAME"}, "synopses": {"$xxxx":"..."}, "comments": {"$xxxx":"..."},
  "regions": [{"start":"$xxxx","end":"$yyyy","type":"bytes","decode"?:"fill","why":"..."}],
  "remove_regions": ["$xxxx"], "derived": ["$xxxx:line", ...], "facts": ["..."] }

## Checking your draft (do this before replying)
```
cd /Users/dotneteer/source/kliveide; W=<WORKDIR>; T=dev/ai/rom-annotations/tools; D=<your draft>; F=<ROM file name>.dis
mkdir -p $W/trial/RomAnnotations/commodore; O=$W/trial/RomAnnotations/commodore/$F
python3 $T/merge-drafts.py $W $W/s0.dis $O $D
npm run -s rom:annotations -- level $PWD/$O
```
The level line must say level 2 with 0 unlabelled targets and 0 labels without a synopsis and 0 misplaced labels
(a "remove_regions" entry you need is applied by the lead: say so if the level depends on it). A label must sit
on an instruction start of the variant's listing.

Reply with the draft's path, the counts (labels, synopses, comments, regions), what changed from 901227-03, and
anything the lead must do by hand.
