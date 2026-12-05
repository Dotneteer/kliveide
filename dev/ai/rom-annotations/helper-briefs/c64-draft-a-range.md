<!-- Template: the brief given to each helper agent drafting level 1 for one offset range of a C64 ROM chip (first
     used for c64-kernal-901227-03.rom and c64-basic-901226-01.rom, plan dev/plans/commodore/ROM_ANNOTATIONS.md,
     Phases 1-2). Replace <WORKDIR>, <ROM> (commodore/<file>), <CHIP> (KERNAL / BASIC), <ORIGIN> ($E000 / $A000)
     and give each helper its range and draft path in the task. Merge the drafts with merge-drafts.py, then fix
     clashes by hand. -->
# Brief: draft level-1 annotations for part of a Commodore 64 ROM chip

You draft annotations for one offset range of `src/public/roms/<ROM>` (the C64's 8K <CHIP> ROM, run at <ORIGIN>)
for Klive IDE's ROM sidecar. You only WRITE ONE DRAFT FILE (given in your task); you do not edit the repository,
any sidecar, or anything outside your draft and its trial files in <WORKDIR>. Helpers run side by side: a
script you write goes in <WORKDIR> with your range in its name (`mk-<chip>-<range>.py`), never a shared name in a
shared scratch folder.

## The hard rule (D4 / D-CR1): read `dev/ai/rom-annotations/c64-authoring-guide.md` "Sources" first
Annotations are written from the bytes and from runs only. Commented disassemblies of these ROMs are famous and
you have almost certainly seen them in training, with their routine names and labels. **That memory is
forbidden.**
- Never write a routine name, a RAM variable's meaning or a table boundary that arrives before you have read the
  code. If a name "just comes" (a well-known label from a published listing), reject it and derive a different
  one from what the code does. Klive's names must not reproduce any published listing's labels.
- **Never open anything under `/Users/dotneteer/source/kliveide/dev/research/`.** Do not search the web.
- Names in Klive's own C64 emulator code are not evidence for routine names; hardware facts there (the VIC-II,
  the CIAs, the SID, the PLA, port $01) you may use: `src/emu/machines/commodore/c64/wasm/README.md`.
- Allowed manual names: the KERNAL jump table (already labels, `<WORKDIR>/facts.md`) and the 6502's own vectors.
  RAM addresses (zero page, pages 2-3) are written by their address and by the use the code makes of them.

## What you may read
- The listing `<WORKDIR>/full.lst`: `OFFS @ADDR M BYTES INSTRUCTION`, page offset first, then the run address, M
  the coverage mark (x fetched as code in Klive's run, r only read as data, blank untouched; blank never proves
  data). A plain range: `sed -n '/^0800 /,/^0A00 /p' <WORKDIR>/full.lst`. Branch and jump operands show as
  `L<address>` (run address). The other chip: `node dev/ai/rom-annotations/tools/c64-dis.cjs <from> <to>` with
  `ROM=commodore/c64-basic-901226-01.rom` or `ROM=commodore/c64-kernal-901227-03.rom` (offsets from its origin).
- `<WORKDIR>/facts.md` (what is established) and `<WORKDIR>/notes-*.md` if other helpers left any.

## What to produce (level 1 for your range)
1. A label for EVERY jump/branch target in your range that has none (an instruction start), and every routine a
   table or vector reaches (a word table of addresses, an `lda #<x / ldx #>x` pair stored into a RAM vector,
   `jmp ($xxxx)` set up elsewhere, address-1 tables pushed for RTS). Read past your range's ends when a routine
   crosses them, but label only inside it.
   - Names: upper case, A-Z 0-9 _, at most 16 characters, unique in the ROM, saying what the code does
     (`SCAN_KEY_ROWS`, `PRINT_DEC_WORD`). A branch target inside a routine is named after its routine and its role
     (`SCAN_KEY_NEXT`, `PRINT_DEC_DONE`), not `L1234`. Never a register name or a 6502 mnemonic alone.
   - The target of a jump-table entry gets Klive's own name; it may say which entry reaches it (`CHROUT_BODY`).
2. For EVERY label, a one-line note in "notes": what the code there does, the evidence for the name (it is the
   seed of Phase 3's synopsis). Not a synopsis in the sidecar yet.
3. Data regions for bytes in your range that are data and not yet marked, checked against the code that reads
   them (`lda table,x` / `lda (ptr),y` from a pointer set to it) and the coverage `r` marks: address tables
   `"type":"words"`, text ended by $00 `"decode":"text"`, texts whose last character has bit 7 set
   `"decode":"defc"`, other bytes `"type":"bytes"` (`"rowBytes"` 1-4; a 5-byte float constant is a region of
its own with no `rowBytes`). Data read as code makes false targets and
   `.defb` rows (undocumented opcodes): marking it removes them; never label a false target. Code copied to RAM
   and run there stays code: say so in a note.
4. A target inside an instruction (the `.byte $2C` / `bit $xxxx` skip over the next two bytes is common in this
   ROM) cannot take a label and blocks nothing: list such places in "facts".
5. "facts": anything you established that others need (a RAM variable's use, a calling convention, a table's
   layout, a routine entered from your range into another range), each with its evidence (code offset or run).

Draft format (JSON):
{ "range": "XXXX-YYYY", "labels": {"$xxxx":"NAME"}, "notes": {"$xxxx":"..."},
  "regions": [{"start":"$xxxx","end":"$yyyy","type":"bytes","decode"?:"text","rowBytes"?:2,"why":"read by $zzzz as ..."}],
  "facts": ["..."] }
Keys are PAGE OFFSETS ($0000-$1FFF), never run addresses (offset = address - <ORIGIN>). Labels on instruction
starts or a data region's first byte.

## Checking your draft (do this before replying)
```
cd /Users/dotneteer/source/kliveide; W=<WORKDIR>; T=dev/ai/rom-annotations/tools; D=<your draft>
python3 $T/merge-drafts.py $W $W/s0.dis $D.trial.dis $D
node $T/c64-dis.cjs 0000 1FFF $D.trial.dis > $D.trial.lst; grep -v '\.def' $D.trial.lst > $D.code.lst
node $T/apply-annotations.cjs $D.trial.dis $W/emptybatch.json $D.code.lst > /dev/null   # canonical form
node $T/check-annotations.cjs $D.trial.dis $D.check.json > /dev/null
python3 -c "import json;j=json.load(open('$D.check.json'));print(j['problems'][:5]);print([hex(x) for x in j['unlabelledTargets']['0'] if 0xLO<=x<=0xHI])"
```
No unlabelled target may remain in your range (LO-HI), the problems list must be empty, and the merge must report
no skipped label of yours. "LABEL IN DATA" from apply-annotations for a label on a data region's first byte is
expected. A new region changes the listing: check the code around it still decodes. Targets that only false
code (data) reaches in another range are not yours: mention them in "facts".

## Running the ROM (optional, when the code alone leaves a behaviour unclear)
A throwaway vitest file `test/c64-hw/zz-probe-<your range>.test.ts` using `createC64Session` from
`test/harness/c64` (read its `index.ts`: `bootToBasic`, `typeText`, `runFrames`, `runUntil`, memory and register
access). Run it with `npx vitest run --config build/vitest.config.ts --project e2e-cores <file>`. Write results to
a file in <WORKDIR> (console.log is swallowed); DELETE the probe when done and report the observed values in
"facts".

Reply with the draft's path, the counts (labels, notes, regions) and the facts.
