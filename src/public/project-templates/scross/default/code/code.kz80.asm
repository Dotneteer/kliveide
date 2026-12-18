; A Southern Cross machine-code program: it shows C0FFEE on the six digits until you press a key, then
; goes back to the monitor. Run (or Debug) puts it at 2000H and presses Fn 0, the monitor's GO; the
; monitor calls it, so its RET returns to the monitor. Export writes it as an Intel HEX file.
;
; SCM18_Include.asm names the monitor's system calls and variables. A system call is
;   LD C,<number>
;   RST 30H
; The monitor's display routine shows DISBUF, six segment patterns, rightmost digit first; a pattern's
; bits 0..7 light the segments a, b, c, d, e, f, g and the decimal point.
    .model SouthernCross
#include "SCM18_Include.asm"

    .org RAMSRT

Start:
    ld hl,Pattern
    ld de,DISBUF
    ld bc,6
    ldir                ; the six patterns into the display buffer
    ld c,SKEYIN         ; show the buffer until a key is pressed
    rst 30H
    ld c,SKEYRL         ; and until it is released, so the monitor does not see it
    rst 30H
    ret                 ; back to the monitor

Pattern:
    .defb $79, $79, $71, $71, $3f, $39  ; E E F F 0 C, rightmost first: C0FFEE
