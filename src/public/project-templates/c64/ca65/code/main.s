; A Commodore 64 program for ca65, built with a cc65 you installed (Settings > Integrations > cc65).
; ld65 links it with the C64 target's c64-asm.cfg: a program at $0801, started with SYS 2049. Run (or Debug)
; boots to READY, writes the code into RAM and types the SYS; RTS goes back to BASIC.

CHROUT  = $FFD2                 ; the KERNAL prints the character in A at the cursor

        .segment "CODE"
start:  ldx #0
@next:  lda message,x
        beq @done
        jsr CHROUT
        inx
        bne @next
@done:  rts

        .segment "RODATA"
; ca65's C64 target turns strings into PETSCII: lower-case letters print as the capitals of the C64's
; start-up character set (upper-case ones would be its graphics characters); 13 is RETURN
message:
        .byte "welcome to klive ide", 13
        .byte "on the commodore 64", 13, 0
