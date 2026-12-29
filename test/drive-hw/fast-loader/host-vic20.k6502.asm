; ==============================================================================================================
; The VIC-20's side of the fast loader (test/vic20-hw/fast-loader.test.ts; Klive's own code), started by SYS 24576 on
; a VIC-20 with 24K. As host.k6502.asm, on the VIC-20's lines: ATN out is VIA1's PA7 (1 pulls it), CLK in PA0 and DATA
; in PA1, all three on $911F. The drive's slots are 8 of its cycles, 8.87 of a PAL VIC-20's and 8.18 of an NTSC one's,
; so the PAL loader reads every 9 cycles from 16 after the ATN write, the NTSC one every 8 from 15. A cycle sooner or
; later loses bits on both. PAL is defined by the test.
; ==============================================================================================================
BLOCK_COUNT .equ 4
Pointer .equ $fb
Slot0 .equ $f7
Slot1 .equ $f8
Slot2 .equ $f9
Slot3 .equ $fa
Lines .equ $911f
Reads .equ $4000              ; 4 x 325 x 4 raw reads, to $5450
  .org $6000
Start:
  sei
  lda #$00
  sta Lines             ; ATN released
  ; --- CLK (CA2) and DATA (CB2) released: their lowest mode bits clear
  lda $912c
  and #$dd
  sta $912c
  lda #<Reads
  sta Pointer
  lda #>Reads
  sta Pointer + 1
  lda #BLOCK_COUNT
  sta Blocks
Block:
  ; --- The drive pulls CLK (PA0 low) when its block is ready
  lda Lines
  lsr a
  bcs Block
  lda #<325
  sta Count
  lda #>325
  sta Count + 1
Byte:
  ; --- The drive encodes the next byte and polls
  ldy #70
Wait:
  dey
  bne Wait
  lda #$80
  sta Lines             ; ATN pulled: T
  nop
  lda #$00
  sta Lines             ; ATN released: T + 8
#ifdef PAL
  nop
  nop
  lda Lines             ; T + 16
  sta Slot0
  nop
  lda Lines             ; T + 25
  sta Slot1
  nop
  lda Lines             ; T + 34
  sta Slot2
  nop
  lda Lines             ; T + 43
  sta Slot3
#else
  bit Pointer           ; 3 cycles
  lda Lines             ; T + 15
  sta a:Slot0
  lda Lines             ; T + 23
  sta a:Slot1
  lda Lines             ; T + 31
  sta a:Slot2
  lda Lines             ; T + 39
  sta a:Slot3
#endif
  ldy #0
Store:
  lda Slot0,y
  sta (Pointer),y
  iny
  cpy #4
  bne Store
  lda Pointer
  clc
  adc #4
  sta Pointer
  bcc NoCarry
  inc Pointer + 1
NoCarry:
  lda Count
  bne CountLow
  dec Count + 1
CountLow:
  dec Count
  lda Count
  ora Count + 1
  bne Byte
  dec Blocks
  bne Block
  cli
  rts

Blocks:
  .defb 0
Count:
  .defw 0
