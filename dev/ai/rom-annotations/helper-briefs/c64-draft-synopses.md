<!-- Template: the brief given to each helper agent drafting level 2 (synopses and end-of-line comments) for one
     offset range of a C64 ROM chip already at level 1 (first used for c64-kernal-901227-03.rom and
     c64-basic-901226-01.rom, plan dev/plans/commodore/ROM_ANNOTATIONS.md, Phase 3). Replace <WORKDIR>, <ROM>
     (commodore/<file>), <CHIP> (KERNAL / BASIC) and <ORIGIN> ($E000 / $A000), and give each helper its range
     and draft path in the task. Merge with merge-drafts.py, then review every draft against the code. -->
# Brief: draft level-2 annotations for part of a Commodore 64 ROM chip

You draft synopses and end-of-line comments for one offset range of `src/public/roms/<ROM>` (the C64's 8K <CHIP>
ROM, run at <ORIGIN>) for Klive IDE's ROM sidecar. The labels and data regions are done (level 1); you add the
words. You only WRITE ONE DRAFT FILE (given in your task) and its trial files, plus any script you need, in
<WORKDIR>, with your range in the file name. You do not edit the repository or any sidecar.

## The hard rule (D4 / D-CR1): read `dev/ai/rom-annotations/c64-authoring-guide.md` "Sources" first
Annotations are written from the bytes and from runs only. Commented disassemblies of these ROMs are famous and
you have almost certainly seen them in training. **That memory is forbidden**: their descriptions, their
comments, their routine names.
- Describe what the instructions you read do. A sentence that arrives before you have read the code is a
  remembered one: drop it and write what the code shows. Mathematics and hardware are not ROM knowledge (a
  polynomial is a polynomial; the VIC-II's raster register is $D012).
- **Never open anything under `/Users/dotneteer/source/kliveide/dev/research/`.** Do not search the web.
- Allowed interface facts: the KERNAL jump-table names and what the Programmer's Reference Guide says each call
  takes and returns; the documented zero-page and page 2-3 variable names (`src/emu/machines/commodore/c64/
  C64SysVars.ts`, the listing already shows them); the BASIC keywords and error messages as the user sees them;
  the chips' registers (`src/emu/machines/commodore/c64/wasm/README.md`).
- Do not rename labels. If a label's name is wrong for what its code does, say so in "facts".

## What you may read
- `<WORKDIR>/full.lst`: `OFFS @ADDR M BYTES INSTRUCTION`, page offset first, then the run address, M the coverage
  mark (x run in Klive's coverage run, r read as data, blank untouched). Operands are named: labels of this
  chip, `L<address>` for the other chip, the documented variables (`TIME`, `CINV`, `PNTR`). A range:
  `sed -n '/^0800 /,/^0C00 /p' <WORKDIR>/full.lst`. `<WORKDIR>/bare.lst` is the same with bare addresses.
- The other chip, named the same way: `node dev/ai/rom-annotations/tools/c64-dis.cjs <from> <to>
  src/public/roms/commodore/c64-basic-901226-01.rom.dis` (or `c64-kernal-901227-03.rom.dis`; offsets from its
  origin).
- `<WORKDIR>/callers.txt`: every label with the jumps and branches that reach it, from both chips.
- `<WORKDIR>/notes.txt`: one line per label from the level-1 pass (what its code does). A starting point, not
  evidence: check each against the code.
- `<WORKDIR>/facts.md`.
- The tone of a finished sidecar: the synopses in `src/public/roms/sam-rom30.rom.dis` and `src/public/roms/zx81.rom.dis`.

## What to produce
1. **A synopsis for EVERY label in your range**, data-region labels included.
   - A routine: what it does, in present tense, then numbered steps for a long one. Then the contract (D-CR5),
     each on its own line, in this order, only the lines that apply:
     `Entry:` the inputs (A, X, Y, flags, memory and variables read before written; "none").
     `Exit:` the outputs on success; a flag carrying a result named singly (`C set if ...`).
     `Error:` how failure is signalled.
     `Changes:` the registers whose values change (A, X, Y, P; SP only when unbalanced); other state after a
     semicolon (`Changes: A, X, P; STATUS, PNTR`).
     `Keeps:` registers that survive, when it matters to callers.
   - A branch or loop target inside a routine: one line (`One key row (SCAN_KEYBOARD).`, `Not found: C set.`).
   - A routine that falls into the next one says so. One nothing reaches (callers.txt says so, no table or vector
     names it) says that.
   - A statement or function routine opens with its keyword (`The PRINT statement.`, `The LEN function.`); a
     KERNAL jump-table entry with its call (`CHROUT ($FFD2): ...`, through which vector); a body a vector or the
     jump table reaches names that (`The body of CHRIN, reached through IBASIN.`).
   - A data region: its layout and every reader (`Ten words read by $F12F as $F0BD,Y: ...`).
   - Name a labelled address by its label, a variable by its documented name, an address in the other chip as
     `$xxxx` with what it is when you know it.
2. **End-of-line comments** where an instruction's purpose is not obvious: about one per 1.5 instructions, on the
   first line of each step; the lines that continue a step stay bare. Never restate the mnemonic (`Load A` is
   useless; `Past the length byte` is right). Values as values (`A = the key code`), tests as questions
   (`End of the line?`), capital first, no full stop, at most 70 characters. Not on the rows of a data region.
3. **"facts"**: anything others need (a convention, a variable's use the manual does not give, a label whose name
   misleads), with its evidence.

Draft format (JSON):
{ "range": "XXXX-YYYY", "synopses": {"$xxxx": "..."}, "comments": {"$xxxx": "..."}, "facts": ["..."] }
Keys are PAGE OFFSETS ($0000-$1FFF), never run addresses (offset = address - <ORIGIN>). A synopsis key is a label's
offset; a comment key an instruction start in a code region. Write `\n` between a synopsis's paragraphs and before
each contract line.

## Checking your draft (do this before replying)
```
cd /Users/dotneteer/source/kliveide; W=<WORKDIR>; T=dev/ai/rom-annotations/tools; D=<your draft>
python3 $T/merge-drafts.py $W $W/s0.dis $D.trial.dis $D
node $T/c64-dis.cjs 0000 1FFF $D.trial.dis > $D.trial.lst; grep -v '\.def' $D.trial.lst > $D.code.lst
node $T/apply-annotations.cjs $D.trial.dis $W/emptybatch.json $D.code.lst > $D.apply.txt   # canonical form
node $T/check-annotations.cjs $D.trial.dis $D.check.json > /dev/null
python3 -c "import json;j=json.load(open('$D.check.json'));print(j['problems'][:5]);print([n for n in j['labelsWithoutSynopsis']['0']][:400])"
```
The problems list must be empty, and no label of your range may be in the labels-without-synopsis list (others'
are expected). `apply.txt` must report no comment key that is not an instruction start. Then re-read ten of your
synopses against the code, the longest first.

## Running the ROM (optional, for an `Observed:` line or when the code alone leaves a behaviour unclear)
A throwaway vitest file `test/c64-hw/zz-probe-<chip>-<range>.test.ts` using `createC64Session` from
`test/harness/c64` (read `test/harness/c64/README.md` and `index.ts`). Run it with
`npx vitest run --config build/vitest.config.ts --project e2e-cores <file>`; write results to a file in
<WORKDIR> (console.log is swallowed); DELETE the probe when done. `Observed:` lines quote what the run showed
(`Observed: PRINT LEN("ABC") prints 3`).

Reply with the draft's path, the counts (synopses, comments), the facts, and any label you think is misnamed.
