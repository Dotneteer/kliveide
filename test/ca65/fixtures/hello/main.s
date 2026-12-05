; A small ca65 program
        .include "inc.s"
        .export start
        .segment "CODE"
start:  ldx #0
loop:   lda msg,x
        beq done
        jsr CHROUT
        inx
        bne loop
done:   rts
        .segment "RODATA"
msg:    .byte "HELLO", 13, 0
