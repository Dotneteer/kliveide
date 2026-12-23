; Sample: Three Ways Out
; Chapter: Jumps, Loops and Calls, "Three Ways Out of One Comparison" and "Signed Comparisons"
;
; Compares five bytes with 10, first as unsigned numbers, then as signed ones. $F6 is 246 or -10.

.module ThreeWaysOut
title: .defb "Three Ways Out", $FF
n .equ 10

run:
  ld hl,text
  call print_text
  ld ix,numbers
  ld b,5
next_number:
  push bc
  ld a,(ix+0)
  call print_byte_hex
  call print_space
  ld a,(ix+0)
  call unsigned
  ld a,(ix+0)
  call signed
  call new_line
  inc ix
  pop bc
  djnz next_number
  ret

unsigned:
  cp n            ; compare A with n
  jr c,less       ; A < n
  jr z,equal      ; A = n
                  ; here A > n
greater:
  ld hl,greater_text
  jp print_text
less:
  ld hl,less_text
  jp print_text
equal:
  ld hl,equal_text
  jp print_text

signed:
  xor $80         ; flip A's sign bit
  cp n ^ $80      ; and n's, at assembly time
  jr c,less       ; A < n, as signed numbers
  jr z,equal
  jr greater

numbers:
  .defb 5, 10, 100, $80, $F6
text:
  .defb 22, 2, 0, "With 10:  unsigned  signed", 13, 13, $FF
less_text:
  .defb "less     ", $FF
equal_text:
  .defb "equal    ", $FF
greater_text:
  .defb "greater  ", $FF
.endmodule
