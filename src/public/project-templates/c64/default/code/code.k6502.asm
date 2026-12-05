; A Commodore 64 machine-code program. Run (or Debug) boots to READY, writes the code into RAM and types
; RUN: the BASIC line .basicstart makes (10 SYS 2061) calls the code, so RTS goes back to BASIC.
    .model C64
    .org $0801
    .basicstart

Start:
    ldx #0
NextChar:
    lda Message,x
    beq Done
    jsr $FFD2           ; CHROUT: the KERNAL prints the character in A at the cursor
    inx
    bne NextChar
Done:
    rts                 ; back to BASIC

; PETSCII: the capitals are their ASCII codes, 13 is RETURN
Message:
    .defm "WELCOME TO KLIVE IDE"
    .defb 13
    .defm "ON THE COMMODORE 64"
    .defb 13, 0
