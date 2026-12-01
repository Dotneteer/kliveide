; ==============================================================================================================
; VSP, variable screen position (test/c64-hw/demo-effects.test.ts; Bauer §3.14.6, DMA delay). Line 50 is idle;
; in its cycle 20 YSCROLL becomes 2 (= 50 & 7), so a badline starts in the middle of the line. Its first three
; c-accesses come while AEC is still high and read $FF (the FLI bug: row 0's first three cells), and the video
; counter counts only the g-accesses left in the line, 35, so every later row starts five cells early (row 1
; with cell 35): the screen is scrolled five characters right, each row's last five cells wrapping into the
; next row. The rows then follow at YSCROLL 2 (badlines 50, 58, ...); YSCROLL goes back to 3 below the display.
; Line 50 is in the top border, so row 0 shows from line 51 on. Klive's own code.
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
  lda #$1b              ; YSCROLL 3: no badline in lines 48-50
  sta $d011             ; written in cycle 63
  lda #$1a              ; YSCROLL 2
  ; --- From line 251, cycle 3 to line 50 of the next frame, cycle 17: STA writes in cycle 20
  DelayLong((312 - 251) * 63 - 3 + 50 * 63 + 17)
  sta $d011
  dey
  beq Done
  jmp Frame
Done:
  Exit()
