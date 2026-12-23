; Unraveling the Z80: the ZX Spectrum 48K samples of the book in one program.
;
; Memory:
;   $8000-        this program: the shell, the library, the samples
;   up to $FDFC   the stack, growing down
;   $FDFD-$FDFF   the jump of interrupt mode 2
;   $FE00-$FF00   the table of interrupt mode 2
;
; The program runs from the menu: main -> choose_chapter -> choose_sample -> the sample's `run`.
; A sample ends with `ret`, and the shell waits for a key; or with `jp back_to_menu`, from any depth.

  .model Spectrum48
  .injectopt subroutine ; Klive's Run calls the program, so `ret` leads back to BASIC
  .org $8000

main:
  ld (basic_sp),sp ; BASIC's stack, for the way back
  ld sp,$FDFD      ; below the jump of mode 2
chapters_loop:
  ld sp,$FDFD
  call reset_machine
  call draw_chapters
  call choose_chapter
  jr c,leave
samples_loop:
  ld sp,$FDFD
  call reset_machine
  call draw_samples
  call choose_sample
  jr c,chapters_loop
  push hl
  call reset_machine
  pop hl
  ld e,(hl)
  inc hl
  ld d,(hl)       ; DE = the sample's title
  inc hl
  ld a,(hl)
  inc hl
  ld h,(hl)
  ld l,a          ; HL = its run routine
  push hl
  ex de,hl
  ld a,19
  call print_char ; bright
  ld a,1
  call print_char
  call print_text
  ld a,19
  call print_char
  xor a
  call print_char
  pop hl
  call jump_hl    ; run the sample
  call show_footer
; A sample jumps here when it leaves no room for the text in the bottom row.
wait_and_leave:
  ei
  call new_key
; A sample that has its own keys jumps here, however deep it is in its calls.
back_to_menu:
  call wait_let_go
  jr samples_loop

jump_hl:
  jp (hl)

leave:
  call reset_machine
  ld sp,(basic_sp)
  ret             ; back to BASIC

basic_sp:
  .defw 0

; ---- The menu's tables. Each entry: the title, then the chapter's samples; a 0 ends the table.

chapter_table:
  .defw title_06, samples_06
  .defw title_07, samples_07
  .defw title_12, samples_12
  .defw title_13, samples_13
  .defw title_14, samples_14
  .defw title_15, samples_15
  .defw title_16, samples_16
  .defw title_17, samples_17
  .defw title_18, samples_18
  .defw title_19, samples_19
  .defw title_20, samples_20
  .defw title_21, samples_21
  .defw title_22, samples_22
  .defw 0, 0

title_06: .defb "6  Your Workbench", $FF
samples_06:
  .defw RedBorder.title, RedBorder.run
  .defw AddingTwoNumbers.title, AddingTwoNumbers.run
  .defw BorderStripes.title, BorderStripes.run
  .defw 0, 0

title_07: .defb "7  The Registers", $FF
samples_07:
  .defw FlagsAfterEachStep.title, FlagsAfterEachStep.run
  .defw PointerWithAnOffset.title, PointerWithAnOffset.run
  .defw 0, 0

title_12: .defb "12 Moving Data", $FF
samples_12:
  .defw TableOfSquares.title, TableOfSquares.run
  .defw PatchedLoop.title, PatchedLoop.run
  .defw RoomInAList.title, RoomInAList.run
  .defw LdirOrLdi.title, LdirOrLdi.run
  .defw FillingTheScreen.title, FillingTheScreen.run
  .defw RomPicture.title, RomPicture.run
  .defw 0, 0

title_13: .defb "13 Arithmetic and Logic", $FF
samples_13:
  .defw ThreeByteNumbers.title, ThreeByteNumbers.run
  .defw TimesTen.title, TimesTen.run
  .defw WhatKeyIsIt.title, WhatKeyIsIt.run
  .defw SearchingAString.title, SearchingAString.run
  .defw ComparingWords.title, ComparingWords.run
  .defw SignedSpeed.title, SignedSpeed.run
  .defw ScoreInBcd.title, ScoreInBcd.run
  .defw MovingAndClamping.title, MovingAndClamping.run
  .defw 0, 0

