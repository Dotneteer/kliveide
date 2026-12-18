; A TEC-1 machine-code program: it shows C0FFEE on the six digits until you press a key, then
; restarts the monitor. Run (or Debug) puts it at 0800H, sets the monitor's address to it and
; presses GO, as you would on the keypad.
;
; The TEC-1 has no display hardware of its own: a program lights one digit at a time and moves
; on quickly enough for the eye to see all six. Port 1 selects the digits (bit 0 is the rightmost,
; bit 5 the leftmost); port 2 takes the segments of the lit digit (bit 0 a, 1 f, 2 g, 3 b,
; 4 the decimal point, 5 c, 6 e, 7 d).
;
; A key press raises an NMI; MON-1's handler reads the key's code and puts it into register I.
    .model TEC1

DIGITS:   .equ 01H
SEGMENTS: .equ 02H

    .org 0800H

Start:
    ld a,0FFH
    ld i,a              ; no key yet: the NMI handler puts the key's code (00H-13H) here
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
    ld a,i
    inc a               ; still 0FFH?
    jr z,Frame
    rst 00H             ; a key: restart the monitor

Pattern:
    .defb 0C3H, 0EBH, 47H, 47H, 0C7H, 0C7H  ; C 0 F F E E, leftmost first
