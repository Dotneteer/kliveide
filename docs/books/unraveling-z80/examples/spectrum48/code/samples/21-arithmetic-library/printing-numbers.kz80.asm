; Sample: Printing Numbers
; Chapter: A Small Arithmetic Library, "Printing Numbers"
;
; The same four words in hexadecimal, as unsigned numbers and as signed ones.

.module PrintingNumbers
title: .defb "Printing Numbers", $FF

run:
  ld hl,text
  call print_text
  ld ix,numbers
  ld b,5
next_number:
  push bc
  ld l,(ix+0)
  ld h,(ix+1)
  push hl
  push hl
  call print_word_hex
  ld a,2
  call column
  pop hl
  call print_dec
  ld a,4
  call column
  pop hl
  call print_signed
  call new_line
  inc ix
  inc ix
  pop bc
  djnz next_number
  ret

; Moves to column A * 4 of the line.
column:
  push af
  ld a,23         ; the ROM's code for TAB
  call print_char
  pop af
  add a,a
  add a,a
  call print_char
  xor a           ; TAB takes a word
  jp print_char

numbers:
  .defw 0, 1981, 32767, 32768, 65535
text:
  .defb 22, 2, 0, "Hex     Unsigned", 23, 18, 0, "Signed", 13, 13, $FF
.endmodule
