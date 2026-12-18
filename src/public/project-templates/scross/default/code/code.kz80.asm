; A Southern Cross machine-code program: it shows C0FFEE on the six digits by driving the display
; itself. Port 84h holds the segments of one digit (bit 0..7 = a, b, c, d, e, f, g, dp); port 85h
; picks the digit that lights (bit 5 is the leftmost, bit 0 the rightmost). Lighting each digit in
; turn, fast enough, makes all six look lit at once.
    .org $2000

SEGMENTS    .equ $84    ; the segment latch
DIGITS      .equ $85    ; the digit latch; bit 6 is the serial output, which idles high

Start:
    ld hl,Pattern       ; the leftmost digit's segments first
    ld b,%00100000      ; and the leftmost digit's bit
NextDigit:
    ld a,%01000000      ; every digit off while the segments change, so nothing ghosts
    out (DIGITS),a
    ld a,(hl)
    out (SEGMENTS),a
    ld a,b
    or %01000000
    out (DIGITS),a      ; light this digit
    ld c,0
Hold:
    dec c               ; 256 x 16 T-states: about 1 ms at 4 MHz
    jr nz,Hold
    inc hl
    srl b               ; the next digit to the right
    jr nz,NextDigit
    jr Start

Pattern:
    .defb $39, $3f, $71, $71, $79, $79  ; C 0 F F E E
