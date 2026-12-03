; ==============================================================================================================
; The drive's side of a fast loader (test/drive-hw/fast-loader.test.ts; Klive's own code, DRIVE_1541.md step 6g6).
; Started by M-E at $0500 (after I). The DOS reads 17/0 into buffer 0 (job $80: it moves the head to track 17);
; then, with interrupts off, the code reads the sectors it is given itself: it waits for each SYNC, compares the ten GCR bytes after it with the sector's
; header (as the test encodes it), waits for the data block's SYNC and stores its 325 GCR bytes in $0300-$0444 with
; a BVC * loop, as fast loaders do. Each block is sent raw with the two-bit transfer of `iec-transfer/`: CLK pulled
; says a block is ready, then each byte goes in four 8-cycle slots after the C64 pulls ATN.
; ==============================================================================================================
SECTORS .equ 4
Pointer .equ $f0              ; zero page (the DOS no longer runs)
  .org $0500
Start:
  ; --- The DOS reads 17/0, which moves the head there; interrupts on (the job loop runs from the IRQ)
  lda #17
  sta $06
  lda #0
  sta $07
  lda #$80
  sta $00
Seek:
  lda $00
  bmi Seek
  sei
  lda #$ee
  sta $1c0c             ; CA2 high: BYTE READY on SO (the DOS leaves it off when idle), read mode
  lda #$00
  sta $1800             ; release CLK and DATA, ATNA low
  sta Sector
NextSector:
  ; --- The header to look for: ten GCR bytes from Headers + 10 * Sector
  lda Sector
  asl a
  sta HeaderAt
  asl a
  asl a
  clc
  adc HeaderAt
  sta HeaderAt
FindHeader:
  jsr WaitSync
  ldx HeaderAt
  ldy #0
Compare:
  bvc Compare
  clv
  lda $1c01
  cmp Headers,x
  bne FindHeader
  inx
  iny
  cpy #10
  bne Compare
  ; --- The data block after the next SYNC: 256 bytes into $0300, 69 into $0400
  jsr WaitSync
  ldy #0
Data1:
  bvc Data1
  clv
  lda $1c01
  sta $0300,y
  iny
  bne Data1
Data2:
  bvc Data2
  clv
  lda $1c01
  sta $0400,y
  iny
  cpy #69
  bne Data2
  ; --- Ready: CLK pulled until the first slot's write
  lda #$08
  sta $1800
  lda #$00
  sta Pointer
  lda #$03
  sta Pointer + 1
  lda #<325
  sta Count
  lda #>325
  sta Count + 1
SendByte:
  ldy #0
  lda (Pointer),y
  sta Value
  and #3
  tax
  lda Encode,x
  sta Pair0
  lda Value
  lsr a
  lsr a
  sta Value
  and #3
  tax
  lda Encode,x
  sta Pair1
  lda Value
  lsr a
  lsr a
  sta Value
  and #3
  tax
  lda Encode,x
  sta Pair2
  lda Value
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
  inc Pointer
  bne NoCarry
  inc Pointer + 1
NoCarry:
  lda Count
  bne CountLow
  dec Count + 1
CountLow:
  dec Count
  lda Count
  ora Count + 1
  beq BlockSent
  jmp SendByte
BlockSent:
  inc Sector
  lda Sector
  cmp #SECTORS
  beq Done
  jmp NextSector
Done:
  jmp Done

; --- Waits for a SYNC (PB7 low) and its end: the next byte is the first after it
WaitSync:
  bit $1c00
  bmi WaitSync
EndSync:
  bit $1c00
  bpl EndSync
  clv
  rts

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
Value:
  .defb 0
Sector:
  .defb 0
HeaderAt:
  .defb 0
Count:
  .defw 0
; --- The ten GCR bytes of each sector's header (the test writes them)
Headers:
  .defs 40
