        .import ext
        .warning "linked anyway"
start:  jmp ext
        .segment "NOPE"
        rts
