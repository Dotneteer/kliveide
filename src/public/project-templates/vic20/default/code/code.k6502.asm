; A VIC-20 machine-code program. Run (or Debug) boots to READY, writes the code into RAM and types
; RUN: the BASIC line .basicstart makes (10 SYS 4109) calls the code, so RTS goes back to BASIC.
    .model VIC20
; Where BASIC starts depends on the RAM expansion (Settings, Machine): $1001 without one, $0401 with
; 3K, $1201 with 8K or more.
    .org $1001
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
    .defm "ON THE VIC-20"
    .defb 13, 0
