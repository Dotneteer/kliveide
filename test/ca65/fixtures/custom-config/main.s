; Code at $C000 and a table at $C100, written as a raw binary by the project's linker configuration
        .segment "CODE"
start:  lda table
        sta $d020
        rts
        .segment "TABLE"
table:  .byte 2, 3, 4
