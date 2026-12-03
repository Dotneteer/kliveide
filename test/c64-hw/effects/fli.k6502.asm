; ==============================================================================================================
; FLI, flexible line interpretation (test/c64-hw/demo-effects.test.ts; Bauer §3.14.3). A hires bitmap in VIC
; bank 1 ($6000, every byte $F0) with eight screen matrices ($4000-$5C00): line 51 is an ordinary badline, and
; in every line from 52 to 247 (the last line a badline can be) $D018 picks matrix (line & 7) and YSCROLL becomes line & 7 in cycle 14, after the
; cycle-14 RC reset, so each line is a badline that fetches new colours while RC counts on through the
; character row. The first three c-accesses of each forced badline come while AEC is still high and read $FF
; with the CPU's data-bus nibble as colour (the FLI bug: the leftmost 24 pixels). Each badline holds the CPU
; until cycle 55, which keeps the code in step line by line. Klive's own code.
; ==============================================================================================================
#include "common.k6502.asm"

  BasicStub()
  .org $0810
Start:
  Quiet()
  ; --- VIC bank 1 ($4000-$7FFF)
  lda $dd00
  and #$fc
  ora #$02
  sta $dd00
  ; --- The bitmap: $F0 in every byte of $6000-$7FFF
  lda #$00
  sta $fb
  lda #$60
  sta $fc
  ldx #$20
  ldy #0
  lda #$f0
Bitmap:
  sta ($fb),y
  iny
  bne Bitmap
  inc $fc
  dex
  bne Bitmap
  ; --- Matrix n: cell i holds Colours[(i + 3n) & 15] (ink in the high nibble, paper in the low)
  .for n = 0 .to 7
    ldx #0
`m:
    txa
    clc
    adc #3 * n
    and #$0f
    tay
    lda Colours,y
    sta $4000 + $400 * n,x
    sta $4100 + $400 * n,x
    sta $4200 + $400 * n,x
    sta $4300 + $400 * n,x
    inx
    bne `m
  .next
  lda #6
  sta $d020
  ldy #5                ; frames
  Sync(244)             ; the next instruction starts in cycle 58 of line 250
  lda #$3b              ; bitmap, YSCROLL 3
  sta $d011
  lda #$38              ; matrix 3 ($4C00), bitmap $6000
  sta $d018
  ; --- From line 251, cycle 7 to line 51 of the next frame, cycle 9
  DelayLong((312 - 251) * 63 - 7 + 51 * 63 + 9)
Frame:
  Delay(10)             ; line 51's badline holds the CPU from cycle 12 to 54
  .for line = 52 .to 247
    lda #((line & 7) << 4) | 8
    sta $d018
    lda #$38 | (line & 7)
    Delay(11)
    sta $d011           ; written in cycle 14
  .next
  lda #$3b
  sta $d011
  lda #$38
  sta $d018
  dey
  beq Done
  ; --- Line 247's badline let the CPU go in cycle 55, so the DelayLong starts in cycle 8 of line 248: to line 51
  ; --- of the next frame, cycle 9, as in the first frame (JMP included)
  DelayLong((312 - 248) * 63 - 8 + 51 * 63 + 9 - 3)
  jmp Frame
Done:
  Exit()

Colours:
  .defb $16, $27, $38, $49, $5a, $6b, $7c, $8d, $9e, $af, $b0, $c1, $d2, $e3, $f4, $05
