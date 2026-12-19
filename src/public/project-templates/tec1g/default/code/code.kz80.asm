; A TEC-1G machine-code program: it greets you on the LCD and shows C0FFEE on the six digits
; until you press a key, then returns to MON3. Run (or Debug) puts it at 4000H, sets MON3's edit
; address to it and presses AD and GO, as you would on the keypad.
;
; The LCD (20 characters x 4 lines) takes commands at port 4 and characters at port 84H. It is
; busy for a moment after each one: bit 7 of port 4 is set until it is ready for the next.
; Command 80H + n moves to position n: line 1 starts at 00H, line 2 at 40H, line 3 at 14H and
; line 4 at 54H.
;
; The digits are the TEC-1's: a program lights one digit at a time and moves on quickly enough
; for the eye to see all six. Port 1 selects the digits (bit 0 is the rightmost, bit 5 the
; leftmost); port 2 takes the segments of the lit digit (bit 0 a, 1 f, 2 g, 3 b, 4 the decimal
; point, 5 c, 6 e, 7 d).
;
; MON3 runs with no keypad NMI: a program sees a key at port 3, whose bit 6 goes low while one
; is down. GO is still down when the program starts, so it waits for GO to come up first. GO
; left MON3's return address on the stack, so RET goes back to it.
    .model TEC1G

DIGITS:   .equ 01H
SEGMENTS: .equ 02H
SYSINPUT: .equ 03H
LCD_CMD:  .equ 04H
LCD_DATA: .equ 84H

    .org 4000H

Start:
    ld b,0C4H           ; line 2, column 5
    call LcdCommand
    ld hl,Greeting
Print:
    ld a,(hl)
    or a
    jr z,Release
    call LcdWait
    out (LCD_DATA),a
    inc hl
    jr Print

Release:
    in a,(SYSINPUT)
    bit 6,a             ; GO still down?
    jr z,Release
Scan:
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
    jr nz,Scan
    ret                 ; a key: back to MON3

; Sends the command in B to the LCD
LcdCommand:
    call LcdWait
    ld a,b
    out (LCD_CMD),a
    ret

; Waits until the LCD is ready; keeps A
LcdWait:
    push af
LcdBusy:
    in a,(LCD_CMD)
    rlca                ; bit 7, the busy flag, into carry
    jr c,LcdBusy
    pop af
    ret

Greeting:
    .defb "Hello, TEC-1G!", 0
Pattern:
    .defb 0C3H, 0EBH, 47H, 47H, 0C7H, 0C7H  ; C 0 F F E E, leftmost first
