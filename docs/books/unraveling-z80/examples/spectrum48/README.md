# The ZX Spectrum 48K samples

The examples of the book that run on a ZX Spectrum 48K, 59 of them, in one program with a menu. Each sample is the code of a
chapter, with a few lines around it that show the result on the screen.

## Running it

**In Klive IDE:** open this folder, then click **Run** or press F5. A letter chooses a chapter, a digit chooses a
sample, and SPACE goes back; on the first screen, SPACE leaves to BASIC. Most samples end when you press a key; the
ones that use the keyboard end with SPACE, and say so.

**From a terminal**, in this folder (`klive` is Klive's command line):

```bash
klive build .
```

This runs the third sample of chapter D and takes a picture. The `z`s only pass the time while the menu is drawn:

```bash
klive run . --wait-frames 60 --keys "dzzzzz3" --frames 60 --screenshot sample.png
```

## The samples

| Key | Chapter | Samples |
| --- | --- | --- |
| A | 6 Your Workbench | 1 Red Border, 2 Adding Two Numbers, 3 Border Stripes |
| B | 7 The Registers | 1 Flags after Each Step, 2 A Pointer with an Offset |
| C | 12 Moving Data | 1 A Table of Squares, 2 A Variable Inside a Loop, 3 Making Room in a List, 4 LDIR against LDI, 5 Filling the Screen, 6 A Picture from the ROM |
| D | 13 Arithmetic and Logic | 1 Three-Byte Numbers, 2 Times Ten, 3 What Key Is It?, 4 Searching a String, 5 Comparing Words, 6 A Signed Speed, 7 A Score in BCD, 8 Moving and Clamping |
| E | 14 Shifting and Bit Tricks | 1 Halving a Word, 2 Finding a Pixel, 3 Flags of Your Own, 4 Typing Digits, 5 Multiplying, Step by Step, 6 Dividing by a Byte |
| F | 15 Jumps, Loops and Calls | 1 Three Ways Out, 2 Loops Within Loops, 3 Recursion, 4 If, While and Repeat, 5 A Jump Table |
| G | 16 The Stack | 1 Plate by Plate, 2 Commands That Return, 3 Saving Registers, 4 Text after the Call, 5 A Stack Frame, 6 Painting the Stack, 7 A Table on the Stack, 8 A List of Jobs |
| H | 17 The Outside World | 1 A Beep, 2 Reading the Keyboard |
| I | 18 Hidden Corners | 1 Eight Moving Objects, 2 A Variable Offset, 3 Watching MEMPTR, 4 A Loop That Writes Itself |
| J | 19 Interrupts | 1 An Interrupt Routine, 2 The Switch as You Found It |
| K | 20 Interrupts at Work | 1 Waiting for Frames, 2 A Clock, 3 A Moving Square, 4 A Tune with a Conductor, 5 Measuring with the Border |
| L | 21 The Arithmetic Library | 1 Multiplying and Dividing, 2 Printing Numbers, 3 Scores, 4 A Jump, 5 Multiplying Fractions, 6 Three Ways to Multiply, 7 Testing at the Edges |
| M | 22 Putting It All Together | 1 Falling Plates |

Some listings are not here, because a Spectrum 48K cannot show them: the ones for the Southern Cross, for a device at
an invented port, and for interrupts that come from several devices or from the NMI line, whose address is in the ROM.
Fragments that show a mistake are left out, too.

## The files

| Path | What it holds |
| --- | --- |
| `code/main.kz80.asm` | The start, the memory map, the menu's tables, and the list of the files |
| `code/shell/` | The menu, and the routine that resets the machine before each sample |
| `code/lib/` | What the samples share: screen, keyboard, interrupts and the arithmetic library, with the book's routines |
| `code/samples/` | One folder for each chapter, one file for each sample |

## Adding a sample

1. Write `code/samples/<chapter>/<name>.kz80.asm`. It is a `.module` with a `title` (at most 28 characters, ended by $FF) and a routine
   named `run`. Start it with a comment: the sample's name, its chapter and section, and what differs from the book.
2. Add a line to the chapter's table in `main.kz80.asm`, and an `#include` with the other samples. A chapter has room for nine.

The shell prints the title in row 0 and calls `run`. The rules:

- End with `ret`, with the stack as you found it, and the shell waits for a key. Or jump to `back_to_menu`, from any depth.
- You may change every register, the colours, the border and the interrupt mode: the shell sets them again.
- The ROM prints the text, so IY must be $5C3A whenever you print or interrupts are on in mode 1.
- Do not touch $FDFD to $FF00: the jump and the table of interrupt mode 2 are there. For a routine that runs in every
  frame, use `set_every_frame`.
- Set your variables in `run`, not only in `.defb`: a sample can be started twice.
- The samples must stay before the library in `main.kz80.asm`. When a sample has a label with the same name as one in the library, a
  jump forward to it would otherwise reach the library's label.