title_14: .defb "14 Shifting and Bit Tricks", $FF
samples_14:
  .defw HalvingAWord.title, HalvingAWord.run
  .defw FindingAPixel.title, FindingAPixel.run
  .defw FlagsOfYourOwn.title, FlagsOfYourOwn.run
  .defw TypingDigits.title, TypingDigits.run
  .defw MultiplyingStepByStep.title, MultiplyingStepByStep.run
  .defw DividingByAByte.title, DividingByAByte.run
  .defw 0, 0

title_15: .defb "15 Jumps, Loops and Calls", $FF
samples_15:
  .defw ThreeWaysOut.title, ThreeWaysOut.run
  .defw LoopsWithinLoops.title, LoopsWithinLoops.run
  .defw Recursion.title, Recursion.run
  .defw IfWhileAndRepeat.title, IfWhileAndRepeat.run
  .defw JumpTable.title, JumpTable.run
  .defw 0, 0

title_16: .defb "16 The Stack", $FF
samples_16:
  .defw PlateByPlate.title, PlateByPlate.run
  .defw CommandsThatReturn.title, CommandsThatReturn.run
  .defw SavingRegisters.title, SavingRegisters.run
  .defw TextAfterTheCall.title, TextAfterTheCall.run
  .defw AStackFrame.title, AStackFrame.run
  .defw PaintingTheStack.title, PaintingTheStack.run
  .defw ATableOnTheStack.title, ATableOnTheStack.run
  .defw AListOfJobs.title, AListOfJobs.run
  .defw 0, 0

title_17: .defb "17 The Outside World", $FF
samples_17:
  .defw ABeep.title, ABeep.run
  .defw ReadingTheKeyboard.title, ReadingTheKeyboard.run
  .defw 0, 0

title_18: .defb "18 Hidden Corners", $FF
samples_18:
  .defw EightMovingObjects.title, EightMovingObjects.run
  .defw WatchingMemptr.title, WatchingMemptr.run
  .defw AVariableOffset.title, AVariableOffset.run
  .defw ALoopThatWritesItself.title, ALoopThatWritesItself.run
  .defw 0, 0

title_19: .defb "19 Interrupts", $FF
samples_19:
  .defw AnInterruptRoutine.title, AnInterruptRoutine.run
  .defw TheSwitch.title, TheSwitch.run
  .defw 0, 0

title_20: .defb "20 Interrupts at Work", $FF
samples_20:
  .defw WaitingForFrames.title, WaitingForFrames.run
  .defw AClock.title, AClock.run
  .defw AMovingSquare.title, AMovingSquare.run
  .defw ATune.title, ATune.run
  .defw MeasuringWithTheBorder.title, MeasuringWithTheBorder.run
  .defw 0, 0

title_21: .defb "21 The Arithmetic Library", $FF
samples_21:
  .defw MultiplyingAndDividing.title, MultiplyingAndDividing.run
  .defw PrintingNumbers.title, PrintingNumbers.run
  .defw Scores.title, Scores.run
  .defw AJump.title, AJump.run
  .defw Fractions.title, Fractions.run
  .defw ThreeWaysToMultiply.title, ThreeWaysToMultiply.run
  .defw TestingAtTheEdges.title, TestingAtTheEdges.run
  .defw 0, 0

title_22: .defb "22 Putting It All Together", $FF
samples_22:
  .defw FallingPlates.title, FallingPlates.run
  .defw 0, 0

; ---- The samples, then the shell and the library
;
; The samples come first. A sample may have a label with the same name as one in the library, such as print_dec; its
; own label then wins only if the library is not assembled yet.

