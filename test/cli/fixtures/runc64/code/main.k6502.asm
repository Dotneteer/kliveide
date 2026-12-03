; Counts to 10 in Counter, then stops at Done: the C64 flow waits at READY, writes the program at $0801,
; sets BASIC's pointers and types RUN; the stub's SYS 2061 starts the code (`common/commodore/codePlacement.ts`)
    .model C64
    .org $0801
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
