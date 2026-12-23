; Sample: Recursion
; Chapter: Jumps, Loops and Calls, "Recursion: Calling Yourself" and "Habits Worth Keeping"
;
; print_dec prints the digits before the last one by calling itself. div16 is in lib/arithmetic.kz80.asm.

.module Recursion
title: .defb "Recursion", $FF

run:
  ld hl,text
  call print_text
  ld ix,numbers
next_number:
  ld l,(ix+0)
  ld h,(ix+1)
  ld a,h
  or l
  ret z
  call print_dec
  call new_line
  inc ix
  inc ix
  jr next_number

; Prints HL in decimal, without leading zeros.
; Uses A, B, E and HL.
print_dec:
  ld e,10
  call div16      ; HL = HL / 10, A = the last digit
  push af         ; keep the digit for later
  ld a,h
  or l            ; any digits before it?
  call nz,print_dec ; print those first
  pop af          ; now it is this digit's turn
  jp print_digit

; Prints the digit in A, 0 to 9.
print_digit:
  add a,'0'
  jp print_char   ; its ret goes back to our caller

numbers:
  .defw 7, 42, 1981, 10000, 65535, 0
text:
  .defb 22, 2, 0, $FF
.endmodule
