; Counts to 10 in Counter, then stops at Done, on a VIC-20 with 8K, where BASIC starts at $1201
; (`common/commodore/vic20CodePlacement.ts`)
    .model VIC20
    .org $1201
    .basicstart
Start:
    ldx #10
    lda #0
Count:
    clc
    adc #1
    sta Counter
    dex
    bne Count
Done:
    jmp Done
Counter:
    .defb 0
