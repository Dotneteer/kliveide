; A VIC-20 program for ca65, built with a cc65 you installed (Settings > Integrations > cc65).
; Klive links it where BASIC starts, which depends on the RAM expansion (Settings > Machine): $1001 without
; one, $0401 with 3K, $1201 with 8K or more. Run (or Debug) boots to READY, writes the code into RAM and
; types SYS with that address; RTS goes back to BASIC.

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
; ca65's VIC-20 target turns strings into PETSCII: lower-case letters print as the capitals of the VIC-20's
; start-up character set (upper-case ones would be its graphics characters); 13 is RETURN
message:
        .byte "welcome to klive ide", 13
        .byte "on the vic-20", 13, 0
