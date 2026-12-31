# Jupiter Ace: its Forth, and tools for it

What Ace Forth is, what tools exist, and what Klive could offer. Source names (MAN, ARC, NOC, RC, TPL ...) are those of
`README.md` §2. Proposals are marked as such; none is decided.

## 1. What is special about Ace Forth

- **No screens or source files.** The Ace keeps only the compiled dictionary and *decompiles* it for `LIST` and `EDIT`.
  Tape holds compiled words (MAN, "Quick guide for Forth enthusiasts"). Comments in `( )` survive and
  layout does not. `[ ... ]` calculations are lost: only their result is listed (MAN ch. 23).
- **It is based on Forth-79, with differences** (same guide). `DEFINER ... DOES>` replaces `CREATE ... DOES>` inside a
  definition, and `COMPILER ... RUNS>` makes compiling words. It has floating point and `REDEFINE`, and lacks `'`, `+!`,
  `CMOVE`, `COUNT`, `DEPTH`, `FILL`, `KEY`, `NOT`, `[COMPILE]` and others.
- **142 words in ROM** (MAN ch. 25). Names are stored in capitals.
- **Errors are numbers**, 1 to 14 (MAN App. B): 1 memory, 2 stack underflow, 3 BREAK, 5 bad structure, 11 `REDEFINE` or
  `FORGET`, 13 word not found, 14 not listable.

For a developer this means a program's real source is a text file kept elsewhere. An IDE fills exactly that gap.

## 2. The dictionary

The header of a word (MAN ch. 20). The third column is `HEX` from TPL's `DICT.tap`, decoded here:

| Field | Size | `: HEX 16 BASE C! ;` |
|---|---|---|
| Name, bit 7 set on the last character | n | `48 45 D8` |
| Length: 7 + the parameter field | 2 | `11 00` = 17 |
| Link: the previous word's name-length byte | 2 | `5A 3C` |
| Name length; +64 = immediate | 1 | `03` |
| Code field | 2 | `C3 0E` |
| Parameter field | | `11 10` `10 00` `8A 04` `A5 08` `B6 04` |

For a colon word the parameter field is a list of **compilation addresses**, the words' code field addresses. A
number is one such address followed by its value (`1011h`, then `0010h`). ROM words have no length field (NOC).

The same file's `HELLO` has a length 3 more than the manual's rule gives. It is hand-written, so the manual is followed.
**UNCONFIRMED** until the ROM's own words are checked.

What a tool can read while the machine runs, from the system variables (MAN ch. 24, ARC `doc_memorymap`):

| Variable | Address | Gives |
|---|---|---|
| RAM | 3C18 | First address past RAM; the return stack grows down from it |
| CURRENT, CONTEXT, VOCLNK | 3C31, 3C33, 3C35 | The vocabularies |
| STKBOT (= `HERE`) | 3C37 | End of the dictionary; 12 bytes on, the data stack starts |
| DICT | 3C39 | The newest word's length field, 0 when it is filled in |
| SPARE | 3C3B | First byte past the top of the **data stack**, which grows up |
| ERR_NO | 3C3D | Last error; 255 = none |
| FLAGS | 3C3E | Bit 2 unfinished definition, bit 6 compile mode |
| BASE | 3C3F | Number base, one byte |

The return stack is the Z80's own stack at SP. Machine-code words end with `JP (IY)`. In `SLOW` mode IY points to code that
checks the stacks and BREAK first. In `FAST` mode it points straight to the next word, for about 25% more speed (MAN ch. 25).
FAQ gives 04C2h for IY, and ARC's sample snapshot holds 04C8h: probably the two modes. **UNCONFIRMED**; a harness run
settles it.

## 3. Turning source text into a program

