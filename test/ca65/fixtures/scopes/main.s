; Scopes, cheap locals and a macro
.macro twice
        nop
        nop
.endmacro

.proc main
        ldx #3
@again: dex
        bne @again
inner:  twice
        rts
.endproc

.scope data
value:  .byte 1
.endscope

start:  jsr main
        lda data::value
        rts
