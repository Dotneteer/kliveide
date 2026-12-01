; ==============================================================================================================
; Sprite stretching (test/c64-hw/demo-effects.test.ts; Bauer §3.8.1, C64_VIC_II.md §4.1). Sprite 0 is plain,
; sprite 1 Y-expanded, and sprite 2 stretched four times: in every line its MxYE is cleared, which sets the
; expansion flip-flop, and on three lines of four set again, so the flip-flop toggles off in cycle 55 and the
; next line repeats the sprite line (MCBASE is not moved on in cycle 16). The writes fall in cycles 20-54 of
; each line. From line 48 to 207 YSCROLL is held off the badlines (FLD, as fld.k6502.asm), so no badline
; holds the CPU; the idle byte at $3FFF is 0 there. Klive's own code.
; ==============================================================================================================
#include "common.k6502.asm"

  BasicStub()
  .org $0810
Start:
  Quiet()
  FillScreen()
  lda #0
  sta $3fff
  SpriteAt(0, $c0, 60, 60, 1)
  SpriteAt(1, $c0, 140, 60, 7)
  SpriteAt(2, $c0, 220, 60, 5)
  lda #$02              ; sprite 1 Y-expanded
  sta $d017
  lda #$07
  sta $d015
  lda #5                ; frames
  sta $02
Frame:
  WaitFrameStart()
  .for line = 48 .to 208
    WaitLine(line)
    Delay(16)
    .if line < 208
      lda #$18 | ((line + 2) & 7)
    .else
      lda #$1b          ; YSCROLL 3 again: the next badline is line 211
    .endif
    sta $d011
    lda #$02            ; sprite 2's MxYE cleared: its flip-flop is set
    sta $d017
    .if (line + 1) % 4
      lda #$06          ; and set again: the flip-flop toggles off in cycle 55
    .endif
    sta $d017
  .next
  dec $02
  beq Done
  jmp Frame
Done:
  Exit()

  .org $3000            ; block $c0
  SpriteData()
