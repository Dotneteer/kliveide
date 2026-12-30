; Counts to 10 in Counter, then stops at Done, on an unexpanded VIC-20
; (`common/commodore/vic20CodePlacement.ts`)
    .model VIC20
    .org $1001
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
