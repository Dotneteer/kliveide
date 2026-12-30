; A small ca65 program for the VIC-20, linked with vic20.cfg (what Klive writes for the machine's RAM)
CHROUT = $FFD2
        .export start
        .segment "CODE"
start:  ldx #0
loop:   lda msg,x
        beq done
        jsr CHROUT
        inx
        bne loop
done:   inc count
        rts
        .segment "RODATA"
msg:    .byte "hello", 13, 0
        .segment "BSS"
count:  .res 1
