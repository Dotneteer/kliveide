; Sample: Reading the Keypad
; Chapter: Talking to the Outside World, "Reading the Keypad"
;
; Shows the last hex key you pressed on the rightmost digit. Fn ends it; the book's program ignores all the
; function keys.

.module TheKeypad
run:
main:
  call scan       ; keep the display alive
  in a,($86)
  bit 5,a
  jr z,main       ; no key is down
  and %00011111   ; the key's code
  cp 16
  jr nc,function  ; a function key
  ld e,a
  ld d,0
  ld hl,patterns
  add hl,de       ; HL points to the digit's pattern
  ld a,(hl)
  ld (display+5),a ; the rightmost digit
  jr main

function:
  call leave_on_fn
  jr main
.endmodule
