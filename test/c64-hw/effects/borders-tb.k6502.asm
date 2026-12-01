; ==============================================================================================================
; Open top and bottom borders (test/c64-hw/demo-effects.test.ts). RSEL is cleared in raster line 250, after the
; 24-row bottom comparison (line 247) and before the 25-row one (251), so the vertical border flip-flop is never
; set: the border opens below and above the display window. There the sequencer shows the idle byte at $3FFF
; ($55 here) in black; sprites 0-3 (Y 20) sit in the top border, 4-7 (Y 252) in the bottom one. RSEL is set
; again in line 100. Klive's own code.
; ==============================================================================================================
#include "common.k6502.asm"

  BasicStub()
  .org $0810
Start:
  Quiet()
  FillScreen()
  lda #$55
  sta $3fff
  SpriteAt(0, $2c, 40, 20, 1)
  SpriteAt(1, $2c, 120, 20, 2)
  SpriteAt(2, $2c, 200, 20, 5)
  SpriteAt(3, $2c, 280, 20, 7)
  SpriteAt(4, $2c, 40, 252, 3)
  SpriteAt(5, $2c, 120, 252, 4)
  SpriteAt(6, $2c, 200, 252, 8)
  SpriteAt(7, $2c, 280, 252, 10)
  lda #$ff
  sta $d015
  ldy #5                ; frames
Frame:
  lda #$13              ; DEN, RSEL = 0, YSCROLL 3
  Sync(244)
  sta $d011             ; written in line 250
  WaitLine(100)
  lda #$1b              ; RSEL = 1 again
  sta $d011
  dey
  beq Done
  jmp Frame
Done:
  Exit()

  .org $0b00            ; block $2c
  SpriteData()