| | How | For | Against |
|---|---|---|---|
| **A. The Ace's ROM** | Feed the lines to a headless Ace, then read its dictionary | Exactly the real dialect: `DEFINER`, vocabularies, `IMMEDIATE`, words that run while compiling. No Forth of Klive's own to maintain | Needs the ROM. A line has at most 702 characters (RC, JAForth) |
| **B. `ace-forth`** (Petri Häkkinen, MIT) | An external cross-compiler to `.tap`, to threaded or machine code (3 to 4 times faster, by its README) | Fast programs, dead-code removal, macros | **Another dialect**: lower-case words, no `DOES>`, `RUNS>`, `WHILE`, `REPEAT` or float literals. Needs Lua. Last change 2022 |
| **C. `JAForth.py`** (Pedro Gimeno, MIT) | An external interpreter that compiles to `.tap` | Close to the ROM; `#INCBIN`, symbol import; needs no ROM | Python; cannot run machine code |
| **D. Klive's own compiler** | | Full control | Large, and it would have to imitate A |

**Recommendation: A.** Klive already works this way for Sinclair BASIC, where "the ROM is the grammar": a headless
machine checks the source (`src/main/sinclair-basic/romSyntaxCheck.ts`). Retrocore's Forth files use the same approach (RC). B is a good
later addition through the external-tool service (`src/common/tools/externalTools.ts`).