#include "samples/06-workbench/red-border.kz80.asm"
#include "samples/06-workbench/adding-two-numbers.kz80.asm"
#include "samples/06-workbench/border-stripes.kz80.asm"
#include "samples/07-registers/flags-after-each-step.kz80.asm"
#include "samples/07-registers/pointer-with-an-offset.kz80.asm"
#include "samples/12-moving-data/table-of-squares.kz80.asm"
#include "samples/12-moving-data/patched-loop.kz80.asm"
#include "samples/12-moving-data/room-in-a-list.kz80.asm"
#include "samples/12-moving-data/ldir-or-ldi.kz80.asm"
#include "samples/12-moving-data/filling-the-screen.kz80.asm"
#include "samples/12-moving-data/rom-picture.kz80.asm"
#include "samples/13-arithmetic-and-logic/three-byte-numbers.kz80.asm"
#include "samples/13-arithmetic-and-logic/times-ten.kz80.asm"
#include "samples/13-arithmetic-and-logic/what-key-is-it.kz80.asm"
#include "samples/13-arithmetic-and-logic/searching-a-string.kz80.asm"
#include "samples/13-arithmetic-and-logic/comparing-words.kz80.asm"
#include "samples/13-arithmetic-and-logic/signed-speed.kz80.asm"
#include "samples/13-arithmetic-and-logic/a-score-in-bcd.kz80.asm"
#include "samples/13-arithmetic-and-logic/moving-and-clamping.kz80.asm"
#include "samples/14-bits-and-shifts/halving-a-word.kz80.asm"
#include "samples/14-bits-and-shifts/finding-a-pixel.kz80.asm"
#include "samples/14-bits-and-shifts/flags-of-your-own.kz80.asm"
#include "samples/14-bits-and-shifts/typing-digits.kz80.asm"
#include "samples/14-bits-and-shifts/multiplying-step-by-step.kz80.asm"
#include "samples/14-bits-and-shifts/dividing-by-a-byte.kz80.asm"
#include "samples/15-jumps-and-loops/three-ways-out.kz80.asm"
#include "samples/15-jumps-and-loops/loops-within-loops.kz80.asm"
#include "samples/15-jumps-and-loops/recursion.kz80.asm"
#include "samples/15-jumps-and-loops/if-while-and-repeat.kz80.asm"
#include "samples/15-jumps-and-loops/jump-table.kz80.asm"
#include "samples/16-the-stack/plate-by-plate.kz80.asm"
#include "samples/16-the-stack/commands-that-return.kz80.asm"
#include "samples/16-the-stack/saving-registers.kz80.asm"
#include "samples/16-the-stack/text-after-the-call.kz80.asm"
#include "samples/16-the-stack/a-stack-frame.kz80.asm"
#include "samples/16-the-stack/painting-the-stack.kz80.asm"
#include "samples/16-the-stack/a-table-on-the-stack.kz80.asm"
#include "samples/16-the-stack/a-list-of-jobs.kz80.asm"
#include "samples/17-input-output/a-beep.kz80.asm"
#include "samples/17-input-output/reading-the-keyboard.kz80.asm"
#include "samples/18-hidden-corners/eight-moving-objects.kz80.asm"
#include "samples/18-hidden-corners/watching-memptr.kz80.asm"
#include "samples/18-hidden-corners/a-variable-offset.kz80.asm"
#include "samples/18-hidden-corners/a-loop-that-writes-itself.kz80.asm"
#include "samples/19-interrupts/an-interrupt-routine.kz80.asm"
#include "samples/19-interrupts/the-switch.kz80.asm"
#include "samples/20-interrupts-in-practice/waiting-for-frames.kz80.asm"
#include "samples/20-interrupts-in-practice/a-clock.kz80.asm"
#include "samples/20-interrupts-in-practice/a-moving-square.kz80.asm"
#include "samples/20-interrupts-in-practice/a-tune.kz80.asm"
#include "samples/20-interrupts-in-practice/measuring-with-the-border.kz80.asm"
#include "samples/21-arithmetic-library/multiplying-and-dividing.kz80.asm"
#include "samples/21-arithmetic-library/printing-numbers.kz80.asm"
#include "samples/21-arithmetic-library/scores.kz80.asm"
#include "samples/21-arithmetic-library/a-jump.kz80.asm"
#include "samples/21-arithmetic-library/fractions.kz80.asm"
#include "samples/21-arithmetic-library/three-ways-to-multiply.kz80.asm"
#include "samples/21-arithmetic-library/testing-at-the-edges.kz80.asm"
#include "samples/22-putting-it-together/falling-plates.kz80.asm"

#include "shell/reset.kz80.asm"
#include "shell/menu.kz80.asm"
#include "lib/screen.kz80.asm"
#include "lib/keyboard.kz80.asm"
#include "lib/interrupts.kz80.asm"
#include "lib/arithmetic.kz80.asm"

code_end:
  .if code_end > $FC00
  .error "The program reaches into the stack: it must end below $FC00."
  .endif
