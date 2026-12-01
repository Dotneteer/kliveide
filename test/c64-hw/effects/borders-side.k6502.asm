; ==============================================================================================================
; Open side borders (test/c64-hw/demo-effects.test.ts). In every line of the display window (51-250) CSEL is
; cleared in cycle 56, after the 38-column right comparison (cycle 56's X 335) and before the 40-column one
; (cycle 57's X 344), so the main border flip-flop is never set and the left comparison finds nothing to clear;
; CSEL is set again in cycle 60. On a badline the CPU is held from cycle 12 to 54, so the STA starts in cycle 10:
; its third cycle, a read, is held in 12 and done in 55, and the write falls in 56. The opened borders show the
; last character's 0-bit colour (the background). Klive's own code, cycle-counted from Sync's exit point.
; ==============================================================================================================
#include "common.k6502.asm"

  BasicStub()
  .org $0810
Start:
  Quiet()
  FillScreen()
  lda #$1b
  sta $d011
  ldy #5                ; frames
  Sync(244)             ; the next instruction starts in cycle 58 of line 250
  lda #$00              ; CSEL = 0
  ; --- From line 250, cycle 60 to line 51 of the next frame, cycle 10 (LDX's two cycles included)
  DelayLong((312 - 250) * 63 - 60 + 51 * 63 + 10 - 2)
  ldx #$08              ; CSEL = 1
Lines:
  .for line = 51 .to 250
    sta $d016           ; the write in cycle 56 of this line
    stx $d016           ; cycles 57-60
    .if line < 250
      .if (((line + 1) & 7) == 3) * (line + 1 <= 247)
        Delay(63 - 61 + 10)   ; the next line is a badline: STA in its cycle 10
      .else
        Delay(63 - 61 + 53)   ; STA in the next line's cycle 53
      .endif
    .endif
  .next
LoopEnd:
  dey                   ; cycles 61-62 of line 250
  beq Done
  ; --- From line 251, cycle 2 to line 51 of the next frame, cycle 10 (LDX and JMP included)
  DelayLong((312 - 251) * 63 - 2 + 51 * 63 + 10 - 5)
  ldx #$08
  jmp Lines
Done:
  Exit()
