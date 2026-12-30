# LZ80N: a proposal for debug information and error positions

> **Implemented by LZ80N 2.2.0** (December 2026), with its own format, documented in LZ80N's `docs/debug.md`. Klive reads
> it in `src/main/lz80n-integration/lz80n-debug-adapter.ts`. This document is kept as the record of the request.

For Zsolt Tarczali, author of [LZ80N](https://github.com/zstarczali/LZ80N), from the Klive IDE project.
Written against LZ80N 2.1.0 (commit `f73b67d`), December 2026.

[Klive IDE](https://kliveide.net/) is a free, open-source IDE with a built-in ZX Spectrum Next emulator.
We would like to support LZ80N in it: edit a program, build it, run it, and debug it in its own source.

`lz80nc` already gives us everything for building and running. Your example programs compile, and the eight we
tried run in our emulator. For debugging, we need three things only the compiler knows:

1. **Which source line each piece of machine code came from**, for breakpoints and stepping.
2. **Where each variable is and what type it has**, for the Variables panel and watch expressions such as
   `balls[i].x`.
3. **The source position of every error**, including those the assembler finds, so that a click on an error
   opens the right line.

This document proposes a way to add them that fits how LZ80N works today. It is a suggestion: names, format and
order are yours to change. Any other IDE or debugger could use the result too, your VS Code extension included.

## The idea in short

The code generator knows source positions but not addresses. The assembler knows addresses and memory pages but
not source positions. Between them there is only assembly text.

The peephole optimizer already steps over comment lines, and `call_fn` already passes information along in
comments (`;@rec_save`). So the code generator can put **marker comments** in the assembly text, and the
assembler can note the address and page at each one:

```
    ;@src 0 26 5            file 0, line 26, column 5
    ; line 26: call border
    ld a,(g_colour)
    ...
    ;@src 0 27 5
```

The markers appear only with a new option, `--debug`. Without it, the assembly output stays as it is now, so the
comparison with the self-hosted compiler is not affected.

## Does it work?

We built a prototype to find out: about 230 added lines in five files, on top of `f73b67d`.

| Check | Result |
|---|---|
| Your test suite | 201 passed, 0 failed, as before |
| `.nex` with `--debug` against the `.nex` of the original compiler | identical in all 124 builds: the examples, the benchmarks and two self-hosted programs, with the default options, `-O0`, `--bank-all` and both together |
| `.asm` without `--debug` | identical in the same 124 builds |
| Eight examples in three builds each, run instruction by instruction in Klive's Next emulator | at all 65,823 statement starts reached outside `asm` blocks, the program was inside the function the debug data named, and the stack pointer was the same at every statement of a function call. Our stepping depends on that |
| Variables read from the running program | right for every type we tried: numbers, `fixed`, `fixed16`, `string`, nested and inherited fields, two-dimensional arrays, a `far` array, and struct and string parameters |
| Errors in `asm` blocks | reported at the right file, line and column, in the main file and in an included file |

Not tried: Windows and Linux, programs that need 2 MB, and the debugger's own user interface, which waits for the
format to be settled.

The prototype is a proof, not finished code. We can send it as a patch, or turn it into pull requests in your
style, one per step.

## Step 1: assembler errors at the source position

This is the smallest step, useful by itself, and it does not need the debug file.

Errors from the lexer, parser and code generator are already ideal: `FILE:LINE:COL: error: message`. Errors from
the assembler point into the generated file:

```
Now:       out/game.asm:49: error: unknown instruction `frob`
Proposed:  lib/fx.lz80n:5:9: error: unknown instruction `frob`
```

How it can work:

- Where the code generator emits an `asm` statement, write a marker before each line of the body. The first body line is the
  line after `asm`. Blank lines are not emitted, but they must still be counted.
- When `asm::assemble` fails, compile once more with markers on, assemble that, and look back from each failing
  line to the last marker. A normal build costs nothing extra.
- Match the errors of the two runs by their order, not by their text: the same wrong line can appear twice.
- Some errors belong to no statement, such as `address $10000 outside the 64K address space`. If such an error is
  about a variable's storage, the position of its declaration would be the best answer. Otherwise the `.asm`
  position is right.

Your VS Code extension would gain from this as well. Its pattern accepts only file names that end in `.lz80n`, so
it does not show assembler errors today.

Two related wishes, both optional:

- **`--check`**: do everything, the assembler included, and write no file. `-S` stops before the assembler, so a
  check on save cannot find errors in `asm` blocks.
- **More than one syntax error per run.** The parser stops at the first one. Going on at the next statement keyword
  would let the editor mark several.

## Step 2: files, statements and functions

This gives breakpoints, stepping, and the current line.

`--debug` writes a JSON file next to the `.nex`, for example `game.dbg.json`. For `hello.lz80n` it contains
(shortened):

```json
{
  "format": "lz80n-debug", "version": 1, "compiler": "2.1.0", "optimized": false,
  "nexSize": 16896, "nexFnv1a": 1553531852,
  "files": [
    { "path": "/home/me/hello.lz80n" },
    { "library": "sprites" }
  ],
  "statements": [
    { "file": 0, "line": 26, "col": 5, "start": 32929, "end": 32935, "page": 4, "asm": false },
    { "file": 0, "line": 5,  "col": 5, "start": 32954, "end": 32967, "page": 4, "asm": false },
    { "file": 0, "line": 6,  "col": 1, "start": 32967, "end": 32968, "page": 4, "asm": false }
  ],
  "functions": [
    { "name": "square", "file": 0, "line": 4, "endLine": 6, "address": 32954, "page": 4,
      "banked": false, "mainPart": false, "returns": "word" }
  ]
}
```

- `line` and `col` start at 1, as in your error messages. `end` is the first address after the statement.
- `page` is the 8K memory page. It is essential for `--bank-all`, where many functions share `$4000`.
- The size and checksum let the IDE refuse a debug file that does not belong to the `.nex`.
- The version number lets the format grow. Adding a field is not a breaking change.

### Where the markers go

| Place | Why |
|---|---|
| In `block_noscope`, before `start_near` | The code that loads IY belongs to the statement after it |
| `return` and `break` | They have no comment today, so `square` in `hello.lz80n` has none at all |
| Each `elseif` condition | Otherwise its code seems to belong to the branch before it |
| The `while` test at the bottom of the loop | It should show the `while` line, not the last line of the body |
| The increment and test of a `for` | The same, with the `for` line |
| The `end` of a function | For stepping to the return. The parser has to keep this position: a new `end` field in `Func` |
| Each line of an `asm` block | For stepping through the assembly line by line |
| Start and end of each function, and the end of the main program | Runtime code must not count as part of the statement before it |

### Things to watch

- **Library modules.** Their tokens have file index 0, the same as the main file, so `line 8` can mean your
  library or the user's program. They need file numbers of their own and a `library` mark. The IDE can then step over
  library code.
- **`include`.** The marker must carry the file index. The present `; line N:` comments do not.
- **Hidden functions.** The `mp_N` parts of the main program need an entry marked `mainPart`, so that the call stack
  shows them as the main program.
- **The peephole optimizer.** A few rules look at the very next line or drop the comments between two lines. A
  marker there may be lost, which is harmless, or may stop a rule from applying, which would change the code. We saw
  no change in 124 builds, but a test should guard this (see below).
- **Optimized code.** The optimizer removes some statements and moves some instructions, so a few lines cannot
  hold a breakpoint. That is normal. We would use `-O0` for debug builds and still accept optimized ones.

## Step 3: variables and types

This gives the Variables panel and watch expressions.

```json
"variables": [
  { "name": "things", "kind": "global",    "function": null,    "type": "Thing", "dims": [4],
    "byRef": false, "file": 0, "line": 14, "address": 36348 },
  { "name": "t",      "kind": "parameter", "function": "touch", "type": "Thing", "dims": [],
    "byRef": true,  "file": 0, "line": 23, "address": 36345 },
  { "name": "cave",   "kind": "far",       "function": null,    "type": "word",  "dims": [2, 5000],
    "byRef": false, "file": 0, "line": 15, "page": 28 }
],
"structs": [
  { "name": "Point", "size": 4, "fields": [
    { "name": "x",  "type": "word",  "dims": [], "offset": 0 },
    { "name": "dy", "type": "fixed", "dims": [], "offset": 2 } ] }
]
```

With this, an IDE can work out `things[2].pos.x` by itself: the address of `things`, plus twice the size of `Thing`,
plus two field offsets.

- LZ80N makes this easy: globals, parameters and locals all have fixed addresses.
- `byRef` says that the variable holds the address of the value: struct and string parameters, and `self`.
- The information is at hand where symbols are made: `declare_global`, `declare_far`, `func` and
  `declare_local_obj`. The assembler's symbol table gives the final address of each label.
- Hidden locals, whose names start with `$`, are left out.
- **Scope.** The same function can have two variables `i` in two loops. The declaration line is enough to tell them
  apart in most cases. The last line of the scope (`endLine`) would make it exact. The prototype does not write it.
- **Constants.** A `const` has no address. A list of names and values would let `LIMIT` work in a watch expression.
  The prototype does not write this either.

## Step 4: calls

This gives a dependable call stack and "step out".

```json
"calls": [ { "return": 32886, "page": 4, "to": "square" } ]
```

`return` is the address right after the `call`. In `call_fn`, a marker straight after the `call` line is enough.

Three facts would need a short description in your documentation, since a debugger relies on them:

- **Results**: 8-bit in A, 16-bit in HL, 32-bit in DE:HL; strings and structs through a buffer.
- **Banked calls**: `rt_bcall` pushes the old code page and its own return address. The caller's address is
  therefore 4 bytes further up the stack.
- **Recursion**: a recursive call saves the caller's variables on the stack and restores them afterwards. The fixed
  addresses always hold the values of the innermost call.

## Tests we suggest

1. For every example and each set of options, the `.nex` must be the same with and without `--debug`.
2. Without `--debug`, the assembly must contain no source markers.
3. In a small program, every statement has an entry with the right file, line and column. It should include
   `return`, `break`, `elseif`, both loops, an `asm` block with a blank line in it, and an included file.
4. Statement ranges do not overlap within a page.
5. An unknown instruction in an included file's `asm` block is reported at its place there.

## What helps most

| Step | What users get | Size in the prototype |
|---|---|---|
| 1. Error positions | Every error opens at its source line | small |
| 2. Files, statements, functions | Breakpoints and stepping | the main part |
| 3. Variables and types | Variables panel and watch expressions | medium |
| 4. Calls | Call stack and stepping out | small in LZ80N, more in Klive |

Each step is useful without the next one. Klive would work with a file that has only step 2, and use more as it
appears.

What we need from you in the long run is modest: the format carries a version number, and a change that breaks it
raises that number.

## Two notes from our testing

- `selfhost/ide.lz80n` and `selfhost/codegen.lz80n` do not build with `--bank-all` in 2.1.0. Both stop with
  `value 256 does not fit in a byte`. They build without the option.
- Your TextMate grammar is in good shape. We ran it over the examples, and every keyword was recognized. One detail:
  `<<` and `>>` are coloured as two comparison signs, because the comparison rule comes before the bitwise one. We
  would like to base Klive's colouring on the grammar, with your MIT notice included.

## Questions for you

1. Would you like debug output in LZ80N at all, and is JSON next to the `.nex` fine?
2. Do you prefer to write it yourself, or to receive pull requests? If pull requests, may we start with step 1?
3. Is `--debug` a good name for the option?
4. Is anything planned in the code generator or the optimizer that would conflict with markers in the assembly text?
