; ==============================================================================================================
; Sprite multiplexing (test/c64-hw/demo-effects.test.ts; C64_VIC_II.md §4.1). The eight sprites are shown three
; times a frame: at Y 60, 110 and 160. When a band has been drawn (its 21 lines), its Y and colours are written
; again in raster line 90 and 140, and the next Y match restarts each sprite's DMA: 24 sprites, over the text
; screen with its badlines (the writes need no exact cycle). Line 250 puts the first band back. Klive's own code.
; ==============================================================================================================
#include "common.k6502.asm"

; --- The eight sprites' Y and colours (colour {{colour}} + n, modulo 16)
Band: .macro(ypos, colour)
  lda #{{ypos}}
  .for n = 0 .to 7
    sta $d001 + 2 * n
  .next
  .for n = 0 .to 7
    lda #({{colour}} + n) % 16
    sta $d027 + n
  .next
.endm

  BasicStub()
  .org $0810
Start:
  Quiet()
  FillScreen()
  lda #$1b
  sta $d011
  .for n = 0 .to 7
    SpriteAt(n, $c0, 32 + 36 * n, 60, 1)
  .next
  lda #$ff
  sta $d015
  lda #5                ; frames
  sta $02
Frame:
  ; --- Band 1 from line 250 of the previous frame: Y 60, colours 1-8
  WaitLine(250)
  Band(60, 1)
  ; --- Band 2 after line 81: Y 110, colours 9-16 (16 is 0)
  WaitLine(90)
  Band(110, 9)
  ; --- Band 3 after line 131: Y 160, colours 2-9
  WaitLine(140)
  Band(160, 2)
  dec $02
  beq Done
  jmp Frame
Done:
  WaitLine(200)         ; the third band drawn
  Exit()


  .org $3000            ; block $c0
  SpriteData()
