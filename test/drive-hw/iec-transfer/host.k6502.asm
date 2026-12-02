; ==============================================================================================================
; The C64's side of a two-bit transfer (test/drive-hw/iec-transfer.test.ts; Klive's own code), started by SYS 49152.
; With the screen blanked (no badlines) and interrupts off, for each of 256 bytes it pulls ATN for 8 cycles, then
; reads $DD00 in four 8-cycle slots from 14 cycles after the ATN write, storing the raw reads at Reads + 4n; the test
; decodes them. Between bytes it waits long enough for the drive to encode the next one and poll again.
; ==============================================================================================================
  .org $c000
Start:
  sei
  lda #$03
  sta $dd00             ; ATN released (the KERNAL's OPEN left it pulled: the drive no longer answers)
  lda #$0b
  sta $d011             ; blank: no badlines from the next frame
Frame:
  lda $d012
  bne Frame
Frame2:
  lda $d012
  beq Frame2
  lda #<Reads
  sta $fb
  lda #>Reads
  sta $fc
  ldx #0
Byte:
  ; --- About 300 cycles: the drive encodes the next byte and polls
  ldy #60
Wait:
  dey
  bne Wait
  lda #$0b
  sta $dd00             ; ATN pulled: T
  nop
  lda #$03
  sta $dd00             ; ATN released: T + 8
  nop
  lda $dd00             ; T + 14
  sta Slot0
  lda $dd00             ; T + 22
  sta Slot1
  lda $dd00             ; T + 30
  sta Slot2
  lda $dd00             ; T + 38
  sta Slot3
  ; --- The four reads to Reads + 4n
  ldy #0
  lda Slot0
  sta ($fb),y
  iny
  lda Slot1
  sta ($fb),y
  iny
  lda Slot2
  sta ($fb),y
  iny
  lda Slot3
  sta ($fb),y
  lda $fb
  clc
  adc #4
  sta $fb
  bcc NoCarry
  inc $fc
NoCarry:
  inx
  bne Byte
  lda #$1b
  sta $d011
  cli
  rts

Slot0:
  .defb 0
Slot1:
  .defb 0
Slot2:
  .defb 0
Slot3:
  .defb 0
  .org $c200
Reads:
