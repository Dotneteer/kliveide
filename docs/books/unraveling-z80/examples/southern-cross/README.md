# The Southern Cross samples

The examples of the book that run on a Southern Cross, six of them, in one program with a menu. Each sample is the code
of a chapter, with a few lines around it.

## Running it

Open this folder in Klive IDE, then click **Run** or press F5. Klive puts the program at $2000 and starts it with the
monitor's keys, Fn and 0.

The menu has only six digits to talk with, so it shows one sample at a time: its number, a dot, and a short name.

| Key | What it does in the menu |
| --- | --- |
| 1 to 6 | Starts that sample |
| + and - | Shows the next sample, or the one before it |
| Fn | Starts the sample on the display |

In a sample, **Fn** goes back to the menu. One Digit halts the CPU, so only RESET (F12 on your keyboard) ends it;
then press Fn and 0 to start the menu again.

The keypad on your keyboard:

| Keypad | Your keyboard |
| --- | --- |
| 0 to F | 0 to 9, A to F |
| Fn | Enter or G |
| AD | Tab |
| + and - | = and - |
| RESET | F12 |

## The samples

| Key | Display | Sample | Chapter |
| --- | --- | --- | --- |
| 1 | `OnE` | One Digit | 6 Your Workbench |
| 2 | `SCAn` | Six Digits from Two Ports | 17 Talking to the Outside World |
| 3 | `PAd` | Reading the Keypad | 17 Talking to the Outside World |
| 4 | `tYPE` | One Press, One Digit | 17 Talking to the Outside World |
| 5 | `CLOC` | A Clock without a Bell | 20 Interrupts at Work |
| 6 | `rEACt` | A Reaction Timer | 22 Putting It All Together |

One Press, One Digit has no listing of its own in the book. Chapter 17 describes the rule in words, and `rld` from
Chapter 14 collects the digits.

## The files

| Path | What it holds |
| --- | --- |
| `code/main.kz80.asm` | The start, the memory map, the menu's table, and the list of the files |
| `code/shell/` | The menu |
| `code/lib/` | What the samples share: the display and the keypad, with the book's routines |
| `code/samples/` | One folder for each chapter, one file for each sample |

`klive build .` in this folder builds the project from a terminal.

## Adding a sample

1. Write `code/samples/<chapter>/<name>.kz80.asm`. It is a `.module` with a routine named `run`. Start it with a comment: `; Sample: ` and
   its name, which the book's notes show, then its chapter and section, and what differs from the book.
2. Add a line to `sample_table` in `main.kz80.asm`: five patterns for the name and the address of `run`. Add an `#include` with
   the other samples. The number keys reach nine samples.

The rules:

- The menu jumps to `run`, with all the digits dark and no key down. Go back with `jp back_to_menu`, from any depth; `leave_on_fn` does
  it when Fn is down.
- You may change every register and all of `display`.
- Set your variables in `run`, not only in `.defb`: a sample can be started twice.
- Stay below $3800. The monitor's stack and its variables are above it.
- The samples must stay before the library in `main.kz80.asm`, because a sample may have its own `scan`.
