; ==============================================================================================================
; FLD, flexible line distance (test/c64-hw/demo-effects.test.ts; Bauer §3.14.2). From raster line 48 to 87
; YSCROLL is written in cycle 11 of each line as (line + 2) & 7, so no line meets the badline condition: the
; sequencer stays idle (the idle byte at $3FFF, $18 here, in black) and the text starts 40 lines lower, at line
; 91, the first line with (line & 7) = 3 after YSCROLL is 3 again. Klive's own code.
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
  ; --- To line 48 of the next frame, cycle 6
  DelayLong((312 - 250) * 63 - 58 + 48 * 63 + 6)
  .for line = 48 .to 88
    .if line < 88
      lda #$18 | ((line + 2) & 7)
    .else
      lda #$1b          ; YSCROLL 3 again: the next badline is line 91
    .endif
    sta $d011           ; written in cycle 11
    .if line < 88
      Delay(57)
    .endif
  .next
  dey
  beq Done
  jmp Frame
Done:
  Exit()
