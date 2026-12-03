; ==============================================================================================================
; The C64's side of the fast loader (test/drive-hw/fast-loader.test.ts; Klive's own code), started by SYS 49152.
; With the screen blanked and interrupts off, for each of the four blocks it waits for the drive to pull CLK, then
; for each of the block's 325 bytes pulls ATN for 8 cycles and reads $DD00 in four 8-cycle slots from 14 cycles
; after the ATN write (as `iec-transfer/host.k6502.asm`), storing the raw reads from Reads on; the test decodes them.
; ==============================================================================================================
BLOCK_COUNT .equ 4
Pointer .equ $fb
Reads .equ $2000              ; 4 x 325 x 4 raw reads, to $3450
  .org $c000
Start:
  sei
  lda #$03
  sta $dd00             ; ATN released (the KERNAL's OPEN left it pulled)
  lda #$0b
  sta $d011             ; blank: no badlines from the next frame
Frame:
  lda $d012
  bne Frame
Frame2:
  lda $d012
  beq Frame2
  lda #<Reads
  sta Pointer
  lda #>Reads
  sta Pointer + 1
  lda #BLOCK_COUNT
  sta Blocks
Block:
  ; --- The drive pulls CLK (bit 6 of $DD00 low) when its block is ready
  bit $dd00
  bvs Block
  lda #<325
  sta Count
  lda #>325
  sta Count + 1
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
  ldy #0
  lda Slot0
  sta (Pointer),y
  iny
  lda Slot1
  sta (Pointer),y
  iny
  lda Slot2
  sta (Pointer),y
  iny
  lda Slot3
  sta (Pointer),y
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
  ; --- The drive's CLK is released by its first slot write; the next block's CLK comes after its search
  dec Blocks
  bne Block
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
Blocks:
  .defb 0
Count:
  .defw 0
