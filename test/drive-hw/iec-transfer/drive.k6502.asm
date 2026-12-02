; ==============================================================================================================
; The drive's side of a two-bit transfer (test/drive-hw/iec-transfer.test.ts; Klive's own code). Started by M-E at
; $0500, it sends the bytes 0-255: for each it encodes four bit pairs (bit 0 of a pair pulls DATA, bit 1 CLK), waits
; for the C64 to pull ATN, then writes the pairs to VIA1 port B in four 8-cycle slots, the first 6 cycles after the
; read that saw ATN.
; ==============================================================================================================
  .org $0500
Start:
  sei
  lda #$00
  sta $1800             ; release CLK and DATA, ATNA low
  ldy #0
Next:
  ; --- The four pairs of byte Y, lowest first
  tya
  and #3
  tax
  lda Encode,x
  sta Pair0
  tya
  lsr a
  lsr a
  and #3
  tax
  lda Encode,x
  sta Pair1
  tya
  lsr a
  lsr a
  lsr a
  lsr a
  and #3
  tax
  lda Encode,x
  sta Pair2
  tya
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  tax
  lda Encode,x
  sta Pair3
  ; --- ATN released (PB7 = 0), then pulled (PB7 = 1)
Released:
  bit $1800
  bmi Released
  lda Pair0
Poll:
  bit $1800             ; the read in its 4th cycle: r
  bpl Poll
  sta $1800             ; r + 6
  lda Pair1
  sta $1800             ; r + 14
  lda Pair2
  sta $1800             ; r + 22
  lda Pair3
  sta $1800             ; r + 30
  lda Idle              ; (absolute: a whole 8-cycle slot)
  sta $1800             ; r + 38: released
  iny
  bne Next
Done:
  jmp Done

Encode:
  .defb $00, $02, $08, $0a
Pair0:
  .defb 0
Pair1:
  .defb 0
Pair2:
  .defb 0
Pair3:
  .defb 0
Idle:
  .defb 0
