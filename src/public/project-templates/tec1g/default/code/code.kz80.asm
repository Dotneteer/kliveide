; A TEC-1G machine-code program: it shows C0FFEE on the six digits until you press a key, then
; restarts the monitor. It sits at 4000H, where MON3 starts a program by default.
;
; The digits are the TEC-1's: a program lights one digit at a time and moves on quickly enough
; for the eye to see all six. Port 1 selects the digits (bit 0 is the rightmost, bit 5 the
; leftmost); port 2 takes the segments of the lit digit (bit 0 a, 1 f, 2 g, 3 b, 4 the decimal
; point, 5 c, 6 e, 7 d).
;
; MON3 runs with no keypad NMI: a program sees a key at port 3, whose bit 6 goes low while one
; is down.

DIGITS:   .equ 01H
SEGMENTS: .equ 02H
SYSINPUT: .equ 03H

    .org 4000H

Start:
Frame:
    ld hl,Pattern
    ld c,20H            ; the leftmost digit first
Digit:
    ld a,(hl)
    out (SEGMENTS),a
    ld a,c
    out (DIGITS),a      ; light this digit
    ld b,0
Wait:
    djnz Wait           ; keep it lit for a while
    xor a
    out (DIGITS),a      ; and dark before the next pattern goes out
    inc hl
    srl c               ; the next digit to the right
    jr nz,Digit
    in a,(SYSINPUT)
    bit 6,a             ; a key down?
    jr nz,Frame
    rst 00H             ; a key: restart the monitor

Pattern:
    .defb 0C3H, 0EBH, 47H, 47H, 0C7H, 0C7H  ; C 0 F F E E, leftmost first