How A could work (**proposal**):
1. Split the file into lines the ROM accepts. Handle `\` comments and tabs in Klive; the ROM knows neither.
2. Put each line into the input buffer and let the ROM interpret it. Stop at ERR_NO or an unknown word, and report the
   file and line. An unfinished `:` at the end of the file is an error too.
3. Record STKBOT as each word is compiled. That gives a map from dictionary addresses to source positions, by **token**
   rather than by line, which step 6 of the README needs.
4. Read the dictionary and the variables that go into a tape header. That image is the build's output.

Rules to settle: `INCLUDE` for several files; what happens to lines that run words between definitions (they must run, as
tables are built that way); and a time limit per line.

## 4. Existing tools

| Tool | Licence | Does |
|---|---|---|
| Retrocore | MIT | ROM-compiled `.fth`, Forth stepping, call stack, decompiled view, VS Code grammar (RC) |
| `ace-forth` | MIT | Cross-compiler; a Sublime Text syntax |
| `JAForth`, `jforth`, `JADecompile` | MIT header in `JAForth.py`; the others not checked | Compile to `.tap`; headless emulator; decompile a `.tap` |
| JACE TAP templates | BSD-2 | Assembler sources that wrap machine code in a word or a `BLOAD` file |
| Jester Ace tools | not checked | `.tap` to `.tzx` and back, listing, splitting, decompiling (ARC `what_is_jesterACE`) |
| Developer ROM (George Beckett) | none stated | Extra words and a disassembler; Minstrel 4th only |

No stand-alone VS Code extension for Ace Forth was found. As far as this search went, only Retrocore joins editor, compiler and
debugger. Klive's chance is to go further where it is already strong: reverse debugging, profiling and mixed Forth and
assembly.

## 5. Tools Klive could offer (proposal)

**First: enough to write a program**

| # | Tool | Builds on |
|---|---|---|
| T1 | **Editor language** `aceforth` for `.fth`, `.4th`, `.forth`: colours, completion and hover with each word's stack effect, written in Klive's own words | The language providers and `registry.ts`; new texts go through `t()` |
| T2 | **Build** through the ROM, errors on the source line with the meaning of the number | §3; `compiler-registry.ts` |
| T3 | **Run and Inject**: put the dictionary in memory, set the variables, type the start word | `basicProgramFlow.ts` is the pattern |
| T4 | **Export** `.tap`, `.tzx`, `.wav`, `.ace` | The Export dialog |
| T5 | **Templates and CLI**: a project template, `klive build` and `klive run` | `project-templates/`, `src/cli/` |

**Second: see inside**

| # | Tool | What it adds over the real Ace |
|---|---|---|
| T6 | **Dictionary panel**: words by vocabulary with address, size and kind; click to list | `VLIST` scrolls away and shows names only |
| T7 | **Decompiler**: any word, ROM words included, with branches shown | `LIST` refuses variables and constants, and pages 18 lines |
| T8 | **Stack panel**: data stack in the current BASE, signed, double and float views; the return stack as word names | Not possible on the Ace |
| T9 | **Save the dictionary as source**: the machine's words back into a `.fth` | As the BASIC Listing panel's Save. A round-trip test: build, save, build, compare bytes |

**Third: debug**

| # | Tool | Note |
|---|---|---|
| T10 | **Breakpoints and stepping in Forth source**, call stack, `VARIABLE` values | §6 |
| T11 | **Profiler and coverage by word** | Which word takes the time, the question behind every `CODE` rewrite |

**Extras, if wanted**

| # | Tool | Note |
|---|---|---|
| T12 | **Assembly words**: a pragma in Klive's assembler that writes the header, link and `JP (IY)`, so `.asm` and `.fth` build into one dictionary | `.defzx` and `.dma` are precedents. Words move on `LOAD` and `REDEFINE`, so absolute addresses need a warning |
| T13 | **Character designer**: draws the 128 characters and writes the Forth or assembly that defines them | |
| T14 | **Stack-effect check**: compares a word's `( a b -- c )` comment with what it does | A hint only: `IF` branches, `EXECUTE` and `?DUP` defeat it |
| T15 | `ace-forth` as an external tool | The one-executable dialog fits poorly: it needs Lua and a script |

## 6. Debugging threaded code

This is the hard part. **Klive's source debugger expects source to become Z80 code**: a statement covers code addresses, and a
step ends when PC enters one (`src/emu/machines/SourceStepDecision.ts`). In Forth, source becomes *lists of addresses* that PC
never enters. PC is always in the ROM.

What has to be added:

| Need | Idea |
|---|---|
| **Where are we?** | Stop at the ROM's "next word" code and read the list pointer there. Both entries count, for `SLOW` and `FAST` |
| **Breakpoint on a line** | At that point, compare the list pointer with the line's addresses. A plain breakpoint with a condition would do for a prototype |
| **Step over and out** | By return-stack depth, but `>R`, `DO` and `LOOP` also use that stack. A frame is a value that lies inside a known word |
| **Call stack** | Walk the return stack and name each address by its word; skip loop counters |
| **Words that move** | `REDEFINE`, `FORGET` and `LOAD` move or remove words. The map must follow or be dropped for them |
| **Machine-code words** | The normal Z80 debugger. Stepping into a `CODE` word changes to it |

Speed matters: "next" runs thousands of times a frame. The in-core rule applies: the core decides *whether* to stop,
TypeScript *what it means* (`src/emu/z80/wasm/README.md`). A new candidate kind, "the list pointer is at a marked address", keeps a
debug run in the core. It needs a case in `test/wasm/debug-loop-equivalence.test.ts`.

The debug model stays language-neutral: a producer would state "threaded", the "next" addresses and the register that holds the
pointer, and no core file would name Forth. `test/architecture/boundaries.test.ts` enforces this. If it is built so, a
future Forth on another machine gets it too.

**Suggested proof first:** before step 6 is planned, a harness test that finds "next", records the list pointer over
`: SQUARE DUP * ; 5 SQUARE .` and shows the words in order. It settles the IY question of §2 as well.

## 7. Sources for this file

- Manual: <https://archive.org/details/vickers_steven_jupiter_ace_4000_forth_programming>
- `ace-forth` at `33dcca597487e7cf1ebedf7fe0d4668bb1d65f6f`: <https://github.com/petrihakkinen/ace-forth> (README only)
- `JAForth` at `4d85935c68c102715095243a068c80babf316045`: <https://codeberg.org/pgimeno/JAForth> (README and licence header)
- Retrocore: <https://github.com/JeremyKuhne/Retrocore/pull/1577>, <https://github.com/JeremyKuhne/Retrocore/pull/1568>
- Templates: <https://github.com/McKlaud76/JACE-TAP-templates>
- The interrupt byte: <https://retrocomputing.stackexchange.com/questions/20350>, <https://mametesters.org/view.php?id=8916>
- Rights: <https://jupiterace.uk/>, <https://jupiter-ace.co.uk/index_permissions.html>
- Minstrel: <https://blog.tynemouthsoftware.co.uk/2022/08/minstrel-4d-overview.html>
