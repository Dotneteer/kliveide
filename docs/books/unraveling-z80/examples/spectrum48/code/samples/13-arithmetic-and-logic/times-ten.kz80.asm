; Sample: Times Ten
; Chapter: Arithmetic and Logic, "Multiplying by Adding"

.module TimesTen
title: .defb "Times Ten", $FF

run:
  ld hl,text
  call print_text
  xor a
next_number:
  push af
  call print_byte
  ld hl,times_text
  call print_text
  pop af
  push af
  call times_ten
  call print_byte
  call new_line
  pop af
  add a,5
  cp 30           ; 30 x 10 does not fit in a byte
  jr nz,next_number
  ret

; A = A * 10. Changes B.
times_ten:
  ld b,a          ; keep A
  add a,a         ; 2 × A
  add a,a         ; 4 × A
  add a,b         ; 5 × A
  add a,a         ; 10 × A
  ret

text:
  .defb 22, 2, 0, $FF
times_text:
  .defb " x 10 = ", $FF
.endmodule
