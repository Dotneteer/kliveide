; ==============================================================================================================
; Linecrunch (test/c64-hw/demo-effects.test.ts; Bauer §3.14.4). Lines 51-56 each start as a badline (YSCROLL
; equals line & 7, written in the line before) and have it cancelled in cycle 11, before the cycle-14 RC reset
; and before BA falls: the sequencer is in display state with RC 7 (a line of the characters' blank last pixel
; row), so cycle 58 moves VCBASE on by 40 every line. Line 56's write ($1B, YSCROLL 3) both cancels its badline
; and ends the crunch. Six crunched lines skip six text rows (FillScreen's pattern repeats every eight); lines
; 57-58 are idle ($3FFF, $18 here, in black), and the rows from line 59 start at row 6 and run on past the
; screen matrix's end, where VC wraps to $0400. Klive's own code.
; ==============================================================================================================
#include "common.k6502.asm"

  BasicStub()
  .org $0810
Start:
  Quiet()
  FillScreen()
  lda #$18
  sta $3fff
  lda #$1b
  sta $d011
  ldy #5                ; frames
Frame:
  Sync(244)             ; the next instruction starts in cycle 58 of line 250
  ; --- To line 51 of the next frame, cycle 6
  DelayLong((312 - 250) * 63 - 58 + 51 * 63 + 6)
  .for line = 51 .to 56
    .if line < 56
      lda #$18 | ((line + 1) & 7)  ; cancels this line's badline, makes the next line one
    .else
      lda #$1b          ; YSCROLL 3 again: line 59 is the next badline
    .endif
    sta $d011           ; written in cycle 11
    .if line < 56
      Delay(57)
    .endif
  .next
  dey
  beq Done
  jmp Frame
Done:
  Exit()
