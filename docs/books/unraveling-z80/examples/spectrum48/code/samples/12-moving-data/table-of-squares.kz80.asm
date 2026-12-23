; Sample: A Table of Squares
; Chapter: Moving Data, "Tables on a Page Boundary"
;
; Reads each square twice: with an address worked out in 16 bits, and by putting the entry number into
; L, because the table starts on a page boundary.

.module TableOfSquares
title: .defb "A Table of Squares", $FF

run:
  ld hl,text
  call print_text
  xor a
next_number:
  push af
  call print_byte
  call print_space
  pop af
  push af
  call square_long
  call print_byte
  call print_space
  pop af
  push af
  call square_short
  call print_byte
  call new_line
  pop af
  inc a
  cp 16
  jr nz,next_number
  ret

square_long:
  ld hl,squares   ; the start of the table
  ld e,a          ; the entry number, as a 16-bit number in DE
  ld d,0
  add hl,de       ; HL is now the entry's address
  ld a,(hl)       ; read it
  ret

square_short:
  ld h,high(squares)  ; the page the table is on
  ld l,a              ; the entry number is the low byte
  ld a,(hl)           ; read it
  ret

text:
  .defb 22, 2, 0, "n, n*n by 16 bits, by page:", 13, 13, $FF

  .align 256          ; start the table on a page boundary
squares:
  .defb 0, 1, 4, 9, 16, 25, 36, 49, 64, 81, 100, 121, 144, 169, 196, 225
.endmodule
